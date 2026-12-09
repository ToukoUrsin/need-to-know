#!/bin/bash
# Runs on a drun machine (never on the box): downloads each Geofabrik extract (the US states, and the Canadian provinces and
# Mexico for the cells along the border), keeps the tags the live Overpass query asks for, and writes one TSV of
# (cell, name, kind, lat, lon, bbox) per extract into out/.
set -u
cd "$(dirname "$0")"; mkdir -p out tmp
command -v osmium >/dev/null || { (sudo -n apt-get update -qq && sudo -n apt-get install -y -qq osmium-tool) >/dev/null 2>&1 || (apt-get update -qq && apt-get install -y -qq osmium-tool) >/dev/null 2>&1; }
python3 -c 'import osmium' 2>/dev/null || pip install -q osmium >/dev/null 2>&1 || pip install -q --break-system-packages osmium >/dev/null 2>&1
osmium --version | head -1; python3 -c 'import osmium.version as v; print("pyosmium", v.pyosmium_release)'
US="alabama arizona arkansas california colorado connecticut delaware district-of-columbia florida georgia idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new-hampshire new-jersey new-mexico new-york north-carolina north-dakota ohio oklahoma oregon pennsylvania rhode-island south-carolina south-dakota tennessee texas utah vermont virginia washington west-virginia wisconsin wyoming"
NB="canada/british-columbia canada/alberta canada/saskatchewan canada/manitoba canada/ontario canada/quebec canada/new-brunswick mexico"
EXTRACTS="${EXTRACTS:-$(for s in $US; do echo us/$s; done) $NB}"
one() {
  p=$1; s=${p//\//-}; [ -s out/$s.tsv.gz ] && return
  for k in 1 2 3; do curl -sfL --retry 3 -o tmp/$s.pbf https://download.geofabrik.de/north-america/$p-latest.osm.pbf && break; sleep 20; done
  [ -s tmp/$s.pbf ] || { echo "FAIL download $p"; return; }
  osmium tags-filter -O -o tmp/$s.f.pbf tmp/$s.pbf nwr/leisure=nature_reserve,park nwr/boundary=protected_area,national_park nwr/natural=wetland,peak,bay,beach,cliff,spring,wood,heath,grassland,scrub,valley,ridge,saddle,cape,water,rock,cave_entrance,hill,fell,moor,bog,glacier nwr/waterway=stream,river,brook,waterfall w/highway=path,footway,track,bridleway r/route=hiking nwr/place=hamlet,village,town,city,locality,isolated_dwelling,neighbourhood,suburb,island,islet,farm nwr/tourism=viewpoint,camp_site,picnic_site,attraction,information nwr/landuse=forest,meadow,quarry 2>tmp/$s.err || { echo "FAIL filter $p"; return; }
  osmium fileinfo -g header.option.osmosis_replication_timestamp tmp/$s.pbf > out/$s.ts 2>/dev/null; rm -f tmp/$s.pbf
  if python3 osm-cells.py bins.json tmp/$s.f.pbf 2>>tmp/$s.err | gzip -6 > tmp/$s.tsv.gz && [ ${PIPESTATUS[0]} -eq 0 ]; then mv tmp/$s.tsv.gz out/$s.tsv.gz; echo "done $p $(zcat out/$s.tsv.gz | wc -l) $(cat out/$s.ts)"; else echo "FAIL cells $p"; tail -3 tmp/$s.err; fi
  rm -f tmp/$s.f.pbf
}
export -f one
echo $EXTRACTS | tr ' ' '\n' | xargs -P ${PAR:-6} -I{} bash -c 'one {}'
date -u +%FT%TZ > out/FINISHED
