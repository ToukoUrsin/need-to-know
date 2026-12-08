import { SAMPLES, sampleGazetteer } from '../src/samples'
import { scanCaption, rewrite } from '../src/core/caption'
for (const s0 of SAMPLES) {
  const s = { ...s0, gazetteer: await sampleGazetteer(s0.id) }
  const flags = scanCaption({ text: s.caption, lat: s.lat, lon: s.lon, places: s.gazetteer.places, admin: s.gazetteer.admin, species: [s.taxon.name, s.taxon.commonName!] })
  console.log('\n' + s.id + ': ' + s.caption)
  for (const f of flags) console.log('  [' + f.reason + '/' + f.severity + '] ' + f.text + ' ' + (f.km ?? '') + ' ' + (f.source ?? '') + ' ' + (f.kind ?? ''))
  console.log('  => ' + rewrite(s.caption, flags, s.gazetteer.admin))
}
