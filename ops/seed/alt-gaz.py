# Validation: the wild sample's place-name snapshot with its OpenStreetMap names swapped for the stored ones (and the area
# names for the Census ones) in every cell that has a full stored list (load/cells.txt from build-seed.py), so score.ts can
# show whether the stored data gives the same result as the live servers did. Other cells keep their live answers, as in
# the app.
import gzip, json, math, sys, glob
snap = json.loads(gzip.open(sys.argv[1]).read())
need = set(snap)
full = set(open('load/cells.txt').read().split())
def score(c, bb):
    if not bb: return (0, 0.0)
    s, w, n, e = map(float, bb.strip('{}').split(','))
    i = int(c.split(':')[0]); clat = (i + 0.5) * 0.2
    ns = (n - s) * 111.2; ew = (e - w) * 111.2 * math.cos(math.radians((s + n) / 2))
    cns = 0.2 * 111.2; cew = 0.2 * 111.2 * math.cos(math.radians(clat))
    return (1 if ns * ew >= cns * cew * 0.8 and min(ns, ew) >= min(cns, cew) * 0.6 else 0, ns * ew)
cells = {}
for fn in glob.glob('out/*.tsv.gz'):
    for l in gzip.open(fn, 'rt', encoding='utf-8', newline='\n'):
        f = l.rstrip('\n').split('\t')
        if len(f) != 6 or f[0] not in need or any(ord(ch) < 32 for ch in f[1]): continue
        c, name, kind, lat, lon, bb = f
        d = cells.setdefault(c, {}); sc = score(c, bb); old = d.get((name, kind))
        if old is None or sc > old[0]: d[(name, kind)] = (sc, lat, lon, bb)
PRI = ['nature_reserve', 'protected_area', 'national_park', 'park']
def rows_of(c):   # as build-seed.py: one row per name and kind, then one per table key (name, lat, lon)
    out = {}
    for (name, kind), (_, lat, lon, bb) in sorted(cells.get(c, {}).items(), key=lambda kv: (kv[0][1] not in PRI, kv[0][0], kv[0][1])):
        out.setdefault((name, lat, lon), (kind[:40], bb))
    return out
admin = {}
for l in open('admin.tsv'):
    c, county, state, border = l.rstrip('\n').split('\t'); admin[c] = ([county, state, 'United States'], border == '1')
stat = {'cells': len(snap), 'swapped': 0, 'notInExtract': 0, 'notFull': 0, 'osmBefore': 0, 'osmAfter': 0}
for c, g in snap.items():
    if c not in admin: stat['notInExtract'] += 1; continue
    if c not in full: stat['notFull'] += 1; continue
    osm = [p for p in g['places'] if p.get('source') == 'osm']; stat['osmBefore'] += len(osm)
    new = [{'name': n, 'kind': k, 'lat': float(la), 'lon': float(lo), 'source': 'osm', **({'bbox': [float(x) for x in bb.strip('{}').split(',')]} if bb else {})}
           for (n, la, lo), (k, bb) in rows_of(c).items()]
    stat['osmAfter'] += len(new)
    g['places'] = [p for p in g['places'] if p.get('source') != 'osm'] + new
    g['admin'] = {'names': admin[c][0]}; g['errors'] = [e for e in (g.get('errors') or []) if 'OpenStreetMap' not in e and 'Area' not in e]
    stat['swapped'] += 1
open(sys.argv[2], 'wb').write(gzip.compress(json.dumps(snap).encode()))
print(json.dumps(stat))
