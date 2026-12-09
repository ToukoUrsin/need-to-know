# Builds src/core/us-areas.json from US Census files (public domain):
#  bigCities: incorporated places of 60 km2 or more, by state, with their area (land + water, km2). A city node in OpenStreetMap
#    carries no outline, so the caption rules use this to tell a city about as large as the grid square (coarse) from a smaller one.
#  mixedCells: 0.2-degree cells in the lower 48 and Hawaii that more than one state covers (each by at least 1% of the cell), so a
#    rewrite there names only the country, not the state read at the cell's centre.
# Run on a build machine: bash ops/seed/us-areas.sh
import csv, io, json, math, re, sys, urllib.request, zipfile
import shapefile
from shapely.geometry import shape, box
from shapely.strtree import STRtree

def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'need-to-know-build'})
    return urllib.request.urlopen(req, timeout=120).read()

STATES = {}
z = zipfile.ZipFile(io.BytesIO(get('https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_place_national.zip')))
txt = z.read(z.namelist()[0]).decode('latin-1')
rows = list(csv.reader(io.StringIO(txt), delimiter='\t'))
head = [h.strip() for h in rows[0]]
SUFFIX = re.compile(r'\s+(?:city and borough|consolidated government.*|unified government.*|metropolitan government.*|metro government.*|urban county|municipality|city|town|village|borough|CDP|Town|plantation|comunidad|zona urbana)(?:\s*\(balance\))?$')

sz = zipfile.ZipFile(io.BytesIO(get('https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_state_500k.zip')))
for n in sz.namelist(): open('/tmp/' + n, 'wb').write(sz.read(n))
r = shapefile.Reader('/tmp/cb_2023_us_state_500k')
fields = [f[0] for f in r.fields[1:]]
geoms, names, usps2name = [], [], {}
for sr in r.shapeRecords():
    rec = dict(zip(fields, sr.record))
    usps2name[rec['STUSPS']] = rec['NAME']
    if rec['STUSPS'] in ('AK', 'PR', 'VI', 'GU', 'MP', 'AS'): continue
    geoms.append(shape(sr.shape.__geo_interface__)); names.append(rec['NAME'])

big = {}
for row in rows[1:]:
    d = dict(zip(head, [c.strip() for c in row]))
    if d.get('FUNCSTAT') not in ('A', 'B', 'C', 'G', 'S', 'F', 'N', 'I') : pass
    if d['LSAD'] == '57': continue  # CDP: not a city, OpenStreetMap seldom tags them city
    area = (int(d['ALAND']) + int(d['AWATER'])) / 1e6
    if area < 60: continue
    st = usps2name.get(d['USPS'])
    if not st: continue
    nm = SUFFIX.sub('', d['NAME']).strip()
    big.setdefault(st, {})[nm] = round(area)

tree = STRtree(geoms)
mixed = []
for i in range(int(18.8 / 0.2), int(49.6 / 0.2) + 1):
    for j in range(int(math.floor(-160.4 / 0.2)), int(math.floor(-66.8 / 0.2)) + 1):
        c = box(j * 0.2, i * 0.2, (j + 1) * 0.2, (i + 1) * 0.2)
        hits = [k for k in tree.query(c) if geoms[k].intersects(c)]
        if len(hits) < 2: continue
        cov = {names[k] for k in hits if geoms[k].intersection(c).area >= 0.01 * c.area}
        if len(cov) >= 2: mixed.append(f'{i}:{j}')

out = {'source': 'US Census 2023 Gazetteer places and cartographic state boundaries (public domain)', 'bigCityMinKm2': 60,
       'bigCities': big, 'mixedCells': mixed}
json.dump(out, open(sys.argv[1], 'w'), separators=(',', ':'), ensure_ascii=False)
print('states', len(big), 'cities', sum(len(v) for v in big.values()), 'mixed', len(mixed))
