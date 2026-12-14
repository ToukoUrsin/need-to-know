// Writes src/samples/sample-find.json: the sample find as the home page shows it, with the public caption and the flags on the
// original caption exactly as the checker makes them from the stored names of the garden's square. Run after any change to src/core.
// Usage: npx tsx scripts/sample-find.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { SAMPLE_FIND_ID, SAMPLE_POINT, SAMPLE_CAPTION, SAMPLE_CREDIT } from '../src/demo'
import { cellOf } from '../src/core/geo'
import { scanCaption, rewrite } from '../src/core/caption'

const gaz = JSON.parse(readFileSync('src/samples/garden.gaz.json', 'utf8'))
const [lat, lon] = SAMPLE_POINT
const flags = scanCaption({ text: SAMPLE_CAPTION, lat, lon, places: gaz.places, admin: gaz.admin, species: ['Sarracenia purpurea', 'purple pitcher plant'] })
const c = cellOf(lat, lon)
const clean = rewrite(SAMPLE_CAPTION, flags, gaz.admin, c.id)
writeFileSync('src/samples/sample-find.json', JSON.stringify({ id: SAMPLE_FIND_ID, original: SAMPLE_CAPTION, clean, credit: SAMPLE_CREDIT,
  species: 'Sarracenia purpurea', common: 'purple pitcher plant', taxonId: 52651, point: SAMPLE_POINT, cell: c.id,
  flags: flags.map(f => ({ start: f.start, end: f.end, severity: f.severity, text: f.text })) }, null, 1) + '\n')
console.log(clean)
