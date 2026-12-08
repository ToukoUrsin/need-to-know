# In the wild: how often do notes on hidden plants give the spot away?

iNaturalist hides the exact location of plant species that poachers want: the public map shows a random point inside a 0.2° square (about 20 × 15 km here). The observer's notes are published as written.

## Sample (collected 2026-12-08, `collect.py`, seed 20261208)
- Population: research-grade observations of plants whose species iNaturalist obscures, in the United States: 573,977 at collection time.
- 130 random id cursors, the 100 observations just below each: 12,887 observations scanned, 1,322 with notes (10.3%).
- 600 of those 1,322 drawn at random (seeded) for labelling and checking.

## Labels before the check
A separate rater (a Claude agent that saw only the 600 notes, never the code, the place lookups or the checker's output) marked each note: does it name a place clearly smaller than the public square (a trail, road, park, preserve, pond, creek, named peak, town, property, or directions from one)?
The labels were written and hashed before the checker ran on these notes:
- labels sha256 `2a4968b07c5270ccd7d19da846c681050fec4489007490bb0ceb673192eb2e5e`
- cases sha256 `4b750d0e6fef4948c3f95f9012720a8a3e06b34ffe03cdf0f2033f9108d83148`

## Why the per-observation files are not in this repo
A list of public posts whose notes name the spot of a hidden plant is exactly what a digger wants. The case file, the labels and the checker's per-note output stay private. Everything here (the counts, the intervals) can be re-measured: `collect.py` draws a fresh sample, and the rater instructions are in `rater.md`.

## Result (`score.ts`, checker at commit 67db1f0; the first run, at 9f7e9ef before numbered roads and street names were flagged, gave 136 caught, 25 false flags)
- 157 of 600 notes name a place smaller than the square: 26.2% (95% interval 21.7–30.6%), from 395 observers. Scaled to the population: about 15000 public posts in the United States.
- Need to Know flags 137 of the 157 (recall 87.3%, 80.5–93.3%); 83% of the notes it flags were marked by the rater (74.5–90.4%); it raises a flag on 6.3% of notes that do not leak.
- A plain pattern match (place words, "near + Name", coordinates; see score.ts): recall 72%, precision 76.9%, false alarms 7.7%. F1 difference 10.8 points (5.5–16.8).
- Place lookups: 41 of the 600 notes sit in a square where one source (mostly Wikipedia, rate limited) still failed after three passes; they are counted as they came out. On the 559 notes with complete lookups: recall 86.4%, precision 81.9%.
- The rater is one Claude agent, not a botanist; the labels are a careful reader's call on "smaller than the square", not ground truth from the field.
- Full numbers: numbers.json in this folder.
