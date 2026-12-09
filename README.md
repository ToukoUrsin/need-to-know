# Need to Know

iNaturalist hides where rare plants grow. The notes people write don't: in a random sample of 600 notes on hidden plant observations in the United States, **157 (26.2%) name a trail, a pond, a preserve or a town inside the hidden square** ([eval/wild](eval/wild)). Need to Know checks the notes you already posted, and the photo and caption you are about to post, and flags every word that leads to the spot.

Live: https://need-to-know.amplify.app · Check an account: https://need-to-know.amplify.app/posted

On those wild notes the checker flags 138 of the 157 (recall 87.9%, precision 87.9%); a plain place-word pattern match gets 72% and 76.9%.

A saved find to try: https://need-to-know.amplify.app/p/19fc722b-5fe6-48da-9b8e-26980e88df37. Press "Ask as a signed-out stranger" and "Ask as a signed-in stranger" to see the database refuse the exact spot. The photo is a CC0 Wikimedia Commons picture, and the point is a public botanical garden.

## The problem

iNaturalist hides the exact location of species that poachers want, and photo sites can remove GPS from a file. Neither reads the caption. "Pitcher plants on the boardwalk at the north end of the cranberry bog" finds the plant as well as coordinates do.

## What it does

0. **Already posted.** Type an iNaturalist username at /posted. The page reads that account's observations whose location is hidden (public API, nothing is written), and checks each note against the place names in its public square. A stranger sees only the count: no words and no posts, and every note it counts is already public on iNaturalist. The account holder proves the account by putting a one-time code in the iNaturalist profile, then sees each leaking note with the words taped, a rewrite to copy and an "Edit on iNaturalist" link. Signed in, the list can be kept in `inat_checks`, a table whose policy gives each row to its owner only. The code is open source, so the profile check stops a casual look, not a determined coder who could read public notes anyway.
1. **The file.** Drop a JPEG. The GPS position, the camera details and any other text blocks are cut out of the file in your browser. The picture data is not re-encoded: the app checks it is unchanged byte for byte. Your name and copyright stay. That clean file is the one you download. The copy on the share page is a smaller re-encode drawn on a canvas, which carries no metadata at all.
2. **The caption.** The app takes the 0.2° grid square around the photo, which is the same square the public map shows, about 20 by 15 km. It looks up every named place inside that square in OpenStreetMap and Wikipedia and flags caption words that name something smaller: a bog, a trail, a creek or a hamlet. County and state names stay. Each flag shows what the word is and how far it is from where you stood. One click rewrites the caption without the flagged words.
3. **The species.** It asks iNaturalist whether it hides this taxon in this area, and adds a small watchlist of plants that are poached where iNaturalist leaves them open.
4. **The private tag.** Save the find, and the public page shows only the square. The exact point is stored in a separate table that only you and the people you invite can read. Each invite link works once and expires after 14 days.

The lookups send only the square, never your point. Every name they return is saved per square in Postgres, so the next check of that square starts at once, and a slow or broken lookup server no longer blocks it (see below).

## Built on the new AWS Amplify

- Hosting with **preview and production environments**. Every change went to a preview URL first.
- **Managed Postgres** with migrations in `migrations/`, applied by `aws amplifygen3 deploy`.
- **Sign-in** with email and password.
- The **Data API**, protected by **row level security**.

```mermaid
flowchart LR
  B[Browser: the checker runs here] -- "publishable key + session" --> API[Amplify Data API]
  B -. "cell only" .-> L[OpenStreetMap, Wikipedia, Nominatim, iNaturalist]
  API --> F[(finds: public half, column grants, check constraints)]
  API --> S[(find_secrets: the point; owner and invited viewers only)]
  API --> I[(find_invites, find_viewers)]
  API --> C[(cell_places: saved names, add-only)]
  API --> Q[(inat_checks: owner only)]
  API -- "accept_invite, owns_find, remember_places" --> D{{security definer functions}}
  A[anon role] -. "no grant: 401" .-> S
```

A find has two halves:

- `finds` is public and holds only the grid cell. A check constraint rejects any box that is not exactly one cell, so a point can't be stored there. The box must also sit on the 0.2° grid and match its cell id. The public photo is refused if it carries any metadata block other than JFIF, a colour profile or the Adobe colour marker, if a metadata marker shows up after the image data starts, or if any bytes trail the end of the image. Every text column (caption, credit, species, common name, licence) is refused if it holds a coordinate pair, down to two decimals (about 1 km), or degrees and minutes. These checks run in Postgres, so they hold even against a modified client.
- Nobody reads `finds.owner_id` through the API: the public columns are granted one by one, and a page asks the `owns_find()` function whether a find is yours. So a public find does not reveal which account posted it, and no one can list every find by one person.
- `find_secrets` holds the point and the original caption. Policies give it to the owner and to invited viewers. The anonymous role has no grant on it at all.

An invite link is accepted through one `security definer` function, which adds the caller as a viewer and returns only the find id.

`cell_places` holds the place names found for each square. Squares are public, so it leaks nothing. Rows come in only through `remember_places()`, which only signed-in accounts may call, which drops names that lie far from the square and caps each square at 6000 names; nobody can update or delete a row. So the worst a bad actor can do is add a name, which adds a flag, never remove one. A check shows the saved names at once, gives each live source 6 seconds when saved names exist, and adds whatever the live answer brings when it arrives.

"Ask as a signed-in stranger" signs in one shared account with no invites (`shared-stranger@example.com`; its password is in `Find.tsx` on purpose). Only if someone has changed that password does it make a throwaway account for your browser.

The share copy of the photo lives in Postgres as base64, not in object storage. It is at most about 650 KB, there is one per find, and keeping it in the row means the same metadata check and the same delete cover it. Deleting a find removes the photo, the point and the invites in one statement.

Every find page has two buttons that send the real query for the point and show the answer. "Ask as a signed-out stranger" gets HTTP 401, code 42501, because the anonymous role has no grant. "Ask as a signed-in stranger" signs in an account the owner never invited (its session stays in memory, so yours is untouched) and gets HTTP 200 with no rows: that is row level security at work.

## Evidence

Numbers are in `src/numbers.json`, and the site's /evidence page shows them.

**In the wild (random sample).** From the 573,977 research-grade iNaturalist observations of hidden-location plants in the US (2026-12-08), we drew 600 notes at random. A separate rater marked the ones that name a place smaller than the public square before the tool ran on them: **157 of 600** (26.2%, 21.7–30.6%). Need to Know flags **138 of the 157** (recall 87.9%, precision 87.9%). The rater is a Claude agent with a written rule (`eval/wild/rater.md`); a second agent with the same rule, blind to the first labels, labelled a seeded random 200 of the notes and agreed on 196 of 200 (Cohen's kappa 0.94; `wild.secondRater` in `src/numbers.json`). Method and counts: `eval/wild/`. The per-note files stay private: a list of posts that walk to a hidden plant is what a digger wants.

**Real accounts (the numbers in the video).** The account check, as a stranger sees it (counts only), run on 30 public accounts picked at random (seed 20261208) from US accounts whose hidden-location plant observations carry notes, newest 40 notes each, 2026-12-08: **119 of 810 notes name the spot, in 14 of the 30 accounts** (`filmWall` in `src/numbers.json`). Every square in the lower 48 and Hawaii that holds hidden plant posts (19,766 squares) has its OpenStreetMap and area names stored with the app (`ops/seed`), together with the English Wikipedia articles a live lookup would return, so a check there never waits on the volunteer map servers: five real accounts from five states took 4.1 to 13.2 s (median 8.3 s) with no failed square, and the wild sample scored the same with the stored names as with the live ones (137 caught, 28 false flags, with the rules of that day). Elsewhere the check asks the volunteer servers, giving each square at most 10 s, and runs the stored squares first: six accounts picked by reviewers, with many squares outside the US, took 4.2 to 24.9 s (median 20 s) in one run and 4.6 to 24.5 s in the next; in an earlier run one of them took 75 s while a volunteer server stalled (`seedStore.speedMixed`).

**Cost.** Amplify free plan. The AWS Budgets alert on Amplify read $0.00 actual and $0.00 forecast on 2026-12-08.

**Captions (held-out test).** We collected 135 Wikimedia Commons photos of species that iNaturalist hides, each with the place it was taken. They were gathered after the caption rules were frozen (`caption.ts` sha1 `da5ff2c07f`). A separate Claude agent, which never saw the tool's output, marked the words in each title and description that lead to the spot. Its labels are in `eval/heldout/labels.json`.

| | Photos that still lead to the spot | 95% interval |
|---|---|---|
| As posted (page coordinates) | 135 of 135 | |
| GPS removed | 58 (43%) | 36.3–52.6% |
| GPS removed and caption rewritten | 22 (16.3%) | 11.1–23.7% |

The tool flags 69% of the words the rater marked. 48.3% of its flags are words the rater marked. 17 of the 77 harmless captions get at least one flag. It misses names that OpenStreetMap does not tag as places, such as research stations, museums and state capitols.

After the held-out run I added two rules: ordinary one-word names such as "Purple" and lower-case words such as "past" are no longer flagged. On the same 135 photos that keeps 22 leaks and the 69% recall, and lifts precision to 51.9% (43.4–61.1%). Later still, a flagged name is widened to its whole phrase ("Sudbury River", not "Sudbury"), the rewrite leaves no stray "Pond" or "Trail" behind, and two-decimal coordinates are flagged. Those leave all three numbers where they were. Last, numbered roads ("off NC 211", "Hwy 12", "I-95") and street names ("Hillside Street") are flagged: on the same 135 photos that gives 21 leaks, 72.9% recall and 53.6% precision. Then credits ("photo by …"), county abbreviations ("Washington Co."), national forests and parks, and cities about as large as the square stopped being flagged, and no flag crosses a sentence end: 22 leaks, 69% recall (five phrases naming Raleigh, Las Vegas and Washington DC are no longer flagged) and 54.6% precision; on the wild sample false flags fell from 28 to 20. Then US cities took their size from the Census (a city covering less than a quarter of the square, such as Framingham, is a town again; Raleigh stays coarse), and numbered streets ("9th Street West"), ranch roads ("RR 337") and more "the old …" landmarks were added: 22 leaks, 72.1% recall and 56% precision on the 135 photos, and 19 false flags on the wild sample. A capitalised name before a lower-case site word ("the Big Ivy picnic area") is flagged too, which catches one more wild note: 138 of 157. The table above stays the frozen result. `npm run eval` re-runs it from a stored snapshot of the place names.

On the 37 photos the rules were tuned on, 15 leaked after GPS removal and 0 after the rewrite.

**Access (the Amplify feature, with and without).** `scripts/access-probe.ts` signs up an owner, an invited viewer and a stranger, saves a find, and makes 10 attempts to read the point, list invites or change the find without an invite.

| | Attempts that got something | Owner reads the point | Viewer reads the point |
|---|---|---|---|
| Row level security on (Amplify cloud preview and local stack) | 0 of 10 | yes | yes |
| Same tables and grants, RLS off (Amplify local stack) | 7 of 10 | yes | yes |

The 3 attempts that fail in both runs are the signed-out ones, because the anonymous role has no grant on those tables.

The home page can also load a real JPEG with a GPS position and a caption in its EXIF (a CC0 Commons photo, set to the public garden), so the whole file path can be tried without your own photo.

## Run it

```
npm ci
aws amplifygen3 local run          # local backend (Postgres, auth, Data API) + Vite dev server
npx tsx scripts/access-probe.ts http://localhost:3001 hpk_v1.local local   # the access test
npx tsx eval/run.ts <cases.json> <out.json>                               # the caption scan over a case file
npm run eval                       # re-runs the 135-photo held-out test offline and prints the numbers
npm test                           # unit tests: JPEG cleaning and caption rules
```

Deploy: `aws amplifygen3 deploy` (preview), `aws amplifygen3 deploy --env production`.

## Layout

- `src/core/jpeg.ts` cuts location segments out of a JPEG without touching the image data.
- `src/core/gazetteer.ts` fetches the place names in one grid cell from OpenStreetMap (Overpass), Wikipedia (GeoSearch) and Nominatim.
- `src/core/caption.ts` holds the flag rules and the rewrite. They are deterministic, with no model in the path.
- `src/core/sensitivity.ts` runs the iNaturalist geoprivacy lookup and the watchlist.
- `migrations/` holds the schema and the policies.
- `scripts/access-probe.ts` is the with/without access test.
- `eval/run.ts` is the caption benchmark runner, `eval/score.ts` scores it, and `eval/heldout/` holds the cases, the rater's labels and the place-name snapshot.
- `src/core/*.test.ts` are the unit tests.

## Data and licences

- Place names © OpenStreetMap contributors (ODbL) and Wikipedia (CC BY-SA).
- Area names come from Nominatim, and for stored US squares from the US Census county boundaries (public domain). Stored OpenStreetMap names come from the Geofabrik extracts (ODbL).
- Species status comes from the iNaturalist API.
- Evaluation photos are Wikimedia Commons files under their own licences. Only their titles, descriptions and page coordinates are kept, in `eval/heldout/cases.json`; the photos are not redistributed.
- Fonts: Archivo and Martian Mono (SIL OFL).

## Limits

- Only JPEG files can be cleaned without re-encoding.
- Place names that appear in neither OpenStreetMap nor Wikipedia are not flagged. Neither is a description with no name, such as "the third pool past the gate".
- The rules were written for English captions.

MIT licence.

Built by Touko Ursin with AI agents (Claude)
