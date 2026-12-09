# Validation: the wild sample's place-name snapshot with its Wikipedia names swapped for the stored ones (wiki/cells.tsv.gz,
# cells in load-wiki/cells.txt), so score.ts shows whether the stored articles give the same result as the live answers did.
# Run on the snapshot as it was (Wikipedia swapped only) and on alt-gaz.py's output (OpenStreetMap, area names and Wikipedia
# all stored: what the app now reads for a stored cell). Other cells keep their live answers, as in the app.
# Usage: python3 wiki-alt.py IN.json.gz OUT.json.gz > stat.json
import gzip, json, sys
snap = json.loads(gzip.open(sys.argv[1]).read())
full = set(open('load-wiki/cells.txt').read().split())
need = set(snap) & full
rows = {}
for l in gzip.open('wiki/cells.tsv.gz', 'rt', encoding='utf-8', newline='\n'):
    c = l[:l.index('\t')]
    if c not in need: continue
    c, name, lat, lon = l.rstrip('\n').split('\t')
    if 2 <= len(name) <= 160: rows.setdefault(c, []).append((name, float(lat), float(lon)))
stat = {'cells': len(snap), 'swapped': 0, 'notStored': 0, 'wikiBefore': 0, 'wikiAfter': 0, 'namesBefore': 0, 'namesAfter': 0, 'namesBoth': 0, 'liveErrorsCleared': 0}
for c, g in snap.items():
    if c not in full: stat['notStored'] += 1; continue
    old = [p for p in g['places'] if p.get('source') == 'wikipedia']
    new = [{'name': n, 'lat': la, 'lon': lo, 'kind': 'wikipedia', 'source': 'wikipedia'} for n, la, lo in rows.get(c, [])]
    a, b = {p['name'] for p in old}, {p['name'] for p in new}
    stat['wikiBefore'] += len(old); stat['wikiAfter'] += len(new); stat['namesBefore'] += len(a); stat['namesAfter'] += len(b); stat['namesBoth'] += len(a & b)
    g['places'] = [p for p in g['places'] if p.get('source') != 'wikipedia'] + new
    errs = g.get('errors') or []
    kept = [e for e in errs if 'Wikipedia' not in e]
    stat['liveErrorsCleared'] += len(errs) - len(kept); g['errors'] = kept
    stat['swapped'] += 1
open(sys.argv[2], 'wb').write(gzip.compress(json.dumps(snap).encode()))
print(json.dumps(stat))
