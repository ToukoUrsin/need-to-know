import type { Flag } from '../core/caption'

const SRC: Record<string, string> = { osm: 'OpenStreetMap', wikipedia: 'Wikipedia' }
const KIND: Record<string, string> = {
  nature_reserve: 'nature reserve', protected_area: 'protected area', national_park: 'park', park: 'park', wetland: 'wetland', peak: 'peak', stream: 'stream', river: 'river', brook: 'brook',
  path: 'path', footway: 'footpath', track: 'track', trail: 'hiking route', hamlet: 'hamlet', village: 'village', town: 'town', city: 'town', locality: 'locality', isolated_dwelling: 'farmstead',
  neighbourhood: 'neighbourhood', suburb: 'suburb', island: 'island', farm: 'farm', viewpoint: 'viewpoint', camp_site: 'campsite', attraction: 'attraction', water: 'water', wood: 'wood',
  forest: 'forest', meadow: 'meadow', quarry: 'quarry', wikipedia: 'article with coordinates', spring: 'spring', cliff: 'cliff', valley: 'valley', bog: 'bog', heath: 'heath',
}
const REASON: Record<string, string> = { 'coordinates': 'coordinates', 'grid-ref': 'grid reference', 'named-feature': 'site name pattern', 'near-place': '"near" + a name' }

export function facts(f: Flag): string {
  if (f.reason === 'named-place') {
    // a road named after the lake or creek it runs by is a road, not the water
    const road = /\b(?:Road|Rd\.?|Street|St\.?|Avenue|Ave\.?|Highway|Hwy\.?|Lane|Ln\.?|Drive|Dr\.?|Boulevard|Blvd\.?|Pike|Turnpike|Parkway|Pkwy\.?)[.,;:]?$/i.test(f.text.trim())
    const kind = road ? 'road' : KIND[f.kind ?? ''] ?? (f.kind ?? '').replace(/_/g, ' ')
    // the distance is already in the line above ("Names a place 450 m from where you stood"); one number, not two
    return [SRC[f.source ?? ''] ?? 'map', kind].filter(Boolean).join(' · ')
  }
  return REASON[f.reason] ?? f.reason
}

export function Tags(p: { flags: Flag[]; picked: number | null; onPick: (i: number | null) => void }) {
  return (
    <ul class={'tags' + (p.picked !== null ? ' has-pick' : '')} aria-label="Words that give the place away">
      {p.flags.map((f, i) => (
        <li key={i + f.text}>
          <button type="button" class="tag" data-tag={i} aria-pressed={p.picked === i} onClick={() => p.onPick(p.picked === i ? null : i)}>
            <span class="hole" aria-hidden="true" />
            <span class="stamp">
              <span class={'sev ' + f.severity} aria-hidden="true" />{f.text.replace(/(?<!\b(?:St|Mt|Ft|Pt|Jr|Sr|Co|Rd|Ave))[.,;:]+$/, '')}
              <span class="why">{f.why[0].toUpperCase() + f.why.slice(1)}{f.severity === 'high' ? '' : ' (worth a look)'}</span>
              <span class="facts mono">{facts(f)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
