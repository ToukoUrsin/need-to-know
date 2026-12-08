#!/usr/bin/env python3
"""Where the hidden plant posts are: counts only, never which posts.
Counts every research-grade iNaturalist observation of a plant species iNaturalist hides (taxon geoprivacy 'obscured')
in the United States (place_id=1), binned by the public (obscured) point: 2 degree bins over the lower 48 first, then every
non-empty 2 degree bin split into four 1 degree bins. Alaska and Hawaii are one box each. Every request asks per_page=0
(a count, no observation), paced at least 1.1 s apart.
Usage: python3 eval/wild/density.py eval/wild/density.json"""
import json, sys, time, urllib.request
out = sys.argv[1]
UA = {'User-Agent': 'need-to-know-study/0.1 (open-source privacy check; github.com/ToukoUrsin/need-to-know)'}
BASE = 'https://api.inaturalist.org/v1/observations?iconic_taxa=Plantae&taxon_geoprivacy=obscured&quality_grade=research&place_id=1&per_page=0'
last = [0.0]
def count(extra=''):
    for a in range(6):
        wait = 1.1 - (time.time() - last[0])
        if wait > 0: time.sleep(wait)
        last[0] = time.time()
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(BASE + extra, headers=UA), timeout=60))['total_results']
        except Exception as e:
            print('retry', a, e, file=sys.stderr); time.sleep(5 * (a + 1))
    raise SystemExit('failed ' + extra)
def box(s, w, n, e): return '&swlat=%g&swlng=%g&nelat=%g&nelng=%g' % (s, w, n, e)
started = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
total = count()
bins = []
for s in range(24, 50, 2):
    for w in range(-126, -66, 2):
        c = count(box(s, w, s + 2, w + 2))
        print('2deg', s, w, c, file=sys.stderr)
        if not c: continue
        sub = []
        for ds in (0, 1):
            for dw in (0, 1):
                k = count(box(s + ds, w + dw, s + ds + 1, w + dw + 1))
                if k: sub.append({'s': s + ds, 'w': w + dw, 'n': k})
        bins += sub
regions = {'alaska': count(box(51, -180, 72, -129)), 'hawaii': count(box(18, -161, 23, -154))}
res = {'what': 'research-grade observations of plant species iNaturalist hides, United States, counted by 1 degree square of the public (obscured) point; counts only',
       'query': BASE, 'binDeg': 1, 'fetchedAt': started, 'finishedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
       'total': total, 'lower48Sum': sum(b['n'] for b in bins), 'regions': regions,
       'sum': sum(b['n'] for b in bins) + sum(regions.values()), 'bins': bins}
json.dump(res, open(out, 'w'), indent=0)
print('total', total, 'sum', res['sum'], 'bins', len(bins), file=sys.stderr)
