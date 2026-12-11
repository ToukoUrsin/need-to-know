# How many hidden iNaturalist observations carry a note

`inat-scale.py` asks the public iNaturalist API (read-only, one request per 1.1 s). Run 2026-12-11T09:21:27Z; every query URL is in `inat-scale.json`.

- **Counts** are the API's `total_results` (`per_page=0`). "Hidden" is `obscuration=obscured,private`: the public map shows a square or nothing, because the species is sensitive (taxon geoprivacy) or because the observer chose it. "Hidden because of the species" is `taxon_geoprivacy=obscured_private`.
- **Notes.** The API cannot filter on "has a description", so the share is estimated: 80 random windows of consecutive observation ids (seed 20261211), every matching observation in each window read in full, a note counted when `description` is not empty. Equal-width windows give every observation the same chance; the 95% interval is a seeded bootstrap over windows.

| | Observations | Hidden | With a note (sample) | Hidden with a note (estimate) |
|---|---|---|---|---|
| All taxa, any reason | 404,743,905 | 25,583,476 | 792 of 5049 (15.7%, 12.3–20.1%) | 4,013,094 (3,140,077–5,148,363) |
| Plants, any reason | 164,915,328 | 8,085,391 | 532 of 4998 (10.6%, 8.6–13.3%) | 860,630 (691,449–1,074,193) |
| All taxa, hidden because of the species | | 5,228,091 | 706 of 4855 (14.5%, 11.4–18.9%) | 760,254 (593,999–990,112) |
| Plants, hidden because of the species | | 1,651,662 | 463 of 4556 (10.2%, 8.3–12.4%) | 167,849 (137,293–205,438) |

A note is not a leak: in the US random sample (`eval/wild`), 26.2% of notes on species-hidden plants name a place smaller than the square. The counts include observations of any quality grade.

Rerun: `python3 eval/scale/inat-scale.py eval/scale/inat-scale.json` (about 10 minutes).
