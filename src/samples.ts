// Demo samples. The captions were written for this demo and the points are public gardens; no real wild location is shown.
// The place names around each square were fetched once (scripts/make-sample.ts) so the first scan is instant; checking your own photo looks them up live.
import type { Gazetteer } from './core/gazetteer'
import type { Taxon } from './core/sensitivity'

export interface Sample { id: string; short: string; lat: number; lon: number; caption: string; taxon: Taxon }
// Loaded on demand so the first paint does not wait for a megabyte of place names.
const G: Record<string, () => Promise<any>> = {
  garden: () => import('./samples/garden.gaz.json'),
  flytrap: () => import('./samples/flytrap.gaz.json'),
  orchid: () => import('./samples/orchid.gaz.json'),
}
const cache = new Map<string, Promise<Gazetteer>>()
export function sampleGazetteer(id: string): Promise<Gazetteer> {
  if (!cache.has(id)) cache.set(id, G[id]().then(m => { const g = m.default ?? m; return { places: g.places, admin: g.admin, countryCode: g.countryCode, errors: [] } }))
  return cache.get(id)!
}
const DEF = [
 {
  "id": "garden",
  "short": "pitcher plants",
  "lat": 42.3376,
  "lon": -71.4243,
  "taxon": {
   "id": 52651,
   "name": "Sarracenia purpurea",
   "commonName": "purple pitcher plant",
   "rank": "species",
   "ancestorIds": [
    48460,
    47126,
    211194,
    47125,
    47124,
    47181,
    52649,
    52650,
    52651
   ]
  },
  "caption": "Purple pitcher plants in full bloom along the Lost Pond Trail at Garden in the Woods, just past Hop Brook. Framingham, Massachusetts, June 2026."
 },
 {
  "id": "flytrap",
  "short": "Venus flytraps",
  "lat": 35.8993,
  "lon": -79.0336,
  "taxon": {
   "id": 52666,
   "name": "Dionaea muscipula",
   "commonName": "Venus flytrap",
   "rank": "species",
   "ancestorIds": [
    48460,
    47126,
    211194,
    47125,
    47124,
    47366,
    51937,
    52661,
    52666
   ]
  },
  "caption": "Venus flytraps catching the evening light by Turtle Pond, a few steps off the Streamside Trail near Chapel Hill. 35.8993, -79.0336"
 },
 {
  "id": "orchid",
  "short": "lady's slippers",
  "lat": 39.7843,
  "lon": -75.6327,
  "taxon": {
   "id": 47588,
   "name": "Cypripedium acaule",
   "commonName": "pink lady's slipper",
   "rank": "species",
   "ancestorIds": [
    48460,
    47126,
    211194,
    47125,
    47163,
    47218,
    47217,
    211065,
    47589,
    904149,
    47588
   ]
  },
  "caption": "Pink lady's slippers under the oaks on the north side of Hoopes Reservoir, a short walk from the Hobbs Trail. New Castle County, Delaware."
 }
]
export const SAMPLES: Sample[] = DEF
