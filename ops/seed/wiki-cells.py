# The English Wikipedia articles a live check would get for each stored US cell (ops/seed/README.md), from the enwiki dumps:
# geo_tags (coordinates) joined with page (title, namespace, redirect). The app asks list=geosearch around the cell's 5 sample
# points (src/core/geo.ts samplePoints, rounded to 4 decimals as the URL carries them), radius 10 km, gslimit 100, which
# returns primary coordinates of main-namespace pages, nearest first. Here: the same points, the same radius on the same
# sphere (Elasticsearch's arc distance), the 100 nearest per point, then one row per (title, lat, lon) per cell.
# Usage: python3 wiki-cells.py admin.tsv geo_tags.sql.gz page.sql.gz OUT.tsv.gz > stat.json
import gzip, json, math, re, sys
ADMIN, GEO, PAGE, OUT = sys.argv[1:5]
R = 6371008.7714                     # Elasticsearch's mean earth radius (geo_distance, arc)
RADIUS = 10000.0; LIMIT = 100

def columns(path):
    cols = []
    with gzip.open(path, 'rt', encoding='utf-8', errors='replace') as f:
        on = False
        for l in f:
            if l.startswith('CREATE TABLE'): on = True; continue
            if on:
                m = re.match(r'\s+`(\w+)`', l)
                if m: cols.append(m.group(1))
                elif l.startswith(')'): break
    return cols

def unq(s):   # MySQL string literal body
    return re.sub(r'\\(.)', lambda m: {'n': '\n', 't': '\t', 'r': '\r', '0': '\0'}.get(m.group(1), m.group(1)), s)

FIELD = re.compile(r"'(?:[^'\\]|\\.)*'|NULL|[^,]+")
TUPLE = re.compile(r"\(((?:'(?:[^'\\]|\\.)*'|[^'()])*)\)")
def tuples(path):
    with gzip.open(path, 'rt', encoding='utf-8', errors='replace') as f:
        for l in f:   # one tuple per line in current dumps ("INSERT INTO ... VALUES" alone on its line), several in older ones
            if l.startswith('INSERT INTO'): l = l[l.index('VALUES') + 6:]
            elif not l.startswith('('): continue
            for m in TUPLE.finditer(l):
                yield FIELD.findall(m.group(1))

def jsround(x): return math.floor(x * 1e6 + 0.5) / 1e6        # Math.round(x * 1e6) / 1e6 in cellOf
cells = []
for l in open(ADMIN):
    c = l.split('\t')[0]; i, j = map(int, c.split(':'))
    south, north, west, east = jsround(i * 0.2), jsround((i + 1) * 0.2), jsround(j * 0.2), jsround((j + 1) * 0.2)
    clat, clon = jsround((i + 0.5) * 0.2), jsround((j + 0.5) * 0.2)
    q = (north - south) / 4
    pts = [(clat, clon), (clat - q, clon - q), (clat - q, clon + q), (clat + q, clon - q), (clat + q, clon + q)]
    cells.append((c, [(float('%.4f' % a), float('%.4f' % b)) for a, b in pts]))
lat0 = min(p[0] for _, ps in cells for p in ps) - 0.2; lat1 = max(p[0] for _, ps in cells for p in ps) + 0.2
lon0 = min(p[1] for _, ps in cells for p in ps) - 0.4; lon1 = max(p[1] for _, ps in cells for p in ps) + 0.4

stat = {'cells': len(cells)}
gc = columns(GEO); stat['geoColumns'] = gc
ix = {k: gc.index(k) for k in ('gt_page_id', 'gt_globe', 'gt_primary', 'gt_lat', 'gt_lon')}
coords = {}; n = 0
for t in tuples(GEO):
    n += 1
    if len(t) != len(gc): stat['geoBad'] = stat.get('geoBad', 0) + 1; continue
    if t[ix['gt_globe']] != "'earth'" or t[ix['gt_primary']] != '1' or t[ix['gt_lat']] == 'NULL': continue
    la, lo = float(t[ix['gt_lat']]), float(t[ix['gt_lon']])
    if lat0 <= la <= lat1 and lon0 <= lo <= lon1: coords.setdefault(int(t[ix['gt_page_id']]), []).append((la, lo))
stat['geoRows'] = n; stat['primaryInBox'] = sum(len(v) for v in coords.values()); stat['pagesInBox'] = len(coords)
stat['pagesWithTwoPrimary'] = sum(1 for v in coords.values() if len(v) > 1)

pc = columns(PAGE); stat['pageColumns'] = pc[:5]
assert pc[:4] == ['page_id', 'page_namespace', 'page_title', 'page_is_redirect'], pc
PAGE_RE = re.compile(r"\((\d+),(-?\d+),'((?:[^'\\]|\\.)*)',([01]),")
title = {}; drop = {'notMain': 0, 'redirect': 0}
with gzip.open(PAGE, 'rt', encoding='utf-8', errors='replace') as f:
    for l in f:
        if not (l.startswith('(') or l.startswith('INSERT INTO')): continue
        for m in PAGE_RE.finditer(l):
            pid = int(m.group(1))
            if pid not in coords: continue
            if m.group(2) != '0': drop['notMain'] += 1; continue
            if m.group(4) == '1': drop['redirect'] += 1; continue
            title[pid] = unq(m.group(3)).replace('_', ' ')
stat.update(drop); stat['mainPages'] = len(title); stat['noPageRow'] = len(coords) - len(title) - drop['notMain'] - drop['redirect']

# 0.1 degree buckets
B = {}
for pid, t in title.items():
    for la, lo in coords[pid]: B.setdefault((math.floor(la * 10), math.floor(lo * 10)), []).append((la, lo, t))
def dist(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c); dp = p2 - p1; dl = math.radians(d - b)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(min(1.0, math.sqrt(h)))
rows = 0; capped = 0; per = []
with gzip.open(OUT, 'wt', encoding='utf-8', newline='\n') as o:
    for c, pts in cells:
        got = {}
        for la, lo in pts:
            bi = math.floor(la * 10); bj = math.floor(lo * 10)
            span = math.ceil(0.0905 / max(0.05, math.cos(math.radians(abs(la) + 0.1))) / 0.1) + 1
            near = []
            for di in (-1, 0, 1):
                for dj in range(-span, span + 1):
                    for (a, b, t) in B.get((bi + di, bj + dj), ()):
                        d = dist(la, lo, a, b)
                        if d <= RADIUS: near.append((d, t, a, b))
            near.sort()
            if len(near) > LIMIT: capped += 1
            for d, t, a, b in near[:LIMIT]: got.setdefault((t, a, b), d)
        for (t, a, b) in sorted(got):
            if '\t' in t or '\n' in t: continue
            o.write('%s\t%s\t%r\t%r\n' % (c, t, a, b)); rows += 1
        per.append(len(got))
per.sort()
stat.update({'rows': rows, 'pointsCapped': capped, 'perCell': {'max': per[-1], 'median': per[len(per) // 2], 'p90': per[int(len(per) * 0.9)], 'zero': sum(1 for x in per if x == 0)}})
print(json.dumps(stat))
