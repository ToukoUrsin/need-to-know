# Stored place names for US cells

A check needs, for each 0.2° square, the county and state names and every named place OpenStreetMap has in and around the
square. The live sources are public volunteer servers (Nominatim allows one request a second; the Overpass servers are often
busy and answer 504), so for the United States the app also keeps both in its own Amplify database:

- `admin-cells.py`: county, state and country for the centre of every 0.2° cell in the 1° squares that hold hidden plant
  observations (`bins.json`: the lower 48 from `eval/wild/density.json`, plus Hawaii counted per 1° square), from the US
  Census county boundaries (public domain). 19,766 cells.
- `osm-run.sh` + `osm-cells.py`: the OpenStreetMap extract of each state, and of the Canadian provinces and Mexico along the
  border (Geofabrik, ODbL), filtered with osmium to the tags the live Overpass query asks for, then cut into cells the way
  Overpass selects: a node when it lies in the cell box widened by 0.05°, a way when one of its segments crosses that box, a
  relation (hiking routes, river and forest relations) when one of its member nodes or ways does, edges included. Position and
  bounds are what Overpass returns with `out bb`. Names: `name`, `name:en`, `official_name`, `alt_name`, `short_name`,
  split on `;`.
- `build-seed.py`: one row per name and kind in a cell (the live answer lists every segment of a stream or trail; the checker
  reads a name once, and the row kept is a cell-sized one when there is one, so a coarse name stays coarse), cells in order of
  hidden observations, written as SQL batches in `load/`. Against what is stored already (the earlier seed file, or the
  `out/` folder of the last load) it sends only the difference, and it deletes only rows that earlier seed runs wrote
  (`SEED_TS`), never a name a check saved. `cell_admin.osm_names` marks a cell's list as complete.
- `load.sh`: runs the batches with `aws amplifygen3 backend seed --env production --file …`, vacuums after each, and stops
  before the database passes `LIMIT_MB` (830; the free plan holds 1 GB).
- `wiki-run.sh` + `wiki-cells.py`: the English Wikipedia articles a live check gets, from the enwiki `geo_tags` and `page`
  dumps (Wikimedia, CC BY-SA): primary coordinates on Earth, main namespace, no redirects, and for each of the cell's 5 sample
  points (rounded to 4 decimals, as the page's URL carries them) the 100 nearest within 10 km on Elasticsearch's sphere, which
  is what `list=geosearch` with `gsradius=10000&gslimit=100` returns. One row per title and position, in `wiki/cells.tsv.gz`.
- `wiki-build.py wiki/counts.json YYYY-MM-DD`: the SQL batches in `load-wiki/` (rows `source = 'wikipedia'`, `kind =
  'wikipedia'`, as the live lookup saves them; `cell_admin.wiki_names` and `wiki_date` mark the list as complete, and the
  first batch adds those two columns if migration `20261209100000_cell_wiki` has not run yet). `counts.json` is the rows
  per cell already stored (`select cell_id, count(*) n from public.cell_places group by 1`): a cell that would pass 6000
  names stays live. Loaded with `LOAD=load-wiki LIMIT_MB=895 bash load.sh`. A later dump would first delete the rows of
  this load (`added_by is null`, `source = 'wikipedia'`, `added_at` of its batches).
- `wiki-alt.py`: as `alt-gaz.py`, for the Wikipedia articles.

All of it runs on a build machine (`drun`), not in the app. In the app (`src/check.ts`), a cell with a stored list skips
Nominatim, Overpass and Wikipedia; any other cell uses the live servers as before. There, Wikipedia gets at most 3 requests in
flight across the whole page, and after a 429 every request waits out its Retry-After (at most 2 retries); on /posted a square
that takes longer than 20 s counts as failed.

Now (2026-12-09, extracts of 2026-12-08, enwiki dump of 2026-12-03): all 19,766 cells have the full OpenStreetMap list,
3,121,355 rows; 19,765 have the full Wikipedia list, 525,839 rows (the other cell already holds 5,829 names, near the
6,000 a page reads; 838 cells have no article, as live). The database is 861 MB of the 1 GB plan.

**Stored = live.** For cell 179:-396 (Chapel Hill) the live query returned 2,369 elements, 912 distinct names and kinds; the
store has 902. The 10 missing are one-letter trail boards ("A" to "J"): `cell_places` takes names of 2 to 160 characters.
Two other differences seen in spot checks: a hiking route made of a single way has the way's name and position, which is the
table key, so one row stands for both; and edits made after the extract (it is a day old) show only live.

**Same answers.** `alt-gaz.py` swaps the OpenStreetMap names and area names in the wild sample's snapshot for the stored ones
(419 of 423 cells; the other 4 are in Alaska and the Pacific), and `eval/wild/score.ts` scores both (`alt-run.sh`): 137
caught and 28 false flags with the stored names, the same as live. The sample itself stays in `priv/`, which is not committed.

**Wikipedia stored = live.** Three cells against the live geosearch on 2026-12-09: Chapel Hill (179:-396) 139 and 139,
New York City (203:-370, every point at the 100 cap) 499 and 499, rural Montana (224:-555) 8 and 8, the same titles each
time; positions differ by about 1e-8 degrees (the dump keeps 8 decimals). In the wild sample (`wiki-alt.py`, 419 cells) the
stored lists hold 27,514 titles, the live answers 25,040, 25,027 in both: 31 cells' live Wikipedia lookups had failed when the
sample was taken, 10 live-only titles are pages renamed or created after the dump, 3 sit at the 10 km or 100-article edge.
Scored with the committed checker: 137 caught, 28 false flags with stored Wikipedia, and with everything stored, the same as
live, and no lookup failures (41 live).

Run: `drun -- bash osm-run.sh` (or split `EXTRACTS` over several machines), `python3 build-seed.py PREVIOUS [other.json]`,
`bash load.sh`.
