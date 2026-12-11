# A digger with a search box

An attack on the 135 held-out photos with no AI anywhere in the loop. The true point of each photo is the coordinate on its Wikimedia Commons page (`eval/heldout/cases.json`), so a leak is a distance in kilometres, not a label.

## Method

1. **Captions.** Each photo's title and description, in two states: GPS removed, caption as published; and after Need to Know's rewrite (rules at commit 5f07dc8, `caption.ts` sha1 `05e9595cfe`, made offline by `npm run eval` from the stored place-name snapshot). As published, the page carries the coordinates, so all 135 lead to the spot by construction.
2. **Phrases** (`extract.ts`, fixed rules, no model, and no code or word lists shared with `src/core/caption.ts`): the whole text cut to 200 characters; the title alone; and every maximal run of capitalised words. Hyphens and underscores join words, any other punctuation ends a run, lower-case connectors (of, de, von, ...) may sit inside a run, a number may follow a capitalised word, and a few sentence starters (The, In, Near, Photo, ...) are dropped from the front. Median 4 phrases per caption, at most 30.
3. **Search.** Every phrase goes to two public geocoders over OpenStreetMap data: Nominatim (`nominatim.openstreetmap.org/search`, limit 5) and Photon (`photon.komoot.io/api`, limit 5), one request per 1.1 s per service, with a User-Agent naming the project; answers are cached in `eval/cache/search/` (not committed).
4. **Attacker.** The main attacker knows the public 0.2° square, as on iNaturalist and on a Need to Know public page, and bounds every search to it (Nominatim `viewbox` + `bounded=1`, Photon `bbox`). A weaker attacker sends the same phrases without the square.
5. **Leak.** A caption leaks when any of the top 5 results of any of its phrases lies within 1 km of the true point (also 500 m and 2 km). A stricter "one guess" attacker takes only the top result of the most specific phrase (most words) that finds anything.
6. **Chance level.** For each caption, the same number of pins dropped uniformly at random in the square (seeded Monte Carlo): the expected number of captions that "leak" by luck.
7. **Intervals.** Wilson score 95% intervals over the 135 photos.

## Result (2026-12-11)

| Square known, Nominatim or Photon, top 5 | GPS removed | After Need to Know | 
|---|---|---|
| within 500 m | 34 (18.6–33.1%) | 13 (5.7–15.8%) |
| **within 1 km** | **44 (32.6%, 25.3–40.9%)** | **17 (12.6%, 8–19.2%)** |
| within 2 km | 51 (30–46.2%) | 24 (12.2–25.1%) |
| random pins, same count (1 km, expected) | 7.5 | 7.3 |

Within 1 km, other attackers: Nominatim only 36 → 12; Photon only 44 → 15; one guess (Nominatim, square known) 28 → 6; without the square (either geocoder) 35 → 5. On the 121 photos whose page coordinates carry 3 or more decimals: 42 → 17.

The rewrite stopped 28 of the 44 search-box leaks and made 1 new one. **It still leaks in 17 of 135 (about 39% of the leaks found before it).** Of those 17:

- 10 are found through a state or country name the rewrite keeps or adds at the end ("Mississippi", "Texas", "Georgia", "Minnesota", "New Hampshire", "United States"). Searched inside the square, a state name finds what is named after the state: the University of Mississippi Field Station, the Texas Freshwater Fisheries Center, the Minnesota State Capitol, "Georgia's Living Wetlands". Some of these are luck (a "Carolina Way" 0.7 km away, a "United Methodist Church" 0.9 km away); the random-pin chance level is about 7 captions.
- 7 are names the rules do not flag or keep on purpose: Broadstone (visitor centre), Kew Gardens, Smithsonian, Raleigh / State Capitol, US Supreme Court (2), and "Pitcher Plant", the plant's own common name, which is also the name of a trail 110 m from the photo.

Against the AI rater's labels (`eval/heldout/labels.json`), with the GPS removed: the attack finds 38 of the 58 photos the rater marked as leaking and 6 of the 77 it marked as harmless.

## Limits

- It measures one attacker with two free geocoders. A person reading the caption, a search engine, or local knowledge does better, so these counts are a lower bound on what leaks.
- Many pins per caption help the attacker (median 4, at most 49); the attacker does not know which pin is right. The one-guess row and the chance level show how much of the count is luck.
- A result's point is OpenStreetMap's node or the centre of its outline; a large park whose centre is far from the plant does not count even when the plant is inside it.
- Some page coordinates are rounded (14 photos have 2 or fewer decimals, up to about 5 km off).
- Geocoders change; a rerun on another day can differ by a few photos. The raw answers are cached locally, not published.

## Files

- `extract.ts` the phrase extractor; `attack.ts` the attack and the counts.
- `results.json` per photo: the phrases sent, and for each geocoder and attacker the distance band of the nearest result and the phrase that found it. No coordinates of the photos or of the results.

Rerun: `npm run eval` (writes `eval/heldout/out.tmp.json`), then `npx tsx eval/search/attack.ts eval/heldout/cases.json eval/heldout/out.tmp.json eval/search/results.json eval/heldout/labels.json`. About 30 minutes with an empty cache.
