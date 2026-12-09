# Builds the load for the stored OpenStreetMap names (ops/seed/README.md): from admin.tsv, bins.json and out/*.tsv.gz,
# one list per cell (one row per name and kind), cells in order of hidden plant observations, written as SQL batches in
# load/ for `aws amplifygen3 backend seed`. A cell that already holds stored names from the earlier seed gets only the
# difference: rows the new extract no longer has are deleted (only rows of that earlier seed run, never a name a check
# saved), new rows are added. The loader (load.sh) stops before the database passes its size limit.
# Usage: python3 build-seed.py OLD_SEED.sql.gz [other_rows.json] > build.json
#   other_rows.json: rows per cell that did not come from a seed (names saved by checks), from the database
#   CELLS=file: build only these cells (e.g. a state added later); BATCH=n: changed rows per batch file
import glob, gzip, json, math, os, sys
OLD = sys.argv[1]
OTHER = {r['cell_id']: int(r['n']) for r in json.load(open(sys.argv[2]))} if len(sys.argv) > 2 else {}
# the transactions of earlier seed runs: only rows they wrote are ever deleted (the first seed by default; each later load
# adds the times of its batches, which the database shows as added_at)
SEED_TS = tuple(os.environ.get('SEED_TS', '2026-12-08T19:26:31.838944+00:00,2026-12-08T19:34:26.777418+00:00').split(','))
CAP = 6000            # cell_admin.osm_names and the page reads in src/check.ts stop at 6000 rows a cell
BATCH = int(os.environ.get('BATCH', '150000'))
DATE = min(open(f).read().strip()[:10] for f in glob.glob('out/*.ts') if open(f).read().strip()) if glob.glob('out/*.ts') else open('out/FINISHED').read()[:10]
dens = {(s, w): n for s, w, n in json.load(open('bins.json'))}
admin = {}
for l in open('admin.tsv'):
    c, county, state, border = l.rstrip('\n').split('\t'); admin[c] = (county, state, border == '1')
def score(c, bb):
    if not bb: return (0, 0.0)
    s, w, n, e = map(float, bb.strip('{}').split(','))
    i = int(c.split(':')[0]); clat = (i + 0.5) * 0.2
    ns = (n - s) * 111.2; ew = (e - w) * 111.2 * math.cos(math.radians((s + n) / 2))
    cns = 0.2 * 111.2; cew = 0.2 * 111.2 * math.cos(math.radians(clat))
    coarse = ns * ew >= cns * cew * 0.8 and min(ns, ew) >= min(cns, cew) * 0.6
    return (1 if coarse else 0, ns * ew)
# Canada and Mexico are in out/ too, so a cell whose box reaches across the border has its whole list
have_neighbours = any('canada-' in f for f in glob.glob('out/*.tsv.gz')) and os.path.exists('out/mexico.tsv.gz')
def read_out(folder):
    cells = {}
    for fn in glob.glob(folder + '/*.tsv.gz'):
        for l in gzip.open(fn, 'rt', encoding='utf-8', newline='\n'):
            f = l.rstrip('\n').split('\t')
            if len(f) != 6 or f[0] not in admin or any(ord(ch) < 32 for ch in f[1]): continue
            c, name, kind, lat, lon, bb = f
            # one row per name and kind in a cell: segments of the same stream or trail come as many ways (the live query
            # returns each), and the checker reads a name once; the row kept is a cell-sized one when there is one (so a
            # coarse name stays coarse), else the largest
            d = cells.setdefault(c, {})
            sc = score(c, bb)
            old = d.get((name, kind))
            if old is None or sc > old[0]: d[(name, kind)] = (sc, lat, lon, bb)
    return cells
cells = read_out('out')
def binof(c):
    i, j = map(int, c.split(':')); return (math.floor(i * 0.2 + 1e-9), math.floor(j * 0.2 + 1e-9))
PRI = ['nature_reserve', 'protected_area', 'national_park', 'park']
def rows_of(c, cells=cells):
    out = {}
    for (name, kind), (_, lat, lon, bb) in sorted(cells.get(c, {}).items(), key=lambda kv: (kv[0][1] not in PRI, kv[0][0], kv[0][1])):
        # the table key is (cell, source, name, lat, lon): a hiking route made of one way has the way's name and position,
        # so one row (the way's kind) stands for both
        out.setdefault((name, lat, lon), (kind[:40], bb))
    return out
# the rows stored now, to send only the difference: OLD is the earlier seed file, or the out/ folder of the last load
oldrows = {}
if os.path.isdir(OLD):
    prev = read_out(OLD)
    oldrows = {c: rows_of(c, prev) for c in prev}
    del prev
src = [] if os.path.isdir(OLD) else gzip.open(OLD, 'rt', encoding='utf-8', newline='\n'); inp = False
for l in src:
    if l.startswith('copy seed_places'): inp = True; continue
    if inp and l.startswith('\\.'): break
    if inp:
        c, _, name, kind, lat, lon, bb = l.rstrip('\n').split('\t')
        oldrows.setdefault(c, {}).setdefault((name.replace('\\\\', '\\'), lat, lon), (kind.replace('\\\\', '\\')[:40], '' if bb == '\\N' else bb))   # the first one won the insert
ONLY = set(open(os.environ['CELLS']).read().split()) if os.environ.get('CELLS') else None
order = sorted((c for c in admin if ONLY is None or c in ONLY), key=lambda c: (-dens.get(binof(c), 0), c))
lit = lambda s: "'" + s.replace("'", "''") + "'"
os.makedirs('load', exist_ok=True)
for f in glob.glob('load/*.sql'): os.remove(f)
TS = ','.join("'%s'" % t for t in SEED_TS)
batch = []; nb = 0; plan = []
stat = {'cells': len(admin), 'cellsWithNames': len(cells), 'full': 0, 'overCap': 0, 'border': 0, 'insert': 0, 'delete': 0, 'update': 0, 'unchanged': 0}
def flush():
    global batch, nb
    if not batch: return
    nb += 1; fn = 'load/%03d.sql' % nb
    with open(fn, 'w', encoding='utf-8') as o:
        o.write('-- %s: %d cells, generated by ops/seed/build-seed.py from the OpenStreetMap extracts of %s (Geofabrik, ODbL)\n' % (fn, len(batch), DATE))
        dels = [(c, k) for c, ins, upd, dl, n in batch for k in dl]
        for i in range(0, len(dels), 2000):
            o.write('delete from public.cell_places p using (values\n%s) d(c, n, la, lo)\n  where p.cell_id = d.c and p.source = \'osm\' and p.name = d.n and p.lat = d.la and p.lon = d.lo and p.added_by is null and p.added_at in (%s);\n'
                    % (',\n'.join('(%s,%s,%s::float8,%s::float8)' % (lit(c), lit(k[0]), k[1], k[2]) for c, k in dels[i:i + 2000]), TS))
        ins = [(c, k, v) for c, ins_, upd, dl, n in batch for k, v in list(ins_.items()) + list(upd.items())]
        for i in range(0, len(ins), 2000):
            o.write('insert into public.cell_places (cell_id, source, name, kind, lat, lon, bbox) values\n%s\non conflict (cell_id, source, name, lat, lon) do update set kind = excluded.kind, bbox = excluded.bbox\n  where cell_places.added_by is null and cell_places.added_at in (%s);\n'
                    % (',\n'.join("(%s,'osm',%s,%s,%s,%s,%s)" % (lit(c), lit(k[0]), lit(v[0]), k[1], k[2], lit(v[1]) if v[1] else 'null') for c, k, v in ins[i:i + 2000]), TS))
        # a cell that has its area names already keeps them; only the count and date of its stored list change
        o.write("insert into public.cell_admin (cell_id, names, country_code, osm_names, osm_date) values\n%s\non conflict (cell_id) do update set osm_names = excluded.osm_names, osm_date = excluded.osm_date;\n"
                % ',\n'.join("(%s,%s,'us',%d,date '%s')" % (lit(c), lit('{' + ','.join('"%s"' % x.replace('"', '') for x in [admin[c][0], admin[c][1], 'United States']) + '}'), n, DATE) for c, ins_, upd, dl, n in batch))
    plan.append({'file': fn, 'cells': len(batch), 'rows': sum(n for *_, n in batch), 'changes': sum(len(i) + len(u) + len(d) for c, i, u, d, n in batch),
      'netRows': sum(len(i) - len(d) for c, i, u, d, n in batch)})
    batch = []
changes = 0
for c in order:
    county, state, border = admin[c]
    if border and not have_neighbours: stat['border'] += 1; continue
    new = rows_of(c); n = len(new)
    if n + OTHER.get(c, 0) > CAP: stat['overCap'] += 1; continue
    old = oldrows.get(c, {})
    ins = {k: v for k, v in new.items() if k not in old}
    upd = {k: v for k, v in new.items() if k in old and old[k] != v}
    dl = [k for k in old if k not in new]
    stat['insert'] += len(ins); stat['update'] += len(upd); stat['delete'] += len(dl); stat['unchanged'] += n - len(ins) - len(upd)
    stat['full'] += 1
    batch.append((c, ins, upd, dl, n)); changes += len(ins) + len(upd) + len(dl)
    if changes >= BATCH: flush(); changes = 0
flush()
json.dump(plan, open('load/plan.json', 'w'), indent=0)
total = sum(dens.values())
# cumulative share of hidden US plant posts, as the batches load (each cell gets 1/25 of its 1-degree square)
cum = 0; k = 0; full_order = []
for c in order:
    county, state, border = admin[c]
    if border and not have_neighbours: continue
    if len(rows_of(c)) + OTHER.get(c, 0) > CAP: continue
    full_order.append(c)
open('load/cells.txt', 'w').write('\n'.join(full_order) + '\n')
stat.update({'batches': nb, 'osmDate': DATE, 'neighbours': have_neighbours, 'rowsAll': sum(p['rows'] for p in plan),
  'hiddenShareAllApprox': round(sum(dens.get(binof(c), 0) / 25 for c in full_order) / total * 100, 1)})
print(json.dumps(stat))
