# A digger with a search box

An attack on the 135 held-out photos with no AI anywhere in the loop. The true point of each photo is the coordinate on its Wikimedia Commons page (`eval/heldout/cases.json`), so a leak is a distance in kilometres, not a label.

## Method

1. **Captions.** Each photo's title and description, in two states: GPS removed, caption as published; and after Need to Know's rewrite, as the share page publishes it by default (flagged names cut, and names no map has cut too unless the photographer presses "Not a place"), made offline by `npm run eval` from the stored place-name snapshot (field `published` in `eval/heldout/out.tmp.json`; `rewrite` there is the flags-only rewrite). As published, the page carries the coordinates, so all 135 lead to the spot by construction.
2. **Phrases** (`extract.ts`, fixed rules, no model, and no code or word lists shared with `src/core/caption.ts`): the whole text cut to 200 characters; the title alone; and every maximal run of capitalised words. Hyphens and underscores join words, any other punctuation ends a run, lower-case connectors (of, de, von, ...) may sit inside a run, a number may follow a capitalised word, and a few sentence starters (The, In, Near, Photo, ...) are dropped from the front. Median 4 phrases per caption, at most 30.
3. **Search.** Every phrase goes to two public geocoders over OpenStreetMap data: Nominatim (`nominatim.openstreetmap.org/search`, limit 5) and Photon (`photon.komoot.io/api`, limit 5), one request per 1.1 s per service, with a User-Agent naming the project; answers are cached in `eval/cache/search/` (not committed).
4. **Attacker.** The main attacker knows the public 0.2° square, as on iNaturalist and on a Need to Know public page, and bounds every search to it (Nominatim `viewbox` + `bounded=1`, Photon `bbox`). A weaker attacker sends the same phrases without the square.
5. **Leak.** A caption leaks when any of the top 5 results of any of its phrases lies within 1 km of the true point (also 500 m and 2 km). A stricter "one guess" attacker takes only the top result of the most specific phrase (most words) that finds anything.
6. **Chance level.** For each caption, the same number of pins dropped uniformly at random in the square (seeded Monte Carlo): the expected number of captions that "leak" by luck.
7. **Intervals.** Wilson score 95% intervals over the 135 photos.

## Result (2026-12-11, current rules)

Rules: commit ca87dc3, 2026-12-11, "a plant's or an animal's name is not a place, unless the map has it near the photo" (see `src/numbers.json` `searchAttack.captionSha1`). Rerun 2026-12-13 with the rules at 8803756 ("about 200 m past the National Park Inn" is one flag; named inns, lodges, campgrounds, visitor centers and trailheads are sites): the same counts in every row below, on the answers cached on 2026-12-11 (the rerun sent no new phrase). One command: `npm run eval:search`.

| Square known, Nominatim or Photon, top 5 | GPS removed | After Need to Know |
|---|---|---|
| within 500 m | 34 (18.6–33.1%) | 7 (2.5–10.3%) |
| **within 1 km** | **44 (32.6%, 25.3–40.9%)** | **10 (7.4%, 4.1–13.1%)** |
| within 2 km | 51 (30.0–46.2%) | 18 (8.6–20.1%) |
| random pins, same count (1 km, expected) | 7.5 | 4.7 |

Within 1 km, other attackers: Nominatim only 36 → 5; Photon only 44 → 10; one guess (Nominatim, square known) 28 → 2; without the square (either geocoder) 35 → 2. On the 121 photos whose page coordinates carry 3 or more decimals: 42 → 10. The rewrite stopped 34 of the 44 leaks and made none.

The 10 still found:

- 6 through a state or country name the photographer wrote and the rewrite keeps: "North Carolina" (h002), "Florida" (h032), "Texas" (h081, the Texas Freshwater Fisheries Center 0.3 km), "United States" (h086, h088), "Minnesota" (h136, the Minnesota State Capitol). Three of them (h032, h086, h088) are hits at 0.5–1 km by Photon only, about what random pins give.
- 4 through names the rules do not cut: "Smithsonian" (h128), "Raleigh" / "State Capitol Protest" (h133; Raleigh is a city about the size of the square, which the rules keep on purpose), and "SupremeCourt" inside a file-name title (h135, h137; "US Supreme Court" in the description is cut).

### Earlier runs

| Rules | 500 m | 1 km | 2 km | chance (1 km) | made by the rewrite (1 km) |
|---|---|---|---|---|---|
| 5f07dc8 (flags-only rewrite) | 13 | 17 | 24 | 7.3 | 1 (h112 "New Hampshire") |
| c5134a1 (as the share page publishes: unmapped names cut, split chips) | 13 | 16 | 24 | 7.6 | 2 (h112 "New Hampshire", h132 "Virginia, District of Columbia or Maryland") |
| 721e13f: no area name the caption did not have | 8 | 11 | 18 | 4.6 | 0 |
| current: plant and animal names kept unless a mapped place within 2 km carries them | 7 | 10 | 18 | 4.7 | 0 |

At c5134a1, 5 of the 16 were found only through a state name the rewrite added: "Mississippi" (h033; the caption had it only inside the cut "University of Mississippi Field Station"), "Georgia" (h103, h104; it finds "Georgia's Living Wetlands" at the nature centre the caption named), "New Hampshire" (h112) and "Virginia, District of Columbia or Maryland" (h132, a protest photo; "Maryland" and "District of Columbia" find points near the Capitol). The rewrite now adds back only the area names the caption names in its own words (or by postal code); the month line stays.

At 721e13f, "Pitcher Plant" (h082) was one of the 11: the plant's common name is also the Pitcher Plant Trail, 220 m from the photo (110 m from the nearest piece of the trail by the attack's geocoders). The rules now keep plant and animal names (`public/species-names.json.gz`) but flag one that a mapped place within 2 km of the photo carries, so it is cut.

Against the AI rater's labels (`eval/heldout/labels.json`), with the GPS removed: the attack finds 38 of the 58 photos the rater marked as leaking and 6 of the 77 it marked as harmless.

## Limits

- It measures one attacker with two free geocoders. A person reading the caption, a search engine, or local knowledge does better, so these counts are a lower bound on what leaks.
- Many pins per caption help the attacker (median 2 after the rewrite, 4 before; at most 49); the attacker does not know which pin is right. The one-guess row and the chance level show how much of the count is luck.
- A result's point is OpenStreetMap's node or the centre of its outline; a large park whose centre is far from the plant does not count even when the plant is inside it.
- Some page coordinates are rounded (14 photos have 2 or fewer decimals, up to about 5 km off).
- Geocoders change; a rerun on another day can differ by a few photos. The raw answers are cached locally, not published.

## Files

- `extract.ts` the phrase extractor; `attack.ts` the attack and the counts.
- `results.json` per photo: the phrases sent, and for each geocoder and attacker the distance band of the nearest result and the phrase that found it. No coordinates of the photos or of the results.

Rerun: `npm run eval` (writes `eval/heldout/out.tmp.json`), then `npx tsx eval/search/attack.ts eval/heldout/cases.json eval/heldout/out.tmp.json eval/search/results.json eval/heldout/labels.json`. About 30 minutes with an empty cache.
