# The names of living things (public/species-names.json.gz)

The caption check cuts capitalised names that no map knows ("not on our maps"). Plant and animal names are capitalised too ("Oconee Bell", "Gopher Tortoise", "Pink Lady's Slipper"), so the check reads them against this list first: a listed name is a living thing, not a place. One exception: when a mapped place inside the photo's square, within 2 km of the photo, carries the name ("Pitcher Plant" with the Pitcher Plant Trail 220 m away), the map wins and the name is flagged (`src/core/caption.ts`, `src/core/speciesNames.ts`).

## What is in it (built 2026-12-11)

- 47,737 common names (English, iNaturalist's preferred name for each taxon), lower case, hyphens as spaces, grouped by their last word ("lady's slipper" under "slipper"). Singular and plural both match ("Oconee Bell" finds "oconee bells").
- 15,929 genera. A listed genus written with a capital and followed by a lower-case Latin epithet ("Sarracenia alata") is read as a scientific name. The epithets themselves are not listed: they would double the file.
- From 69,189 taxa:

| Set | Query (api.inaturalist.org/v1, locale=en, 500 per page) | Taxa |
|---|---|---|
| Every taxon iNaturalist hides by itself | `observations/species_counts?taxon_geoprivacy=obscured_private` (all pages) | 47,276 |
| Most observed plants | `observations/species_counts?iconic_taxa=Plantae&rank=species` | 15,000 |
| Most observed birds | `…iconic_taxa=Aves&rank=species` | 6,000 |
| Most observed reptiles | `…iconic_taxa=Reptilia&rank=species` | 3,000 |
| Most observed amphibians | `…iconic_taxa=Amphibia&rank=species` | 2,000 |
| Most observed mammals | `…iconic_taxa=Mammalia&rank=species` | 800 |
| Most observed insects | `…iconic_taxa=Insecta&rank=species` | 500 |
| Most observed genera and families (their names, and the last two words of a group name: "pitcher plants" from "North American pitcher plants") | `taxa?rank=genus` / `rank=family`, `order_by=observations_count` | 3,000 / 1,000 |

Size: 296.8 KB gzipped (802 KB as JSON). The host serves files uncompressed, so the file is stored gzipped and unpacked in the browser (`DecompressionStream`); the share page and the account check fetch it once, in parallel with the place lookups. Read it with `gunzip -c public/species-names.json.gz`.

## How it was made

`npx tsx scripts/species-names.ts`: about 160 requests to the public iNaturalist API, one every 1.1 s, with a User-Agent naming the project; every page is cached in `eval/cache/inat-species/` (not committed), so a rerun sends nothing. Common names are iNaturalist's English preferred names; other languages are not in the list.

## Limits

- A name iNaturalist does not have in English, or a local name, is not in the list, and is still treated as a possible place.
- One-word names never beat the map ("Pine", "Bear", "Orange" are in too many place names), and a mapped place over 2 km from the photo does not make a living thing's name a flag.
