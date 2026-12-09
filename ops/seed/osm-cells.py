# Named OpenStreetMap features per 0.2 degree cell, from a Geofabrik extract already filtered by osmium tags-filter.
# Mirrors the live Overpass query in src/core/gazetteer.ts, so a stored cell holds what Overpass would return for it:
#  - the same tags (route=hiking relations and waterway relations included), the same names (name, name:en, official_name,
#    alt_name, short_name, split on ';'), the same kind rule;
#  - the same selection: Overpass picks a way when one of its segments crosses the cell box widened by 0.05 degrees, and a
#    relation when one of its member nodes or ways does; here each segment and member is placed in the cells its own box
#    (widened by the margin) touches, never the whole object's box, so a long river or a big forest outline lands only in
#    the cells it really passes, as on Overpass;
#  - the same position: a node's point; for a way or relation the middle of its bounds and the bounds themselves
#    (Overpass "out bb": a relation's bounds span its member nodes and ways).
# Usage: python3 osm-cells.py bins.json filtered.pbf > cells.tsv   (cell, name, kind, lat, lon, bbox)
import json, math, sys
import osmium
CELL = 0.2; M = 0.05
bins = {(s, w) for s, w, n in json.load(open(sys.argv[1]))}
PBF = sys.argv[2]
OK = {'leisure': {'nature_reserve', 'park'}, 'boundary': {'protected_area', 'national_park'},
  'natural': set('wetland peak bay beach cliff spring wood heath grassland scrub valley ridge saddle cape water rock cave_entrance hill fell moor bog glacier'.split()),
  'waterway': {'stream', 'river', 'brook', 'waterfall'}, 'place': set('hamlet village town city locality isolated_dwelling neighbourhood suburb island islet farm'.split()),
  'tourism': {'viewpoint', 'camp_site', 'picnic_site', 'attraction', 'information'}, 'landuse': {'forest', 'meadow', 'quarry'}}
TAGKEYS = list(OK) + ['highway', 'route', 'name', 'name:en', 'official_name', 'alt_name', 'short_name']
def tags(o):
    return {k: o.tags.get(k) for k in TAGKEYS if k in o.tags}
def wanted(t, typ):
    if 'name' not in t: return False
    if any(t.get(k) in v for k, v in OK.items()): return True
    if typ == 'w' and t.get('highway') in ('path', 'footway', 'track', 'bridleway'): return True
    if typ == 'r' and t.get('route') == 'hiking': return True
    return False
def kind(t):
    for k in ('leisure', 'boundary', 'natural', 'waterway', 'highway'):
        if k in t: return t[k]
    if 'route' in t: return 'trail'
    for k in ('place', 'tourism', 'landuse'):
        if k in t: return t[k]
    return 'osm'
def names(t):
    out = []
    for k in ('name', 'name:en', 'official_name', 'alt_name', 'short_name'):
        for n in str(t.get(k) or '').split(';'):
            n = n.strip()
            # 2..160 characters: the cell_places check constraint (Overpass also returns one-letter names, e.g. trail boards "A")
            if 2 <= len(n) <= 160 and n not in out and '\t' not in n and '\n' not in n: out.append(n)
    return out
E = 1e-9   # Overpass boxes include their edges: a point exactly on a margin edge (GNIS points often sit on round values) counts
def rng(lat, lon):
    return (math.floor((lat - M - E) / CELL), math.floor((lat + M + E) / CELL), math.floor((lon - M - E) / CELL), math.floor((lon + M + E) / CELL))
def add_rect(cells, a, b):
    for i in range(min(a[0], b[0]), max(a[1], b[1]) + 1):
        for j in range(min(a[2], b[2]), max(a[3], b[3]) + 1):
            cells.add((i, j))
out = sys.stdout
def emit(t, cells, lat, lon, bb):
    ns = names(t)
    if not ns or not cells: return
    k = kind(t)[:40]
    b = '' if bb is None else '{%.7f,%.7f,%.7f,%.7f}' % bb
    for (i, j) in cells:
        if (math.floor(i * CELL + 1e-9), math.floor(j * CELL + 1e-9)) not in bins: continue
        for n in ns: out.write('%d:%d\t%s\t%s\t%.7f\t%.7f\t%s\n' % (i, j, n, k, lat, lon, b))

# pass 1: the wanted relations and the members they need
rels = []; rel_ways = set(); rel_nodes = set()
class Rels(osmium.SimpleHandler):
    def relation(self, r):
        t = tags(r)
        if not wanted(t, 'r'): return
        ws = [m.ref for m in r.members if m.type == 'w']; ns = [m.ref for m in r.members if m.type == 'n']
        rels.append((t, ws, ns)); rel_ways.update(ws); rel_nodes.update(ns)
Rels().apply_file(PBF)

# pass 2: nodes and ways (with node locations); members of wanted relations are remembered
way_geo = {}; node_geo = {}
class Main(osmium.SimpleHandler):
    def node(self, n):
        if n.id in rel_nodes and n.location.valid(): node_geo[n.id] = (n.location.lat, n.location.lon)
        if not n.tags or 'name' not in n.tags: return
        t = tags(n)
        if not wanted(t, 'n') or not n.location.valid(): return
        la, lo = n.location.lat, n.location.lon
        cells = set(); r = rng(la, lo); add_rect(cells, r, r)
        emit(t, cells, la, lo, None)
    def way(self, w):
        need = w.id in rel_ways
        t = tags(w) if 'name' in w.tags else {}
        want = bool(t) and wanted(t, 'w')
        if not (need or want): return
        cells = set(); prev = None; last = None
        mnla = mnlo = 1e9; mxla = mxlo = -1e9
        for nd in w.nodes:
            loc = nd.location
            if not loc.valid(): continue
            la, lo = loc.lat, loc.lon
            if la < mnla: mnla = la
            if la > mxla: mxla = la
            if lo < mnlo: mnlo = lo
            if lo > mxlo: mxlo = lo
            r = rng(la, lo)
            if prev is None: add_rect(cells, r, r)
            elif r != prev or last is None:
                key = (prev, r)
                if key != last: add_rect(cells, prev, r); last = key
            prev = r
        if prev is None: return
        bb = (mnla, mnlo, mxla, mxlo)
        if need: way_geo[w.id] = (cells, bb)
        if want: emit(t, cells, (mnla + mxla) / 2, (mnlo + mxlo) / 2, bb)
Main().apply_file(PBF, locations=True, idx='flex_mem')

for t, ws, ns in rels:
    cells = set(); mnla = mnlo = 1e9; mxla = mxlo = -1e9; any_ = False
    for w in ws:
        g = way_geo.get(w)
        if not g: continue
        cells |= g[0]; a, b, c, d = g[1]; any_ = True
        mnla = min(mnla, a); mnlo = min(mnlo, b); mxla = max(mxla, c); mxlo = max(mxlo, d)
    for n in ns:
        g = node_geo.get(n)
        if not g: continue
        r = rng(*g); add_rect(cells, r, r); any_ = True
        mnla = min(mnla, g[0]); mnlo = min(mnlo, g[1]); mxla = max(mxla, g[0]); mxlo = max(mxlo, g[1])
    if any_: emit(t, cells, (mnla + mxla) / 2, (mnlo + mxlo) / 2, (mnla, mnlo, mxla, mxlo))
print('relations %d, member ways %d' % (len(rels), len(way_geo)), file=sys.stderr)
