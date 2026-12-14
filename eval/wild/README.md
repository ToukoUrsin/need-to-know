# In the wild: how often do notes on hidden plants give the spot away?

iNaturalist hides the exact location of plant species that poachers want: the public map shows a random point inside a 0.2° square (about 20 × 15 km here). The observer's notes are published as written.

## Sample (collected 2026-12-08, `collect.py`, seed 20261208)
- Population: research-grade observations of plants whose species iNaturalist obscures, in the United States: 573,977 at collection time.
- 130 random id cursors, the 100 observations just below each: 12,887 observations scanned, 1,322 with notes (10.3%).
- 600 of those 1,322 drawn at random (seeded) for labelling and checking.

## Labels before the check
An AI rater (a Claude agent that saw only the 600 notes, never the code, the place lookups or the checker's output) marked each note: does it name a place clearly smaller than the public square (a trail, road, park, preserve, pond, creek, named peak, town, property, or directions from one)?
The labels were written and hashed before the checker ran on these notes:
- labels sha256 `2a4968b07c5270ccd7d19da846c681050fec4489007490bb0ceb673192eb2e5e`
- cases sha256 `4b750d0e6fef4948c3f95f9012720a8a3e06b34ffe03cdf0f2033f9108d83148`

## Why the per-observation files are not in this repo
A list of public posts whose notes name the spot of a hidden plant is exactly what a digger wants. The case file, the labels and the checker's per-note output stay private. Everything here (the counts, the intervals) can be re-measured: `collect.py` draws a fresh sample, and the rater instructions are in `rater.md`.

## Result (`score.ts`, checker at commit 1190f0f, caption.ts sha1 05e9595cfe; history of earlier runs in `wild.checker.history` in `src/numbers.json`)
- 157 of 600 notes name a place smaller than the square: 26.2% (95% interval 21.7–30.6%), from 395 observers. Scaled to the population: about 15000 public posts in the United States.
- Need to Know flags 139 of the 157 (recall 88.5%, 81.8–94.4%); 88.0% of the notes it flags were marked by the rater (83.5–92.5%); it raises a flag on 4.3% of notes that do not leak.
- A plain pattern match (place words, "near + Name", coordinates; see score.ts): recall 72%, precision 76.9%, false alarms 7.7%. F1 difference 13.9 points (7.6–21.7).
- Place lookups: 41 of the 600 notes sit in a square where one source (mostly Wikipedia, rate limited) still failed after three passes; they are counted as they came out. On the 559 notes with complete lookups: recall 87.8%, precision 87.2%.
- The rater is one Claude agent (an AI rater), not a botanist; the labels are a careful reader's call on "smaller than the square", not ground truth from the field. A second Claude agent with the same rule, blind to the first labels, labelled a seeded random 200 and agreed on 196 of 200 (Cohen's kappa 0.94; `wild.secondRater` in `src/numbers.json`).
- Full numbers: numbers.json in this folder.
