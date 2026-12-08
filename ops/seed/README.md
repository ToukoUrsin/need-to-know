# Stored place names for US cells

A check needs, for each 0.2° square, the county and state names and every named place OpenStreetMap has in and around the
square. The live sources are public volunteer servers (Nominatim allows one request a second; the Overpass servers are often
busy), so for the United States the app also keeps both in its own Amplify database:

- `admin-cells.py`: county, state and country for the centre of every 0.2° cell in the 1° squares that hold hidden plant
  observations (19,695 cells), from the US Census county boundaries (public domain). Cells whose box reaches into Canada or
  Mexico are marked, because the US extract lacks the names across the border.
- `osm-run.sh` + `osm-cells.py`: the OpenStreetMap extract of each state (Geofabrik, ODbL), filtered with osmium to the same
  tags the live Overpass query asks for, cut into cells with the same 0.05° margin. One row per name and kind in a cell.
- `build-seed.py`: `seed.sql` for `aws amplifygen3 backend seed --env production --file seed.sql`: area names for every cell,
  and the OpenStreetMap names for the cells with the most hidden observations, up to a row budget that keeps the database
  well inside the free plan.

All of it runs on a build machine (`drun`), not in the app. In the app (`src/check.ts`), a cell with stored names skips
Nominatim and Overpass; any other cell uses the live servers as before. Wikipedia is always asked live.

Check that the stored names give the same answers as the live servers did: `alt-gaz.py` swaps the OpenStreetMap names and
area names in the wild sample's snapshot for the stored ones, and `eval/wild/score.ts` scores both.
