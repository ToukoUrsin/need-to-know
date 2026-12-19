import type { Flag } from '../core/caption'

const SRC: Record<string, string> = { osm: 'OpenStreetMap', wikipedia: 'Wikipedia' }
const KIND: Record<string, string> = {
  nature_reserve: 'nature reserve', protected_area: 'protected area', national_park: 'park', park: 'park', wetland: 'wetland', peak: 'peak', stream: 'stream', river: 'river', brook: 'brook',
  path: 'path', footway: 'footpath', track: 'track', trail: 'hiking route', hamlet: 'hamlet', village: 'village', town: 'town', city: 'town', locality: 'locality', isolated_dwelling: 'farmstead',
  neighbourhood: 'neighbourhood', suburb: 'suburb', island: 'island', farm: 'farm', viewpoint: 'viewpoint', camp_site: 'campsite', attraction: 'attraction', water: 'water', wood: 'wood',
  forest: 'forest', meadow: 'meadow', quarry: 'quarry', recreation_ground: 'recreation area', common: 'common', garden: 'garden', wikipedia: 'article with coordinates', spring: 'spring', cliff: 'cliff', valley: 'valley', bog: 'bog', heath: 'heath',
}
const REASON: Record<string, string> = { 'coordinates': 'coordinates', 'grid-ref': 'grid reference', 'named-feature': 'site name pattern', 'near-place': 'a town named with a site' }

export function facts(f: Flag): string {
  if (f.reason === 'named-place') {
    // a road named after the lake or creek it runs by is a road, not the water
    const road = /\b(?:Road|Rd\.?|Street|St\.?|Avenue|Ave\.?|Highway|Hwy\.?|Lane|Ln\.?|Drive|Dr\.?|Boulevard|Blvd\.?|Pike|Turnpike|Parkway|Pkwy\.?)[.,;:]?$/i.test(f.text.trim())
    const kind = road ? 'road' : KIND[f.kind ?? ''] ?? (f.kind ?? '').replace(/_/g, ' ')
    // a site named after a mapped place ("Atsion Recreation Area" after the hamlet Atsion): the site's own word, then what the
    // map has, so the chip never calls a recreation area a hamlet
    if (f.base && !road) return kind + ' · named after a ' + (KIND[f.base] ?? f.base.replace(/_/g, ' ')) + ' on ' + (SRC[f.source ?? ''] ?? 'the map')
    // the distance is already in the line above ("Names a place 450 m from where you stood"); one number, not two
    return [SRC[f.source ?? ''] ?? 'map', kind].filter(Boolean).join(' · ')
  }
  // the word that put the name here ("behind Haltia" says "behind", not "near")
  if (f.reason === 'near-place' && f.cue) return '"' + f.cue + '" + a name'
  if (f.reason === 'near-place' && f.kind === 'distance') return 'a distance from a name'
  return REASON[f.reason] ?? f.reason
}

/** The order the chips are shown in: names that give the spot away first ("high"), then the ones worth a look, nearest first.
 *  The caption keeps its own order; each chip keeps its index in it, so picking a chip still marks its words. */
export function chipOrder(flags: Flag[]): number[] {
  const rank = (f: Flag) => (f.severity === 'high' ? 0 : 1)
  return flags.map((_, i) => i).sort((a, b) => rank(flags[a]) - rank(flags[b]) || (flags[a].km ?? 0) - (flags[b].km ?? 0) || a - b)
}

export function Tags(p: { flags: Flag[]; picked: number | null; onPick: (i: number | null) => void }) {
  return (
    <ul class={'tags' + (p.picked !== null ? ' has-pick' : '')} aria-label="Words that give the place away">
      {chipOrder(p.flags).map(i => { const f = p.flags[i]; return (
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
      ) })}
    </ul>
  )
}
