# Validation: the wild sample's place-name snapshot with its OpenStreetMap names swapped for the seeded ones (and the area
# names for the Census ones), so score.ts can show whether the stored data gives the same result as the live servers did.
import gzip, json, math, sys, glob
snap = json.loads(gzip.open(sys.argv[1]).read())
need = set(snap)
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
admin = {}
for l in open('admin.tsv'):
    c, county, state, border = l.rstrip('\n').split('\t'); admin[c] = ([county, state, 'United States'], border == '1')
stat = {'cells': len(snap), 'swapped': 0, 'notInExtract': 0, 'border': 0, 'osmBefore': 0, 'osmAfter': 0}
for c, g in snap.items():
    if c not in admin: stat['notInExtract'] += 1; continue
    if admin[c][1]: stat['border'] += 1; continue
    osm = [p for p in g['places'] if p.get('source') == 'osm']; stat['osmBefore'] += len(osm)
    new = [{'name': n, 'kind': k, 'lat': float(la), 'lon': float(lo), 'source': 'osm', **({'bbox': [float(x) for x in bb.strip('{}').split(',')]} if bb else {})}
           for (n, k), (_, la, lo, bb) in cells.get(c, {}).items()]
    stat['osmAfter'] += len(new)
    g['places'] = [p for p in g['places'] if p.get('source') != 'osm'] + new
    g['admin'] = {'names': admin[c][0]}; g['errors'] = [e for e in (g.get('errors') or []) if 'OpenStreetMap' not in e and 'Area' not in e]
    stat['swapped'] += 1
open(sys.argv[2], 'wb').write(gzip.compress(json.dumps(snap).encode()))
print(json.dumps(stat))
