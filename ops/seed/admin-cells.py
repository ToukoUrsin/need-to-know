# County, state and country for the centre of every 0.2 degree cell in the 1 degree bins that hold hidden plant observations,
# from the US Census cartographic boundary file (public domain). Stands in for the two Nominatim lookups per cell.
import io, json, math, sys, urllib.request, zipfile
import shapefile
from shapely.geometry import shape, Point
from shapely.strtree import STRtree
URL = 'https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_county_500k.zip'
z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(URL).read()))
base = [n[:-4] for n in z.namelist() if n.endswith('.shp')][0]
r = shapefile.Reader(shp=io.BytesIO(z.read(base + '.shp')), dbf=io.BytesIO(z.read(base + '.dbf')), shx=io.BytesIO(z.read(base + '.shx')))
f = [x[0] for x in r.fields[1:]]
geoms, recs = [], []
for sr in r.iterShapeRecords():
    d = dict(zip(f, sr.record))
    geoms.append(shape(sr.shape.__geo_interface__)); recs.append((d['NAMELSAD'], d['STATE_NAME']))
tree = STRtree(geoms)
# Canada and Mexico (Natural Earth, public domain): a cell whose box reaches across the border is not marked as fully
# seeded, because the US extract lacks the names on the other side
NE = 'https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_0_countries.zip'
z2 = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(urllib.request.Request(NE, headers={'User-Agent': 'Mozilla/5.0'})).read()))
b2 = [n[:-4] for n in z2.namelist() if n.endswith('.shp')][0]
r2 = shapefile.Reader(shp=io.BytesIO(z2.read(b2 + '.shp')), dbf=io.BytesIO(z2.read(b2 + '.dbf')), shx=io.BytesIO(z2.read(b2 + '.shx')))
f2 = [x[0] for x in r2.fields[1:]]
foreign = [shape(sr.shape.__geo_interface__) for sr in r2.iterShapeRecords() if dict(zip(f2, sr.record)).get('ADM0_A3') in ('CAN', 'MEX')]
from shapely.ops import unary_union
foreign = unary_union(foreign).buffer(0)
from shapely.geometry import box
bins = json.load(open(sys.argv[1]))
n = 0
for s, w, _ in bins:
    for di in range(5):
        for dj in range(5):
            i = round(s / 0.2) + di; j = round(w / 0.2) + dj
            p = Point((j + 0.5) * 0.2, (i + 0.5) * 0.2)
            hit = [k for k in tree.query(p) if geoms[k].contains(p)]
            if not hit:
                k = tree.nearest(p)
                if geoms[k].distance(p) > 0.1: continue
                hit = [k]
            county, state = recs[hit[0]]
            border = 1 if foreign.intersects(box(j * 0.2 - 0.05, i * 0.2 - 0.05, (j + 1) * 0.2 + 0.05, (i + 1) * 0.2 + 0.05)) else 0
            print('%d:%d\t%s\t%s\t%d' % (i, j, county, state, border)); n += 1
print(n, file=sys.stderr)
