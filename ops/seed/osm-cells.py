# Named OpenStreetMap features per 0.2 degree cell, from a Geofabrik state extract already filtered and exported by osmium.
# Mirrors the Overpass query in src/core/gazetteer.ts: same tags, same 0.05 degree margin, same kind and bbox rules.
import json, math, sys
CELL = 0.2; M = 0.05
bins = {(s, w) for s, w, n in json.load(open(sys.argv[1]))}
def kind(t):
    for k in ('leisure', 'boundary', 'natural', 'waterway', 'highway'):
        if k in t: return t[k]
    if 'route' in t: return 'trail'
    for k in ('place', 'tourism', 'landuse'):
        if k in t: return t[k]
    return 'osm'
OK = {'leisure': {'nature_reserve', 'park'}, 'boundary': {'protected_area', 'national_park'},
  'natural': set('wetland peak bay beach cliff spring wood heath grassland scrub valley ridge saddle cape water rock cave_entrance hill fell moor bog glacier'.split()),
  'waterway': {'stream', 'river', 'brook', 'waterfall'}, 'place': set('hamlet village town city locality isolated_dwelling neighbourhood suburb island islet farm'.split()),
  'tourism': {'viewpoint', 'camp_site', 'picnic_site', 'attraction', 'information'}, 'landuse': {'forest', 'meadow', 'quarry'}}
def wanted(t, gt):
    if any(t.get(k) in v for k, v in OK.items()): return True
    return t.get('highway') in ('path', 'footway', 'track', 'bridleway') and gt != 'Point'
def coords(g):
    c = g['coordinates']; t = g['type']
    if t == 'Point': return [c]
    if t == 'LineString': return c
    if t == 'Polygon': return [p for r in c for p in r]
    if t == 'MultiPolygon': return [p for poly in c for r in poly for p in r]
    if t == 'MultiLineString': return [p for l in c for p in l]
    return []
out = sys.stdout
for line in sys.stdin:
    line = line.strip().lstrip('\x1e')
    if not line: continue
    try: f = json.loads(line)
    except Exception: continue
    t = f.get('properties') or {}; g = f.get('geometry') or {}
    if 'name' not in t or not wanted(t, g.get('type')): continue
    pts = coords(g)
    if not pts: continue
    lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
    mnla, mxla, mnlo, mxlo = min(lats), max(lats), min(lons), max(lons)
    point = g['type'] == 'Point'
    lat = mnla if point else (mnla + mxla) / 2; lon = mnlo if point else (mnlo + mxlo) / 2
    bb = '' if point else '{%.7f,%.7f,%.7f,%.7f}' % (mnla, mnlo, mxla, mxlo)
    names = []
    for k in ('name', 'name:en', 'official_name', 'alt_name', 'short_name'):
        for n in str(t.get(k) or '').split(';'):
            n = n.strip()
            if 2 <= len(n) <= 160 and n not in names and '\t' not in n and '\n' not in n: names.append(n)
    if not names: continue
    k = kind(t)[:40]
    i0, i1 = math.floor((mnla - M) / CELL), math.floor((mxla + M) / CELL)
    j0, j1 = math.floor((mnlo - M) / CELL), math.floor((mxlo + M) / CELL)
    if (i1 - i0 + 1) * (j1 - j0 + 1) > 400: continue  # a huge boundary is not a place name worth hiding
    for i in range(i0, i1 + 1):
        for j in range(j0, j1 + 1):
            if (math.floor(i * CELL + 1e-9), math.floor(j * CELL + 1e-9)) not in bins: continue
            for n in names: out.write('%d:%d\t%s\t%s\t%.7f\t%.7f\t%s\n' % (i, j, n, k, lat, lon, bb))
