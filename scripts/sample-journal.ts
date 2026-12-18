// Writes src/samples/sample-journal.json: the entries of the sample field journal, with the public caption of each made by the
// checker from the stored place names of its square (src/samples/*.gaz.json), and the home page's journal thumbnails with
// every metadata block cut out. The captions were written for this demo; the points are public botanical gardens; the photos
// are CC0 / CC BY from Wikimedia Commons (credits below and in docs/film-credits.md). Run after any change to src/core.
// Usage: npx tsx scripts/sample-journal.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { SAMPLE_FIND_ID, SAMPLE_POINT, SAMPLE_CAPTION, SAMPLE_CREDIT } from '../src/demo'
import { cellOf } from '../src/core/geo'
import { scanCaption, rewrite } from '../src/core/caption'
import { loadSpeciesNames } from '../src/core/speciesNames'
import { noMetadata } from './jpegStrip'

await loadSpeciesNames()
const E = [
  { id: SAMPLE_FIND_ID, gaz: 'garden', point: SAMPLE_POINT, taxonId: 52651, species: 'Sarracenia purpurea', common: 'purple pitcher plant', original: SAMPLE_CAPTION,
    credit: SAMPLE_CREDIT, license: 'CC0 1.0', photo: 'public/samples/pitcher-gps.jpg', takenAt: '2026-06-07T10:00:00Z',
    source: 'https://commons.wikimedia.org/ (the existing sample photo)', garden: 'Garden in the Woods, Framingham, Massachusetts' },
  { id: '6b2e9c41-0d7a-4f3b-8e25-91c4a7d3e5f8', gaz: 'garden', point: [42.3412, -71.4275], taxonId: 55402, species: 'Trillium grandiflorum', common: 'large white trillium',
    original: 'Large white trilliums carpeting the slope above the Lost Pond Trail at Garden in the Woods. Framingham, Massachusetts, May 2026.',
    credit: 'Cbaile19 (Wikimedia Commons, CC0)', license: 'CC0 1.0', photo: 'ops/samples/trillium.jpg', takenAt: '2026-05-09T14:00:00Z',
    source: 'https://commons.wikimedia.org/wiki/File:Trillium_grandiflorum,_2024-04-29,_Trillium_Trail,_01.jpg', garden: 'Garden in the Woods, Framingham, Massachusetts' },
  { id: '9e41c7b2-5a3d-4e6f-b218-0c7d4f9a2b63', gaz: 'orchid', point: [39.7898, -75.6474], taxonId: 47588, species: 'Cypripedium acaule', common: "pink lady's slipper",
    original: "Pink lady's slippers under the oaks on the north side of Hoopes Reservoir, a short walk from the Hobbs Trail. New Castle County, Delaware.",
    credit: 'Will Brown (Wikimedia Commons, CC BY 2.0)', license: 'CC BY 2.0', photo: 'ops/samples/slipper.jpg', takenAt: '2026-05-23T09:30:00Z',
    source: "https://commons.wikimedia.org/wiki/File:Pink_Lady%27s_Slipper_Orchid_(Cypripedium_acaule)_(28911767348).jpg", garden: 'Mt. Cuba Center, Hockessin, Delaware' },
  { id: 'd3a8f160-7b2c-4c9e-a4d5-2e6b0f8c1a97', gaz: 'flytrap', point: [35.8993, -79.0336], taxonId: 52666, species: 'Dionaea muscipula', common: 'Venus flytrap',
    original: 'Venus flytraps catching the evening light by Turtle Pond, a few steps off the Streamside Trail near Chapel Hill. 35.8993, -79.0336',
    credit: 'NC Orchid (Wikimedia Commons, CC BY 2.0)', license: 'CC BY 2.0', photo: 'ops/samples/flytrap.jpg', takenAt: '2026-06-20T19:00:00Z',
    source: 'https://commons.wikimedia.org/wiki/File:Dionaea_muscipula_in_flower_(16977455134).jpg', garden: 'North Carolina Botanical Garden, Chapel Hill' },
]
const entries = E.map(e => {
  const g = JSON.parse(readFileSync('src/samples/' + e.gaz + '.gaz.json', 'utf8'))
  const [lat, lon] = e.point as [number, number]
  const flags = scanCaption({ text: e.original, lat, lon, places: g.places, admin: g.admin, species: [e.species, e.common] })
  const clean = rewrite(e.original, flags, g.admin, cellOf(lat, lon).id)
  return { ...e, cell: cellOf(lat, lon).id, clean, flags: flags.map(f => ({ start: f.start, end: f.end, severity: f.severity, text: f.text })) }
})
writeFileSync('src/samples/sample-journal.json', JSON.stringify({ entries }, null, 1) + '\n')
for (const k of ['trillium', 'slipper', 'flytrap']) writeFileSync('public/samples/thumb-' + k + '.jpg', noMetadata(readFileSync('ops/samples/thumb-' + k + '.jpg')))
for (const e of entries) console.log(e.common, '|', e.clean, '|', e.flags.map(f => f.text).join(', '))
