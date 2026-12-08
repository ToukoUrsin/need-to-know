#!/bin/bash
# Runs on a drun machine (never on the box): downloads each US state extract from Geofabrik, keeps the tags the checker asks
# Overpass for, and writes one TSV of (cell, name, kind, lat, lon, bbox) per state into out/.
set -u
cd "$(dirname "$0")"; mkdir -p out tmp
STATES="${STATES:-alabama alaska arizona arkansas california colorado connecticut delaware district-of-columbia florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new-hampshire new-jersey new-mexico new-york north-carolina north-dakota ohio oklahoma oregon pennsylvania rhode-island south-carolina south-dakota tennessee texas utah vermont virginia washington west-virginia wisconsin wyoming}"
one() {
  s=$1; [ -s out/$s.tsv.gz ] && return
  curl -sfL --retry 3 -o tmp/$s.pbf https://download.geofabrik.de/north-america/us/$s-latest.osm.pbf || { echo "FAIL download $s"; return; }
  osmium tags-filter -O -o tmp/$s.f.pbf tmp/$s.pbf nwr/leisure=nature_reserve,park nwr/boundary=protected_area,national_park nwr/natural=wetland,peak,bay,beach,cliff,spring,wood,heath,grassland,scrub,valley,ridge,saddle,cape,water,rock,cave_entrance,hill,fell,moor,bog,glacier nwr/waterway=stream,river,brook,waterfall w/highway=path,footway,track,bridleway nwr/place=hamlet,village,town,city,locality,isolated_dwelling,neighbourhood,suburb,island,islet,farm nwr/tourism=viewpoint,camp_site,picnic_site,attraction,information nwr/landuse=forest,meadow,quarry 2>tmp/$s.err && rm -f tmp/$s.pbf
  osmium export -O -f geojsonseq -o tmp/$s.geojsonseq tmp/$s.f.pbf 2>>tmp/$s.err && rm -f tmp/$s.f.pbf
  python3 osm-cells.py bins.json < tmp/$s.geojsonseq | gzip -6 > out/$s.tsv.gz && rm -f tmp/$s.geojsonseq
  echo "done $s $(zcat out/$s.tsv.gz | wc -l)"
}
export -f one
echo $STATES | tr ' ' '\n' | xargs -P 6 -I{} bash -c 'one {}'
date -u +%FT%TZ > out/FINISHED
