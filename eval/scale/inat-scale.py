#!/usr/bin/env python3
"""How many iNaturalist observations have a hidden location, and how many of those carry a note (description).
Counts come straight from the public API (total_results with per_page=0). The API has no filter for "has a description",
so the share with a note is estimated from a random sample: random windows of consecutive observation ids, every matching
observation in each window read in full. Equal-width windows give every observation the same chance to be drawn, so the
pooled share is unbiased; the 95% interval is a seeded bootstrap over windows.
Usage: python3 eval/scale/inat-scale.py OUT.json [windows=80] [seed=20261211]"""
import json, random, sys, time, urllib.request, urllib.parse
out = sys.argv[1]; WINDOWS = int(sys.argv[2]) if len(sys.argv) > 2 else 80; SEED = int(sys.argv[3]) if len(sys.argv) > 3 else 20261211
UA = {'User-Agent': 'need-to-know-study/0.1 (open-source privacy study; github.com/ToukoUrsin/need-to-know)'}
API = 'https://api.inaturalist.org/v1/observations?'
last = [0.0]
def get(params):
    u = API + urllib.parse.urlencode(params, safe=',')
    for a in range(6):
        w = 1.1 - (time.time() - last[0])
        if w > 0: time.sleep(w)
        last[0] = time.time()
        try:
            return u, json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60))
        except Exception as e:
            print('retry', a, e, file=sys.stderr); time.sleep(5 * (a + 1))
    raise SystemExit('failed ' + u)
def count(**p):
    u, j = get({**p, 'per_page': 0}); return {'url': u, 'total': j['total_results']}

# hidden: obscured or private, by the taxon's status or the observer's choice; taxonHidden: by the taxon's status only
# (the species iNaturalist itself hides, the case Need to Know is about)
SETS = {
  'all': ({}, {'obscuration': 'obscured,private'}),
  'plants': ({'iconic_taxa': 'Plantae'}, {'obscuration': 'obscured,private'}),
  'allTaxonHidden': ({}, {'taxon_geoprivacy': 'obscured_private'}),
  'plantsTaxonHidden': ({'iconic_taxa': 'Plantae'}, {'taxon_geoprivacy': 'obscured_private'}),
}
res = {'date': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'api': API, 'seed': SEED, 'windows': WINDOWS, 'counts': {}, 'notes': {}}
for name, (base, HIDDEN) in list(SETS.items())[:2]:
    res['counts'][name] = {
      'observations': count(**base),
      'hiddenLocation': count(**base, **HIDDEN),
      'taxonGeoprivacyObscuredOrPrivate': count(**base, taxon_geoprivacy='obscured_private'),
      'userGeoprivacyObscuredOrPrivate': count(**base, geoprivacy='obscured_private'),
      'hiddenLocationResearchGrade': count(**base, **HIDDEN, quality_grade='research'),
    }
_, top = get({'order_by': 'id', 'order': 'desc', 'per_page': 1})
maxId = top['results'][0]['id']; res['maxId'] = maxId
rng = random.Random(SEED)
for name, (base, HIDDEN) in SETS.items():
    total = count(**base, **HIDDEN)['total']
    W = max(50, int(round(60 * maxId / total)))   # about 60 matching observations per window on average
    wins = []
    for k in range(WINDOWS):
        lo = rng.randint(1, maxId - W + 1)
        n = notes = 0; page = 1; above = lo - 1
        while True:
            u, j = get({**base, **HIDDEN, 'id_above': above, 'id_below': lo + W, 'order_by': 'id', 'order': 'asc', 'per_page': 200})
            rs = j['results']
            for o in rs:
                n += 1; notes += bool((o.get('description') or '').strip())
            if len(rs) < 200: break
            above = rs[-1]['id']
        wins.append([n, notes]); print(name, k, n, notes, file=sys.stderr)
    N = sum(w[0] for w in wins); D = sum(w[1] for w in wins)
    b = random.Random(SEED); shares = []
    for _ in range(10000):
        s = [wins[b.randrange(len(wins))] for _ in wins]; sn = sum(x[0] for x in s)
        if sn: shares.append(sum(x[1] for x in s) / sn)
    shares.sort()
    p = D / N if N else 0
    res['notes'][name] = {'population': total, 'filter': {**base, **HIDDEN}, 'windowIds': W, 'sampled': N, 'withNote': D, 'sharePct': round(100 * p, 1),
      'shareCi95': [round(100 * shares[int(0.025 * len(shares))], 1), round(100 * shares[int(0.975 * len(shares))], 1)],
      'estimateWithNote': int(round(p * total)), 'estimateCi95': [int(round(shares[int(0.025 * len(shares))] * total)), int(round(shares[int(0.975 * len(shares))] * total))],
      'sampleQuery': API + urllib.parse.urlencode({**base, **HIDDEN, 'id_above': '<lo-1>', 'id_below': '<lo+W>', 'order_by': 'id', 'order': 'asc', 'per_page': 200}, safe=',<>+-')}
json.dump(res, open(out, 'w'), indent=1)
print(json.dumps(res, indent=1))
