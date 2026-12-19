# Need to Know

Post your find, and choose who sees how much. Need to Know turns a photo of a rare plant, a nest or a mushroom patch into a share card in three styles and keeps every find in your own field journal, private until you make it unlisted or public. Everyone gets the picture and a caption that names no place; the exact point goes only to the people you invite, one find at a time or the whole journal with one invite. What makes that safe to post is the check underneath.

iNaturalist hides where rare plants grow. The words people write don't: **a search box finds the plant within 1 km for 44 of 135 public photos of hidden species once the GPS is removed, and for 10 after Need to Know's rewrite** (no AI in that test: the caption's phrases in OpenStreetMap's search, inside the public square; [eval/search](eval/search), rerun with `npm run eval:search`). In a random sample of 600 notes on hidden plant observations in the United States, **157 (26.2%) name a trail, a pond, a preserve or a town inside the hidden square** ([eval/wild](eval/wild)). Those labels are by Claude, an AI rater with one written rule, not a botanist; a second Claude agent, blind to the first, agreed on 196 of 200 notes (Cohen's kappa 0.94). Need to Know checks the notes you already posted, and the photo and caption you are about to post, and flags every word that leads to the spot.

Live: https://need-to-know.amplify.app · Sample journal: https://need-to-know.amplify.app/j/sample · Check an account: https://need-to-know.amplify.app/posted · Demo video: https://youtu.be/pcSFvkPV7So

On those wild notes the checker flags 139 of the 157 (recall 88.5%, precision 88.0%); a plain place-word pattern match gets 72% and 76.9%.

The sample find: https://need-to-know.amplify.app/p/5a3f1d2e-7c4b-4e8a-9f61-2b0c8d4e6a17. Three buttons send the real query for its exact point: as a stranger who is signed out (HTTP 401), as a signed-in stranger (HTTP 200, no rows) and as the invited friend (HTTP 200 with the point). No sign-up needed. The photo is a CC0 Wikimedia Commons picture, and the point is a public botanical garden.

The sample journal: https://need-to-know.amplify.app/j/sample. Four made-up finds in three public botanical gardens, with CC0 and CC BY photos from Wikimedia Commons (credits below). Its three buttons ask for all four exact points at once: signed out (HTTP 401), as a signed-in stranger (HTTP 200, no rows) and as the shared journal member (HTTP 200 with all four points).

## The problem

iNaturalist hides the exact location of species that poachers want, and photo sites can remove GPS from a file. Neither reads the caption. "Pitcher plants on the boardwalk at the north end of the cranberry bog" finds the plant as well as coordinates do.

## What it does

0. **Already posted.** Type an iNaturalist username at /posted. The page reads that account's observations whose location is hidden (public API, nothing is written), and checks each note against the place names in its public square. A stranger sees the count and how far the check got (observations with a hidden location, squares looked up): no words and no posts, and every note it counts is already public on iNaturalist. The whole check stops at 20 s; what was read by then is the answer, marked "Partly checked". The account holder proves the account by putting a one-time code in the iNaturalist profile, then sees each leaking note with the words taped, a rewrite to copy and an "Edit on iNaturalist" link. Signed in, the list can be kept in `inat_checks`, a table whose policy gives each row to its owner only. The code is open source, so the profile check stops a casual look, not a determined coder who could read public notes anyway.
Sharing a find takes four steps, one per screen:

1. **The photo.** Drop a JPEG or use the sample. The GPS position, the camera details and any other text blocks are cut out of the file in your browser. The picture data is not re-encoded: the app checks it is unchanged byte for byte. Your name and copyright stay. That clean file is the one you download. The copy on the share page is a smaller re-encode drawn on a canvas, which carries no metadata at all.
2. **The caption.** The app takes the 0.2° grid square around the photo, which is the same square the public map shows, about 20 by 15 km. It looks up every named place inside that square in OpenStreetMap and Wikipedia and flags caption words that name something smaller: a bog, a trail, a creek or a hamlet. County and state names stay. Each flag shows what the word is and how far it is from where you stood: for a river, a trail or a park, to its nearest point (its shape is asked of OpenStreetMap by name, inside the square's box, and until it comes the stored boxes of its pieces give an estimate marked "about"), never to a label point; a site named after a mapped place is labelled as the site ("Atsion Recreation Area": a recreation area named after a hamlet). One click rewrites the caption without the flagged words: the place phrase and its preposition go, and the rest of the clause stays when it goes on about the find ("Pitcher plants by the Batsto River were in full bloom" becomes "Pitcher plants were in full bloom"; "on the shore of Lake Cochituate" keeps "on the shore"). A distance or direction to a named place ("about ten minutes from Hillsborough", "2 km north of X") goes with the name, whatever the size of the place, also with "the" before the name ("about 200 m past the National Park Inn"). A named inn, hotel, lodge, campground, visitor center or trailhead is one spot, even with "National Park" in its name. Each square gets at most 10 seconds in all: one wall clock per square stops every lookup and the page itself, and if any source has not answered by then the check says "Partly checked" and lists the source, never "safe" (`src/checkCap.test.ts` hangs every lookup and checks that the page gives up at 10 s). A name no map has, such as "just past the John Oliver Cabin" where the cabin is not on OpenStreetMap, is listed as "Not on our maps: check this yourself" and left out of the rewrite unless you mark it "Not a place". Plant and animal names are not places: the app reads capitalised names against 47,700 common names and 15,900 genera from iNaturalist (every taxon iNaturalist hides plus the most observed plants, birds, reptiles, amphibians, mammals and insects; `public/species-names.json.gz`, made by `scripts/species-names.ts`, see `scripts/species-names.md`), so "Oconee Bell" and "Gopher Tortoise" stay in the caption. When a mapped place within 2 km of the photo carries the name, the map wins: "pitcher plant" is flagged next to the Pitcher Plant Trail. These warnings are not counted as flags: on the random sample they appear on 8 of 424 notes that name no place, and on 8 of the 18 leaks the checker misses (`wild.unmapped`). Squares that two or more US states cover keep those state names in the rewrite.
   **The species.** It asks iNaturalist whether it hides this taxon in this area, and adds a small watchlist of plants that are poached where iNaturalist leaves them open. A find that is not a species, or not identified (a nest, a fossil bed, an unidentified orchid), takes a name in your own words instead ("No species to pick? Name it yourself", or "Not identified"): the public page shows that name where a species would be, the find counts as sensitive, and the name goes through the same check as the caption, so "osprey nest at Mud Lake" is published as "Osprey nest".
3. **Who sees what.** A live preview of both halves: everyone gets the photo, the clean caption and the 0.2° square; your people get the exact point and the caption as you wrote it.
4. **Share.** Sign in, and the find is saved. Or press "Try sharing as a demo": no e-mail and no password, a throwaway account whose find, exact point, invites and viewers the database deletes after 24 hours; the invite opens with "Open as a demo guest" in another browser (`demoSandbox` in `src/numbers.json`, 19 of 19 live checks). You get the public link and a one-time invite link, each with a copy button (and your phone's share sheet where the browser has one), and a link to your field journal, which the find went into. Each invite link works once and expires after 14 days.
5. **Post it your way.** The card studio on the share step (ready before you save) and on your find's page draws the card in your browser from the public half only: three styles (Photo: the picture edge to edge with the caption set over it; Fog map: the picture beside the public square on OpenStreetMap, the rest of the map under fog; Field journal: a ruled notebook page with the photo, name, date, caption and the fog map) at three sizes (forum 1200 × 900, chat 1080 × 1350, square 1080 × 1080). Download it, copy it, or hand it to the phone's share sheet. The PNG holds the picture only: `src/core/png.ts` drops every chunk but IHDR, PLTE, tRNS, IDAT and IEND. Fonts: Archivo, Martian Mono and Newsreader, bundled (SIL OFL).

If the caption names another living thing than the one picked ("Venus flytraps" on the pitcher-plant sample), the caption step says so before the card or the public page keeps the old name, and the name can be changed right there.

The public page of a find reads like a post: the photo, the clean caption, the species, the credit and the square on an OpenStreetMap map. The map tiles are picked from the square alone, so loading them tells the tile server nothing about the point. Someone who accepted an invite sees the exact point on the same map and the original caption.

**The field journal.** Every find you save goes into your journal: one page (`/j/<address or id>`) listing your finds as entries, each with its photo, name, clean caption, date and square. You can name it and give it an address. It starts **private**: a page that lists all of one person's finds, with dates and squares, is a list of places to search, even though each find alone hides its point. The keeper can make it **unlisted** (anyone with the link to its id opens it; its address does not, it is listed nowhere and marked `noindex`) or **public**. The sample journal is public: it is labelled sample, and its finds are in public gardens. One journal invite makes the person who opens it a member of the whole journal: they see the exact point of every find in it, also the ones you add later, and nothing outside it. Removing a member takes the points away at once. A demo account's journal lives as long as its finds (24 hours).

The lookups send only the square, never your point. Every name they return is saved per square in Postgres, so the next check of that square starts at once, and a slow or broken lookup server no longer blocks it (see below).

## Built on the new AWS Amplify

- Hosting with **preview and production environments**. Every change went to a preview URL first.
- **Managed Postgres** with migrations in `migrations/`, applied by `aws amplifygen3 deploy`.
- **Sign-in** with email and password.
- The **Data API**, protected by **row level security**.
- Built by Claude Code with the **AWS Agent Toolkit**'s `aws-amplify` skill installed ([docs/agent-toolkit](docs/agent-toolkit); the folder proves the install, not each use, since the build sessions are not published):

![aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code, then list-installed-skills](docs/agent-toolkit/install.png)

```mermaid
flowchart LR
  B[Browser: the checker runs here] -- "publishable key + session" --> API[Amplify Data API]
  B -. "cell only" .-> L[OpenStreetMap, Wikipedia, Nominatim, iNaturalist]
  API --> F[(finds: public half, column grants, check constraints)]
  API --> S[(find_secrets: the point; owner and invited viewers only)]
  API --> I[(find_invites, find_viewers)]
  API --> C[(cell_places: saved names, add-only)]
  API --> Q[(inat_checks: owner only)]
  API --> J[(journals: private, unlisted or public; journal_members, journal_invites)]
  API -- "accept_invite, accept_journal_invite, open_journal, journal_find_ids, find_journal, owns_find, owns_journal, my_journal, remember_places" --> D{{security definer functions}}
  A[anon role] -. "no grant: 401" .-> S
```

A find has two halves:

- `finds` is public and holds only the grid cell. A check constraint rejects any box that is not exactly one cell, so a point can't be stored there. The box must also sit on the 0.2° grid and match its cell id. The public photo is refused if it carries any metadata block other than JFIF, a colour profile or the Adobe colour marker, if a metadata marker shows up after the image data starts, or if any bytes trail the end of the image. Every text column (caption, credit, species, common name, licence) is refused if it holds a coordinate pair, down to two decimals (about 1 km), or degrees and minutes. These checks run in Postgres, so they hold even against a modified client.
- Nobody reads `finds.owner_id` through the API: the public columns are granted one by one, and a page asks the `owns_find()` function whether a find is yours. So a public find does not reveal which account posted it, and no one can list every find by one person.
- `find_secrets` holds the point and the original caption. Policies give it to the owner and to invited viewers. The anonymous role has no grant on it at all.

An invite link is accepted through one `security definer` function, which adds the caller as a viewer and returns only the find id.

Journals (migration `20261218220000_journals`): `journals` is public (title, address), with `owner_id` not granted. A trigger puts every new find into its owner's journal (`finds.journal_id` has no insert or update grant, so no one moves a find into another's journal). `journal_invites` and `journal_members` work like the find invites, one level up: `accept_journal_invite()` locks the invite row, so one link opened by two accounts at the same moment lets exactly one in. One more SELECT policy on `find_secrets` (and on `finds`, for a find its owner made private) gives a member the points of the journal's finds; it asks the definer function `journal_member_of_find()`, so the check sees the membership row rather than the caller's view of it.

Journal visibility (migration `20261219100000_journal_visibility`): `journals.visibility` is `private` (the default), `unlisted` or `public`. The row policy on `journals` lets a caller read a journal only when it is public or the caller keeps it or is a member, so private and unlisted journals cannot be listed or looked up by address. `open_journal(key)` opens one by its id (an unlisted journal's id is its link) or, when public, by its address; `journal_find_ids(jid)` lists a journal's finds only for those who may open it; `find_journal(fid)` names a find's journal on its page only when the journal is public or the reader keeps it or is a member. `finds.journal_id` is no longer readable at all: before, it tied every public find of an account together whatever the journal's setting.

`cell_places` holds the place names found for each square. Squares are public, so it leaks nothing. Rows come in only through `remember_places()`, which only signed-in accounts may call, which drops names that lie far from the square and caps each square at 6000 names; nobody can update or delete a row. Each account may add names for at most 40 squares and 12,000 names a day, and the shared demo accounts add none. So the worst a bad actor can do is add a name, which adds a flag, never remove one. A check shows the saved names at once, gives each live source 6 seconds when saved names exist, and adds whatever the live answer brings when it arrives.

Three shared demo accounts make the audiences one click away: `shared-stranger@example.com`, invited to nothing, `demo-invited-friend@example.com`, invited to the sample find only, and `demo-journal-member@example.com`, a member of the sample journal only. Their passwords are in `src/demo.ts` on purpose, and their sessions stay in memory, so yours is untouched. Because anyone can use them, the database makes them read-only (`demo_accounts`, migration `20261211100000`): they cannot save a find, keep an account check, make or accept an invite, open a journal of their own, or add place names.

The share copy of the photo lives in Postgres as base64, not in object storage. It is at most about 650 KB, there is one per find, and keeping it in the row means the same metadata check and the same delete cover it. Deleting a find removes the photo, the point and the invites in one statement.

The sample find and the sample journal have buttons that send the real query for the point(s) and show the answer; on any other find or journal the same buttons sit folded under "Check what someone else gets", so an owner is not shown stranger buttons as if they were their own view. "As a stranger (signed out)" gets HTTP 401, code 42501, because the anonymous role has no grant. "As a signed-in stranger" gets HTTP 200 with no rows: that is row level security at work. On the sample find, "As the invited friend" gets HTTP 200 with the point.

The account check at /posted shows a stranger one number per account: how many notes name a place smaller than the public square. The notes themselves, the breakdown and "check more" need the profile-code proof that you own the account.

## Evidence

Numbers are in `src/numbers.json`. The site's /evidence page leads with the search-box test and shows the logs behind the other claims: the 70 live access checks, the 78 field-journal checks and the refusals with row level security off (15 of 47, and 20 of 50 for the journal checks), run on the Amplify local stack because a second cloud environment was not available (`eval/live-checks.json`), the stored place names and the database size, both read live from the database (`place_stats`, `db_stats`), the AWS budget reading (`eval/budget.json`) and the Agent Toolkit proof.

**A digger with a search box (no AI in the loop).** Pasting each capitalised phrase of a held-out caption into OpenStreetMap's Nominatim and Photon, searched inside the public square, puts a top-5 result within 1 km of the plant for **44 of the 135 photos once the GPS is removed (32.6%, 25.3–40.9%) and 10 after Need to Know's rewrite as the share page publishes it (7.4%, 4.1–13.1%)**, against about 5 by luck with random pins (within 500 m: 34 → 7; within 2 km: 51 → 18). 6 of the 10 come through a state or country name the photographer wrote, which finds places named after the state inside the square, such as the Minnesota State Capitol; the other 4 are names the rules keep, such as "Smithsonian". The attack also showed that a state the rewrite appended on its own was a search word ("Georgia" finds "Georgia's Living Wetlands" at the nature centre the caption named), so the rewrite now adds back only area names the caption had: 16 → 11. Keeping plant and animal names, but flagging one that a mapped place within 2 km carries, cut "Pitcher Plant" (the Pitcher Plant Trail is 220 m from that photo): 11 → 10 (17 on the rules at 5f07dc8; `searchAttack` and its `history` in `src/numbers.json`, method and per-photo results in `eval/search/`, with no coordinates). Rerun on 2026-12-13 with the rules at 8803756 (the National Park Inn fix, under What it does), on the geocoder answers saved on 2026-12-11: the same counts.

**In the wild (random sample).** From the 573,977 research-grade iNaturalist observations of hidden-location plants in the US (2026-12-08), we drew 600 notes at random. Claude, an AI rater (one Claude agent with a written rule, not a botanist), marked the ones that name a place smaller than the public square before the tool ran on them: **157 of 600** (26.2%, 21.7–30.6%). Need to Know flags **139 of the 157** (recall 88.5%, precision 88.0%). The rule is `eval/wild/rater.md`; a second Claude agent with the same rule, blind to the first labels, labelled a seeded random 200 of the notes and agreed on 196 of 200 (Cohen's kappa 0.94; `wild.secondRater` in `src/numbers.json`). Method and counts: `eval/wild/`. The per-note files stay private: a list of posts that walk to a hidden plant is what a digger wants.

**Scale.** On 2026-12-11 iNaturalist showed 25,583,476 observations with a hidden location (8,085,391 plants), 5,228,091 of them hidden because of the species (1,651,662 plants), and in random samples of about 5,000 each 14.5% of the species-hidden ones carry a note, about 760,000 (10.2% of the plants, about 168,000; `inatScale`, query URLs in `eval/scale/`).

**Real accounts.** The account check, as a stranger sees it (counts only), on 30 public accounts picked at random (seed 20261208) from US accounts whose hidden-location plant observations carry notes, newest 40 notes each, 2026-12-08: **119 of 810 notes name the spot, in 14 of the 30 accounts** (app at 35fd08c; totals under `filmWall` in `src/numbers.json`). Rerun: `node scripts/wall-run.mjs pick --out DIR`, then `run` and `totals` with the same `--out`. The account list stays outside the repository, because it names real people.

**Speed.** On the production database, every US square that holds hidden plant posts (19,766 squares, lower 48 and Hawaii) has its area names, OpenStreetMap names and Wikipedia articles stored with the app (`ops/seed`), so a US check never waits on the volunteer map servers. The preview holds the same names (about 3.65 million rows for the same 19,766 squares, copied from production on 2026-12-11; /evidence reads the count live from `place_stats`), so the preview link checks US squares the same way. On the preview at commit 9774306 (2026-12-11, headless Chromium on the box, two runs each, `postedSpeed` in `src/numbers.json`): kueda 8.7 and 12.6 s (17 squares, one in Japan), loarie 15.4 and 13.8 s (14 squares, five outside the US), and two more accounts: 11.4 and 7.8 s (12 squares) and 8.5 and 6.3 s (19 squares). So an account check took 6.3 to 15.4 s in these runs; the cap is 20 s. The check of each note runs in the page, and now skips every name whose first word is not in the note: on a square with 6,192 names that cut one note from 3.7 s to 0.34 s. Every US square read its stored names; the squares outside the US wait on the public Overpass servers, which were failing during the run, so those came back "Partly checked". The page uses the stored list only when it reads back whole (at least 90% of the count stored for that square, every page read); otherwise it asks the live servers. That fixes the Boiling Spring Lakes, NC report: its 334 OpenStreetMap names and 39 articles were stored, but the old page took a failed read of the stored list as an empty list and showed 0.
Elsewhere the check asks the volunteer servers, and each square stops at 10 s whatever they do: one AbortController cancels every lookup of that square at the limit, what came back is used, and the check says "Partly checked" and names the missing source. On the preview, Oxford and Wengen, where the OpenStreetMap server did not answer, stopped at 10.1 and 10.1 s with "Partly checked" (`checkCap`). A whole account check stops at 20 s. On the share page a slow server loses less: the OpenStreetMap query goes in two parts side by side, a small one for what captions most often name (lakes, peaks, wetlands, reserves, villages) and one for paths, streams and parks, each raced across two public servers; the Wikipedia pages that arrived count even when another page is late; and the town at the square's centre comes from Nominatim with its size. On a judge's square in Nuuksio, Finland, with OpenStreetMap timed out, that flags the lake named at the point (Kalajärvi, from Finnish Wikipedia) and no longer marks Espoo, a city of 326,280 larger than the square (`src/core/judges-dec14.test.ts`). It still says "Partly checked" when a source is missing.

**Re-derive it.** `eval/wild/collect.py` draws a fresh random sample from the public iNaturalist API, `eval/wild/rater.md` is the labelling rule, and `eval/wild/score.ts` scores the checker against your labels.

**Cost.** The AWS Budgets alarm `hk-amplify-1usd` ($1 a month on the AWS Amplify service, credits counted) read $0.00 actual and $0.00 forecast for December 2026, fetched by API on 2026-12-13 (`eval/budget.json`, shown on /evidence). Before credits, Cost Explorer shows $0.0002 of Amplify usage for 1–13 December; both readings cover every Amplify app on the account. /evidence also reads the database's size live from the `db_stats` view (`pg_database_size`).

**Captions (held-out test).** We collected 135 Wikimedia Commons photos of species that iNaturalist hides, each with the place it was taken. They were gathered after the caption rules were frozen (`caption.ts` sha1 `da5ff2c07f`). The labels are by Claude, an AI rater: one Claude agent, which never saw the tool's output, marked the words in each title and description that lead to the spot (`eval/heldout/labels.json`). A second Claude agent, blind to the first labels and to the tool, labelled all 135 again and agreed on 132 of 135 on whether a photo leads to the spot (Cohen's kappa 0.95; `heldout.secondRater` in `src/numbers.json`, labels in `eval/heldout/labels-rater2.json`). No botanist checked either set.

| | Photos that still lead to the spot | 95% interval |
|---|---|---|
| As posted (page coordinates) | 135 of 135 | |
| GPS removed | 58 (43%) | 36.3–52.6% |
| GPS removed and caption rewritten | 22 (16.3%) | 11.1–23.7% |

The tool flags 69% of the words the rater marked. 48.3% of its flags are words the rater marked. 17 of the 77 harmless captions get at least one flag. It misses names that OpenStreetMap does not tag as places, such as research stations, museums and state capitols.

The rules kept improving after the freeze (history in `src/core/caption.ts`); on the same 135 photos they now score:

| Rules | Photos still leading to the spot | Words flagged (recall) | Flags that are right (precision) | Harmless captions flagged |
|---|---|---|---|---|
| Frozen (table above) | 22 | 69% | 48.3% | 17 of 77 |
| Current | 21 | 73.6% | 64.7% | 7 of 77 |

The table above stays the frozen result. `npm run eval` re-runs it from a stored snapshot of the place names.

On the 37 photos the rules were tuned on, 15 leaked after GPS removal and 0 after the rewrite.

**Access (the Amplify feature, with and without).** `scripts/live-checks.ts` signs up an owner, an invited friend, a stranger and two more accounts, and sends 70 requests to the production app through the public Data API as each of them, as a signed-out client and as the two shared demo accounts: read the point, list invites and viewers, write to someone else's find, accept one invite from two accounts at the same moment, put coordinates in the public half, and more. Every answer is in `eval/live-checks.json`.

| | Requests | Should be refused | Refused | Should work | Worked |
|---|---|---|---|---|---|
| Row level security on (Amplify production, 2026-12-19; the cloud preview gave the same before) | 70 | 58 | 58 | 12 | 12 |
| Same tables, row level security off (Amplify local stack: no second cloud environment was available) | 57 | 47 | 32 | 10 | 10 |
| Field journals, row level security on (Amplify production, 2026-12-19; the cloud preview gave the same before) | 78 | 58 | 58 | 20 | 20 |
| Field journals, row level security off on eight tables (Amplify local stack, 2026-12-19; 69 of 69 as expected on the same stack with it on) | 69 | 50 | 30 | 19 | 18 |

The field-journal checks (in the same script, reported apart under `journal`): a keeper with two finds, two members, a stranger and two more accounts. Members read every point of the journal, also of a find added after they joined, and none outside it; a stranger and a signed-out client read none; a member cannot make a journal invite, rename the journal, see who else is a member or remove one; a removed member loses the points at once; in 3 rounds two accounts opened one journal invite at the same moment and each time exactly one got in; the shared demo member reads the four sample points and nothing else. Since 2026-12-19 they also check journal visibility: a private journal opens for its keeper and members only (by the table, by `open_journal`, by `journal_find_ids`, by `find_journal`), an unlisted one opens by its link but not by its address and cannot be listed, a public one opens for anyone, only the keeper can change the setting, and nobody can read or filter by `finds.journal_id`. With row level security off on the local stack (`ops/rls-off/run.sh`), 20 of the 50 journal refusals leaked: a stranger read the journal's points, listed its members and invites, renamed it or made it public, a member passed it on, and private and unlisted journals could be listed. The 30 that held come from grants, constraints and the functions that open a journal, which check the setting themselves. Without the policies, later checks found what earlier leaks had left (a stranger removed members, a member deleted a point), so one allowed control read one point instead of two. The local stack has no sample journal, so the demo-member checks ran only in the cloud.

In 3 rounds two accounts accepted one invite link at the same moment, and each time exactly one got in. With row level security off (a run on the Amplify local stack, because a second cloud environment was not available; details below), a signed-in stranger reads the point and the original caption, lists the invites and viewers, rewrites or deletes someone else's find, and the invited friend can make new invites. The signed-out refusals hold in both runs, because the anonymous role has no grant on those tables. The run with row level security off used the Amplify local stack: a second cloud environment needs a new IAM role, which this AWS account does not allow. The stack was deleted right after the run. The demo-account checks ran on the preview and on production.

The home page can also load a real JPEG with a GPS position and a caption in its EXIF (a CC0 Commons photo, set to the public garden), so the whole file path can be tried without your own photo.

## Run it

```
npm ci
aws amplifygen3 local run          # local backend (Postgres, auth, Data API) + Vite dev server
npx tsx scripts/live-checks.ts http://localhost:3001 hpk_v1.local local    # the access test
npx tsx eval/run.ts <cases.json> <out.json>                               # the caption scan over a case file
npm run eval                       # re-runs the 135-photo held-out test offline and prints the numbers
npm test                           # unit tests: JPEG cleaning and caption rules
```

Deploy: `aws amplifygen3 deploy` (preview), `aws amplifygen3 deploy --env production`. Promoting to production also needs `AWS_BIN=aws npx tsx scripts/demo-setup.ts production` once, which makes the two demo accounts and the sample find linked above (see `docs/RUNBOOK.md`).

## Layout

- `src/core/jpeg.ts` cuts location segments out of a JPEG without touching the image data.
- `src/core/gazetteer.ts` fetches the place names in one grid cell from OpenStreetMap (Overpass), Wikipedia (GeoSearch) and Nominatim.
- `src/core/caption.ts` holds the flag rules and the rewrite. They are deterministic, with no model in the path.
- `src/core/sensitivity.ts` runs the iNaturalist geoprivacy lookup and the watchlist.
- `migrations/` holds the schema and the policies.
- `scripts/live-checks.ts` is the access test (with and without row level security); `scripts/access-probe.ts` is its first, 10-attempt version.
- `scripts/demo-setup.ts` makes the shared demo accounts, the sample find and the sample journal on an environment; `scripts/sample-journal.ts` writes the sample journal's clean captions.
- `src/shareCard.ts` draws the three card styles; `src/core/png.ts` keeps only the picture's chunks; `src/pages/Journal.tsx` is the field journal.
- `eval/run.ts` is the caption benchmark runner, `eval/score.ts` scores it, and `eval/heldout/` holds the cases, the rater's labels and the place-name snapshot.
- `src/core/*.test.ts` are the unit tests.

## Data and licences

- Place names © OpenStreetMap contributors (ODbL) and Wikipedia (CC BY-SA).
- Area names come from Nominatim, and for stored US squares from the US Census county boundaries (public domain). Stored OpenStreetMap names come from the Geofabrik extracts (ODbL).
- Species status comes from the iNaturalist API.
- Evaluation photos are Wikimedia Commons files under their own licences. Only their titles, descriptions and page coordinates are kept, in `eval/heldout/cases.json`; the photos are not redistributed.
- Map tiles © OpenStreetMap contributors, from tile.openstreetmap.org.
- Fonts: Archivo, Martian Mono and Newsreader (SIL OFL), bundled in `public/fonts`.
- Sample journal photos (Wikimedia Commons; the finds and their captions are made up, the points are public botanical gardens): purple pitcher plants by Clump (CC0); large white trillium, `Trillium_grandiflorum,_2024-04-29,_Trillium_Trail,_01.jpg` by Cbaile19 (CC0); pink lady's slipper, `Pink_Lady's_Slipper_Orchid_(Cypripedium_acaule)_(28911767348).jpg` by Will Brown (CC BY 2.0); Venus flytrap, `Dionaea_muscipula_in_flower_(16977455134).jpg` by NC Orchid (CC BY 2.0). Stored with every metadata block cut out.

## Limits

- Only JPEG files can be cleaned without re-encoding.
- Place names that appear in neither OpenStreetMap nor Wikipedia are not flagged. Neither is a description with no name, such as "the third pool past the gate".
- The rules were written for English captions.
- The host answers HTTP 200 for every address without a file extension (its single-page fallback, the only routing setting `amplify.jsonc` has). An unknown address, find or journal shows a not-found page marked `noindex`, not a 404 status.

MIT licence.

Built by AI agents (Claude) run by Touko Ursin
