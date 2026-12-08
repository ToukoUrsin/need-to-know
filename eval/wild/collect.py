#!/usr/bin/env python3
"""Random sample of public iNaturalist observations of plant species that iNaturalist hides (taxon geoprivacy 'obscured'),
research grade, United States. For each block: a random observation id cursor, then the next observations below it.
Keeps: id, the notes (description), the obscured public point (a random point inside the 0.2 degree cell), taxon, year.
Usage: python3 eval/wild/collect.py OUT.json [blocks=120] [per_block=100] [seed=20261208]
The per-observation file stays private on purpose (a list of posts whose notes name the spot is a map for diggers);
only counts are published."""
import json, random, sys, time, urllib.request
out = sys.argv[1]; blocks = int(sys.argv[2]) if len(sys.argv) > 2 else 120
per = int(sys.argv[3]) if len(sys.argv) > 3 else 100; seed = int(sys.argv[4]) if len(sys.argv) > 4 else 20261208
UA = {'User-Agent': 'need-to-know-study/0.1 (open-source privacy check; github.com/ToukoUrsin/need-to-know)'}
BASE = 'https://api.inaturalist.org/v1/observations?iconic_taxa=Plantae&taxon_geoprivacy=obscured&quality_grade=research&place_id=1&order_by=id&order=desc'
def get(u):
    for a in range(5):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60))
        except Exception as e:
            time.sleep(5 * (a + 1))
    raise SystemExit('failed ' + u)
first = get(BASE + '&per_page=1'); total = first['total_results']; top = first['results'][0]['id']
last = get(BASE.replace('order=desc', 'order=asc') + '&per_page=1')['results'][0]['id']
rng = random.Random(seed); seen = {}; scanned = 0
for b in range(blocks):
    cur = rng.randint(last + 1, top + 1)
    d = get(BASE + f'&per_page={per}&id_below={cur}'); time.sleep(1.05)
    for o in d['results']:
        if o['id'] in seen: continue
        scanned += 1
        g = (o.get('geojson') or {}).get('coordinates')
        seen[o['id']] = {'id': o['id'], 'notes': (o.get('description') or '').strip(), 'lon': g[0] if g else None, 'lat': g[1] if g else None,
            'obscured': o.get('obscured'), 'taxon': (o.get('taxon') or {}).get('name'), 'common': (o.get('taxon') or {}).get('preferred_common_name'),
            'year': (o.get('observed_on') or '')[:4], 'user': (o.get('user') or {}).get('id'), 'block': b}
    print(b, len(seen), file=sys.stderr)
rows = list(seen.values())
withNotes = [r for r in rows if r['notes'] and r['lat'] is not None]
json.dump({'collectedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'query': BASE, 'seed': seed, 'blocks': blocks, 'perBlock': per,
           'populationTotal': total, 'scanned': len(rows), 'withNotes': len(withNotes), 'users': len({r['user'] for r in rows}),
           'usersWithNotes': len({r['user'] for r in withNotes}), 'cases': withNotes}, open(out, 'w'), indent=1)
print('population', total, 'scanned', len(rows), 'with notes', len(withNotes), file=sys.stderr)
