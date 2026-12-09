// Caption scan: find the words in a caption that are more precise than the public grid cell.
// Pure and deterministic: the same caption, point and gazetteer always give the same flags.
import { Cell, cellOf, cellSizeKm, km } from './geo'
import US_AREAS from './us-areas.json'

export interface Place {
  name: string
  lat: number
  lon: number
  /** bounding box [south, west, north, east] when the place is an area or a line */
  bbox?: [number, number, number, number]
  kind: string      // e.g. nature_reserve, wetland, stream, path, hamlet, wikipedia
  source: 'osm' | 'wikipedia'
}

export interface Admin { names: string[] }   // county, state, country... names that are coarser than the cell

export type Reason = 'coordinates' | 'grid-ref' | 'named-place' | 'named-feature' | 'near-place'

export interface Flag {
  start: number
  end: number
  text: string
  reason: Reason
  /** plain words for the photographer */
  why: string
  /** where the name came from, for named-place flags */
  source?: 'osm' | 'wikipedia'
  kind?: string
  /** the named place's own position (not the photo's) */
  at?: [number, number]
  km?: number
  severity: 'high' | 'medium'
}

// Feature words: a capitalised name next to one of these is a site, not a region.
const FEATURE_AFTER = [
  'Trail', 'Trailhead', 'Bog', 'Fen', 'Marsh', 'Swamp', 'Mire', 'Moss', 'Run', 'Creek', 'Brook', 'Stream', 'Branch', 'Fork', 'Spring', 'Springs',
  'Lake', 'Pond', 'Pool', 'Tarn', 'Loch', 'Lough', 'Reservoir', 'Cove', 'Canyon', 'Gulch', 'Gorge', 'Hollow', 'Glen', 'Dale', 'Valley', 'Ravine',
  'Natural Area', 'Natural Site', 'Public Reserved Land', 'Reserved Land', 'Public Land', 'Conservation Area', 'Conservation Land', 'Township', 'Twp', 'Game Lands', 'State Game Lands', 'Nature Reserve', 'Nature Preserve', 'Reserve', 'Preserve', 'Sanctuary', 'Refuge', 'Wildlife Area', 'Wildlife Management Area',
  'State Park', 'Park', 'Garden Bog', 'Heath', 'Barrens', 'Prairie', 'Meadow', 'Meadows', 'Savanna', 'Glade', 'Glades', 'Bald', 'Knob',
  'Mountain', 'Mtn', 'Mount', 'Peak', 'Hill', 'Ridge', 'Bluff', 'Bluffs', 'Cliff', 'Cliffs', 'Rock', 'Rocks', 'Crag', 'Tor', 'Butte', 'Mesa', 'Pass', 'Gap', 'Notch', 'Saddle',
  'Head', 'Headland', 'Point', 'Beach', 'Dunes', 'Island', 'Isle', 'Key', 'Bay', 'Inlet', 'Falls', 'Cascade', 'Wood', 'Woods', 'Forest Preserve', 'Copse', 'Common',
  'Road', 'Rd', 'Lane', 'Highway', 'Street', 'St', 'Avenue', 'Ave', 'Drive', 'Boulevard', 'Blvd', 'Pike', 'Parkway', 'Pkwy', 'Turnpike', 'Quarry', 'Mine', 'Farm', 'Ranch', 'Campground', 'Overlook', 'Lookout', 'Down', 'Downs', 'Moor', 'Wetland', 'Wetlands',
  // German, French, Dutch, Czech, Nordic (Commons captions are often not English)
  'Moor', 'Ried', 'See', 'Weiher', 'Bach', 'Tal', 'Berg', 'Wald', 'Heide', 'Wiese', 'Rain',
]
const FEATURE_BEFORE = [
  'Lake', 'Mount', 'Mt', 'Mt.', 'Isle of', 'Loch', 'Lough', 'Glen', 'Lac', 'Lac de', 'hameau de la', 'hameau de', 'hameau du', 'hameau des', 'lieu-dit', 'Col de', 'Col du', 'col de', 'col du', 'Étang de', 'étang de', 'Mont', 'Monte', 'Bois de', 'Forêt de', 'Marais de', 'Tourbière de',
  'arroyo', 'Arroyo', 'cañón', 'Cañón', 'río', 'Río', 'cerro', 'Cerro', 'laguna', 'Laguna', 'sierra de', 'Sierra de', 'quebrada', 'Quebrada',
  'Naturschutzgebiet', 'NSG', 'Réserve naturelle de', 'Réserve naturelle', 'Parc', 'Parco', 'Riserva', 'Reserva', 'Naturreservat', 'Luonnonsuojelualue',
  'přírodní rezervace', 'PR', 'PP', 'NPR', 'NPP', 'Natura 2000',
]
// Area words that are coarser than a 0.2 degree cell (about 20 x 15 km) almost everywhere.
const COARSE_WORDS = /\b(?:County|Co\.?|Cnty\.?|Parish|Borough|Province|Provincia|Region|Département|Departement|Department|Kreis|Landkreis|Bezirk|Okres|Kraj|State(?! (?:Park|Natural|Nature|Preserve|Game|Wildlife|Recreation|Beach|Reserve|University|College|Hospital))|Commonwealth|Prefecture|Wilderness|National Forest|State Forest|National Grassland|Bioregion|Ecoregion|Mountains|Range|Plateau|Peninsula|Coast|Highlands|Lowlands|Piedmont|Appalachians|Alps|Pyrenees|Carpathians|National Park|Nat'?l\.? Park|Nat\. Park|National Lakeshore|National Seashore|National Recreation Area|Nat'?l\.? For(?:est|\.)?|Nat\. For(?:est|\.)?)(?![\p{L}\p{N}])/u

// Right after a name, these make it a county, a big forest or a range: "Washington Co.", "White Mountain National Forest".
const COARSE_NEXT = /^[ \t]+(?:County|Co\.?|Cnty\.?|Parish|Shire|National Forest|Nat'?l\.? For(?:est|\.)?|Nat\. For(?:est|\.)?|State Forest|Wilderness|National Park|Nat'?l\.? Park|Nat\. Park|National Lakeshore|National Seashore|Mountains|Range)(?![\p{L}\p{N}])(?![ \t]+(?:Area|Park|Preserve|Trail|Trailhead|Road|Rd|Campground|Sanctuary|Lake|Pond|Creek|Station|Fairgrounds|Airport))/u
// "suburban Springfield", "near Springfield": words that narrow a city down to part of it
const NARROW_BEFORE = /(?:\b(?:near|nr\.?|outside(?:\s+of)?|suburban|downtown|uptown|outskirts\s+of|edge\s+of|(?:just\s+|right\s+)?(?:north|south|east|west|N|S|E|W|NE|NW|SE|SW)\s+of))\s+$/i
const SETTLEMENT = /^(?:city|town|village|hamlet|suburb|neighbourhood|quarter|locality|isolated_dwelling|administrative|census|place)$/
// Botanical family names ("Orchidaceae") head many notes; they are never part of a place name.
const FAMILY = /^(?:\p{Lu}\p{Ll}+aceae|Compositae|Gramineae|Leguminosae|Cruciferae|Umbelliferae|Labiatae|Palmae|Guttiferae)$/u
// A dotted word that is not an abbreviation ends a sentence: "SNOWS CUT. NEW HANOVER" is two names, not one.
const ABBR_WORD = /^(?:St|Mt|Mtn|Ft|Pt|Co|Cnty|Twp|Rd|Hwy|Rte|Nat|Natl|Nat'l|For|Pen|Is|Isl|Cr|Ck|Lk|Res|Spr|Hts|Jct|Jr|Sr|Dr|Mr|Mrs|Ms|Prof|Ave|Blvd|Pk|Pkwy|NE|NW|SE|SW|\p{L})$/iu
const MONTH_NEXT = /^,?[ \t]+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?(?![\p{L}])/u

/** A run of capitalised words cut at line breaks and sentence ends: offsets of each piece within the phrase. */
function pieces(phrase: string): Array<[number, number]> {
  const toks = [...phrase.matchAll(/\S+/g)]
  const out: Array<[number, number]> = []
  if (!toks.length) return out
  let s = toks[0].index!
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i][0], end = toks[i].index! + t.length, next = toks[i + 1]
    if (!next) { out.push([s, end]); break }
    const punct = t.match(/[.!?]+$/)?.[0] ?? ''
    const stop = phrase.slice(end, next.index!).includes('\n') || /[!?]/.test(punct) || (punct === '.' && !ABBR_WORD.test(t.slice(0, -1)))
    if (stop) { out.push([s, end - (punct && !(punct === '.' && ABBR_WORD.test(t.slice(0, -1))) ? punct.length : 0)]); s = next.index! }
  }
  return out
}

// "photo by Jane D. Woods", "ID by JM", "Found by Ann Fielder", "© Jane Hill": a person's name, not a place.
const NAME_TOK = String.raw`(?:@?\p{Lu}[\p{L}'’-]*\.?|\p{Lu}\.)`
const CREDIT_STRONG = String.raw`[Pp]hoto(?:graph)?(?:s|ed)?|[Pp]ics?|[Pp]ictures?|[Ii]mages?|[Ss]lides?|[Ii]dentified|[Ii]dentification|I[Dd]'?d?|[Dd]et(?:ermined|\.)?|[Cc]ollected|[Cc]oll\.|[Cc]onfirmed|[Vv]erified|[Ss]hot|[Tt]aken|[Ss]canned|[Ss]ubmitted|[Pp]osted|[Ss]hared|[Uu]ploaded`
const CREDIT_WEAK = String.raw`[Ff]ound|[Ss]potted|[Ss]een|[Oo]bserved|[Rr]eported|[Dd]iscovered|[Ss]hown|[Pp]ointed\s+out|[Ll]ed|[Gg]uided`
const CREDIT = new RegExp(String.raw`(?:\b(?:(${CREDIT_STRONG})|(${CREDIT_WEAK}))\s+by|\b(?:[Pp]hoto\s+credit|[Cc]redit|[Cc]ourtesy|[Pp]hoto)\s*[:©]|©|\([Cc]\))[ \t]*(${NAME_TOK}(?:[ \t]+(?:${NAME_TOK}|de|van|von|der|la|du|di)){0,3})`, 'gu')
// surnames that are also feature words: "Jane Woods" after "found by" is still a person
const SURNAME_FEATURE = /^(?:Woods|Wood|Hill|Hills|Brooks|Brook|Banks|Rivers|Fields|Field|Marsh|Head|Rock|Moss|Glen|Dale|Lake|Pool|Ford|Forest|Park|Parks|Rhodes|Wells|Grove)$/
function creditSpans(text: string): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (const m of text.matchAll(CREDIT)) {
    const name = m[3]
    const s = m.index! + m[0].length - name.length
    const p = pieces(name)[0]
    const words = name.slice(p[0], p[1]).split(/\s+/)
    if (m[2]) {
      // "found by Lake Hope", "seen by Hop Brook" are places: only a person-shaped name counts after the weaker verbs
      const lastW = words[words.length - 1].replace(/[.]$/, '')
      if (FEATURE_BEFORE.includes(words[0]) || (words.length > 1 && FEATURE_AFTER.includes(lastW) && !SURNAME_FEATURE.test(lastW))) continue
    }
    out.push([s + p[0], s + p[1]])
  }
  return out
}

const GENERIC = new Set(['the', 'park', 'lake', 'creek', 'bog', 'trail', 'mount', 'spring', 'springs', 'mill', 'wood', 'woods', 'point', 'beach', 'island', 'meadow', 'garden',
  'botanical garden', 'state park', 'nature reserve', 'reserve', 'preserve', 'forest', 'river', 'valley', 'hill', 'road', 'church', 'school', 'farm', 'station', 'center', 'centre',
  'north', 'south', 'east', 'west', 'upper', 'lower', 'little', 'big', 'great', 'new', 'old', 'saint', 'st', 'san', 'santa', 'fort', 'camp', 'lodge', 'cemetery'])

const STOP_CAPS = new Set(['The', 'A', 'An', 'This', 'That', 'These', 'Those', 'In', 'On', 'At', 'Near', 'By', 'From', 'Of', 'And', 'Or', 'With', 'My', 'Our', 'Its', 'It',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Sept', 'Oct', 'Nov', 'Dec', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'Spring', 'Summer', 'Autumn', 'Fall', 'Winter', 'Flower', 'Flowers', 'Plant', 'Plants', 'Orchid', 'Orchids', 'Photo', 'Photograph', 'Image', 'Picture', 'Taken', 'Seen', 'Found',
  'Bloom', 'Blooming', 'Flowering', 'Habitat', 'Wild', 'Native', 'Rare', 'Endangered', 'Threatened', 'Iphone', 'IPhone', 'Canon', 'Nikon', 'Sony', 'Day', 'Morning', 'Evening', 'Dawn', 'Dusk'])

const WORD = "[A-ZÀ-ÖØ-Þ][\\p{L}'’.\\-]*"

// state codes that are also English words (IN, OR, ME, OK, HI, ID) are left out: "IN 3 spots"
const US_STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|IL|IA|KS|KY|LA|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY'
const ROAD_NO = new RegExp(`\\b(?:(?:US|U\\.S\\.|${US_STATES}|SR|CR|FM|RM|RR|FR|FS|I)[- ]?\\d{1,4}[A-Z]?|[MK]-\\d{1,3}[A-Z]?|(?:State|County|Forest|Farm to Market|Ranch to Market) (?:Route|Road|Highway|Hwy|Rd|Rte) ?\\d{1,4}[A-Z]?|(?:Route|Rte|Rt|Highway|Hwy|Road|Rd)\\.? ?#?\\d{1,4}[A-Z]?|\\d{1,3}(?:st|nd|rd|th) (?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Boulevard|Blvd|Lane|Ln|Place|Pl|Court|Ct|Terrace|Way)(?: (?:West|East|North|South|NW|NE|SW|SE))?)\\b(?![.,]\\d|\\s?(?:mm|cm|m|km|ft|mi|%))`, 'g')

// Ordinary words that are also the whole name of some mapped path or hamlet ("Purple", "Past", "Rose").
// A one-word gazetteer name is only flagged when it is capitalised in the caption and is not one of these.
const COMMON = new Set(`purple yellow white red blue green pink orange violet golden gold silver black brown grey gray scarlet crimson lavender
past near over under above below beyond along across around after before between behind inside outside through toward towards within without about again also back down here there just still only very really well even ever never once twice soon later
full open wild native rare common early late tall short long wide deep high low small large tiny giant young mature fresh sunny cloudy rainy misty foggy wet dry warm cold cool hot bright dark pretty beautiful lovely nice good best first last next single double many several some few other same
bloom blooms blooming flower flowers flowering plant plants leaf leaves stem root seed seeds fruit berry berries moss fern ferns grass tree trees shrub bud buds petal petals pitcher pitchers orchid orchids lily lilies rose roses iris daisy aster sundew sundews trillium cactus cacti mushroom bee bird birds
sun rain snow wind frost dew morning evening night afternoon today yesterday spring summer autumn fall winter week month year trip walk hike visit way side edge shore bank view area spot place site home yard field water hill rock stone sand bridge gate fence sign house barn
along beside upon onto into from with this that these those what where when which while there their they them then than your mine ours hers his`.split(/\s+/))

const LM_NOUN = 'hatchery|mill|sawmill|quarry|bridge|church|chapel|schoolhouse|school|farmhouse|homestead|cemetery|graveyard|dam|mine|ranger station|fire tower|lookout tower|tower|gate|turnoff|turn-off|pull-?off|parking lot|store|barn|cabin|ford|boat landing|landing|boat ramp|campground|airstrip|railroad grade|railroad bed|rail bed|railbed|trestle|lighthouse|fort|lodge|logging road|mill pond|millpond|hut|lifeguard hut|boathouse|boat house|pier|jetty|wharf|lime kiln|kiln|pump house|pumphouse|well|low-water crossing|low water crossing|crossing|chalk pit|gravel pit|sand pit|clay pit|pit|wildflower nursery|nursery|lookout spur|spur|homeplace|home place|homesite|home site|farm|house|orchard|homestead site|ruins'
const LANDMARK = new RegExp(String.raw`\b(?:[Tt]he\s+old|[Ll]['’]ancien(?:ne)?|[Ll]e\s+vieux|[Ll]a\s+vieille|(?:der|die|dem|den)\s+alten?|[Dd]u\s+vieux|[Aa]u\s+vieux|[Dd]e\s+la\s+vieille|[Àà]\s+la\s+vieille|[Ee]l\s+(?:viejo|antiguo)|[Ll]a\s+(?:vieja|antigua))\s+(?:[\p{L}'’-]+\s+){0,3}?(?:${LM_NOUN}|moulin|pont|carrière|église|chapelle|ferme|gare|scierie|lavoir|Mühle|Brücke|Kirche|Kapelle|Steinbruch|Hütte|Sägewerk|Alp|Alm|four|puits|bergerie|cabane|puente|molino|iglesia|ermita|cantera|mina|faro|granja|estación|presa|aserradero)(?:\s+(?:${LM_NOUN}|de\s+madera|de\s+piedra|à\s+chaux))?(?:[ \t]+\p{Lu}[\p{L}'’-]+){0,2}(?![\p{L}])`, 'gu')

// US Census: cities of 60 km2 or more by state, and the cells more than one state covers (ops/seed/us-areas.py)
const US_BIG = new Map<string, Map<string, number>>(Object.entries((US_AREAS as any).bigCities as Record<string, Record<string, number>>)
  .map(([st, m]) => [st, new Map(Object.entries(m).map(([n, a]) => [norm(n), a]))]))
const US_MIXED = new Set<string>((US_AREAS as any).mixedCells as string[])
/** The area of a US city by name (km2): from the state's list, or the largest of that name in any state when the cell spans states. 0 if not a large city. */
function usCityKm2(name: string, admin: Admin, cellId: string): number | null {
  if (!admin.names.includes('United States')) return null
  const k = norm(name)
  if (US_MIXED.has(cellId)) return Math.max(0, ...[...US_BIG.values()].map(m => m.get(k) ?? 0))
  const st = admin.names.find(n => US_BIG.has(n))
  return st ? US_BIG.get(st)!.get(k) ?? 0 : null
}
/** True when more than one US state covers the cell, so the state read at its centre may be the wrong one. */
export const cellSpansStates = (cellId: string) => US_MIXED.has(cellId)

const OLD_ANY = /(?<![\p{L}])(?:[Tt]he\s+old|[Ll]['’]ancien(?:ne)?|[Ll]e\s+vieux|[Ll]a\s+vieille|[Dd]u\s+vieux|[Aa]u\s+vieux|[Dd]e\s+la\s+vieille|(?:der|die|dem|den)\s+alten?|(?:[Ee]l|[Aa]l|[Dd]el)\s+(?:viejo|antiguo)|[Ll]a\s+(?:vieja|antigua))(?![\p{L}])/gu
const OLD_STOP = /^(?:and|or|but|with|where|which|that|who|on|in|at|near|by|from|to|toward|towards|past|off|along|above|below|under|behind|beside|beyond|for|across|is|was|are|were|has|had|have|we|i|it|they|you|then|just|about|still|now|there|here|et|ou|sur|dans|près|vers|avec|y|en|junto|cerca|und|oder|am|im|bei|beim|zum|zur|mit|nach|hinter|über|unter|a|an|the|le|la|les|el|los|las|der|die|das|this|these|those)$/i
const OLD_NOT_PLACE = /^(?:growth|days?|times?|leaves|leaf|stems?|flowers?|blooms?|plants?|seeds?|seedheads?|fronds?|stalks?|rosettes?|pods?|capsules?|man|woman|men|women|guy|lady|folks|timers?|friends?|ways?|pictures?|photos?|photograph|images?|ones?|one|years?|world|country|field|guides?|books?|literature|records?|names?|nomenclature|taxonomy|populations?|colony|clumps?|specimens?|observations?|posts?|notes?|account|camera|lens|phone|trees?|logs?|wood|bark|cones?|fruits?|berries|nests?|shells?|bones?|dog|cat|horse)$/i

function norm(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()
}

function escapeRe(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

/** Distance from a point to a place: 0 inside its box, else to the nearest edge of the box (or to its point). */
export function distanceKm(lat: number, lon: number, p: Place): number {
  if (!p.bbox) return km(lat, lon, p.lat, p.lon)
  const [s, w, n, e] = p.bbox
  const clat = Math.min(Math.max(lat, s), n), clon = Math.min(Math.max(lon, w), e)
  return km(lat, lon, clat, clon)
}

/** A place is coarse (safe to name) when its box is at least as large as the public cell in both directions. */
export function isCoarsePlace(p: Place, cell: Cell): boolean {
  if (!p.bbox) return false
  const [s, w, n, e] = p.bbox
  const size = cellSizeKm(cell)
  const ns = km(s, (w + e) / 2, n, (w + e) / 2), ew = km((s + n) / 2, w, (s + n) / 2, e)
  return ns * ew >= size.ns * size.ew * 0.8 && Math.min(ns, ew) >= Math.min(size.ns, size.ew) * 0.6
}

function overlaps(flags: Flag[], s: number, e: number): boolean { return flags.some(f => s < f.end && e > f.start) }

const SITE_END = new RegExp('(?:' + FEATURE_AFTER.filter(w => !/^(Wood|Woods|Common|Down|Downs|Head|Key|Branch|Fork|Rain)$/.test(w)).map(escapeRe).join('|') + ")(?:'s)?$")
function isCoarseName(name: string, admin: Admin): boolean {
  const n = norm(name)
  if (SITE_END.test(name.trim()) && !/\b(?:Wilderness|National Forest|State Forest|National Park|Nat'?l\.? Park|Nat\. Park)$/.test(name.trim())) return false
  if (COARSE_WORDS.test(name)) return true
  return admin.names.some(a => { const x = norm(a); return x.length > 2 && (n === x || n === x.replace(/ county$/, '') || x.startsWith(n + ' ')) })
}

export interface ScanInput { text: string; lat: number; lon: number; places: Place[]; admin: Admin; species?: string[] }

export function scanCaption(inp: ScanInput): Flag[] {
  const { text, lat, lon, places, admin } = inp
  const cell = cellOf(lat, lon)
  const flags: Flag[] = []
  const speciesWords = new Set((inp.species ?? []).flatMap(s => norm(s).split(' ')).filter(w => w.length > 2))
  const credits = creditSpans(text)

  // 1. Coordinates written out in the text.
  const coordRes: Array<[RegExp, Reason, string]> = [
    [/-?\d{1,3}\.\d{2,}\s*°?\s*[NS]?\s*[,;/ ]\s*-?\d{1,3}\.\d{2,}\s*°?\s*[EW]?/g, 'coordinates', 'GPS coordinates written in the caption'],
    [/\d{1,3}\s*°\s*\d{1,2}\s*['′]\s*(\d{1,2}(\.\d+)?\s*["″]\s*)?[NSEW]?/g, 'coordinates', 'coordinates in degrees and minutes'],
    [/\b(?:lat(?:itude)?|lon(?:g(?:itude)?)?)\.?\s*[:=]?\s*-?\d{1,3}\.\d{2,}/gi, 'coordinates', 'a latitude or longitude written in the caption'],
    [/\b[NS]\s*\d{1,2}\.\d{2,}\s*°?[\s,;/]*[EW]\s*\d{1,3}\.\d{2,}/g, 'coordinates', 'GPS coordinates written in the caption'],
    [/\b\d{1,3}\s*°?\s+\d{1,2}\.\d+\s*['′]?\s*[NS]\b[\s,;/]*\d{1,3}\s*°?\s+\d{1,2}\.\d+\s*['′]?\s*[EW]\b/g, 'coordinates', 'coordinates in degrees and decimal minutes'],
    [/\b[HJNOST][A-HJ-Z]\s?\d{3,5}\s?\d{3,5}\b/g, 'grid-ref', 'an Ordnance Survey grid reference'],
    [/\b\d{1,2}[C-HJ-NP-X]\s?[A-HJ-NP-Z]{2}\s?\d{4,5}\s?\d{4,5}\b/g, 'grid-ref', 'an MGRS/UTM grid reference'],
  ]
  coordRes.push([/\b[NS]\s*\d{1,2}\s*°?\s+\d{1,2}\s*['′]\s*\d{1,2}(?:\.\d+)?\s*["″]?\s*,?\s*[EW]\s*\d{1,3}\s*°?\s+\d{1,2}\s*['′]\s*\d{1,2}(?:\.\d+)?\s*["″]?/g, 'coordinates', 'coordinates in degrees, minutes and seconds'])
  for (const [re, reason, why] of coordRes) for (const m of text.matchAll(re)) {
    if (m[0].replace(/\D/g, '').length < 5) continue
    const s = m.index!, e = s + m[0].trimEnd().length
    if (!overlaps(flags, s, e)) flags.push({ start: s, end: e, text: text.slice(s, e), reason, why, severity: 'high' })
  }

  // 1b. Numbered roads: "off NC 211", "Hwy 12", "Route 9", "I-95", "County Road 5". A road number plus a distance finds the spot.
  for (const m of text.matchAll(ROAD_NO)) {
    const s = m.index!, e = s + m[0].length
    // "Gila Co. AZ 11 January 1990", "Lake Co., MI 2019": a state code before a date or a year, not a road
    const sc = m[0].match(/^([A-Z]{2})[- ]?(\d{1,4})$/)
    if (sc && US_STATES.split('|').includes(sc[1]) && (/^(?:1[89]|20)\d\d$/.test(sc[2]) || (+sc[2] <= 31 && MONTH_NEXT.test(text.slice(e))))) continue
    if (!overlaps(flags, s, e)) flags.push({ start: s, end: e, text: m[0], reason: 'named-feature', kind: 'road', why: 'a numbered road', severity: 'medium' })
  }

  // 1c. "the old fish hatchery turnoff", "the old Snows Cut bridge", "l'ancien moulin": a landmark anyone local can walk to,
  // named or not. Only with "the old" (a specific, known spot), not "an old barn".
  for (const m of text.matchAll(LANDMARK)) {
    const s = m.index!, e = s + m[0].length
    if (!overlaps(flags, s, e)) flags.push({ start: s, end: e, text: m[0], reason: 'named-feature', kind: 'landmark', why: 'a landmark someone local can walk to', severity: 'medium' })
  }

  // 1d. A shop or business by name: "across from the Lowe's", "behind the Hendersons' barn" is covered by the landmark rule
  for (const m of text.matchAll(/(?:^|[\s(])(?:across from|opposite|behind|next to|beside|near|by|past|at|in front of|across the road from|across the street from)\s+(the\s+\p{Lu}[\p{L}&'’.-]*(?:\s+\p{Lu}[\p{L}&'’.-]*){0,2}['’]s)(?![\p{L}])/gu)) {
    const s = m.index! + m[0].length - m[1].length, e = s + m[1].length
    if (!overlaps(flags, s, e)) flags.push({ start: s, end: e, text: m[1], reason: 'named-feature', kind: 'landmark', why: 'a shop or business anyone can look up', severity: 'medium' })
  }

  // 1d2. Any "the old …" spot, named by what was there ("the old Cloudland Hotel site", "the old airport hill", "la vieille maison
  // forestière"): up to four words, stopping at a preposition, a verb-like word or punctuation. Old plants and old times are not places.
  for (const m of text.matchAll(OLD_ANY)) {
    const s = m.index!
    let e = s + m[0].length, n = 0
    const rest = text.slice(e)
    for (const w of rest.matchAll(/\s+([\p{L}'’-]+)/gyu)) {
      const word = w[1]
      if (OLD_STOP.test(word) && !(n > 0 && /^(?:de|d['’]|à|del|des|du)$/i.test(word))) break
      if (n === 0 && OLD_NOT_PLACE.test(word)) { n = -1; break }
      e += w[0].length; n++
      if (n >= 4) break
    }
    // a trailing connector ("tanque de") goes back out
    let phrase = text.slice(s, e)
    while (/\s(?:de|d['’]|à|del|des|du)$/i.test(phrase)) phrase = phrase.replace(/\s\S+$/, '')
    e = s + phrase.length
    if (n > 0 && !overlaps(flags, s, e)) flags.push({ start: s, end: e, text: phrase, reason: 'named-feature', kind: 'landmark', why: 'a landmark someone local can walk to', severity: 'medium' })
  }

  // 1f. Directions: "then left at the boat ramp", "turn right after the gate"
  for (const m of text.matchAll(/\b(?:left|right)\s+(?:at|after|past|before|by)\s+(the\s+[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,3}?)(?=\s*(?:[,.;:!?)]|$|\s+(?:and|then|to|onto|into)\b))/gu)) {
    const s = m.index! + m[0].length - m[1].length, e = s + m[1].length
    if (!overlaps(flags, s, e)) flags.push({ start: s, end: e, text: m[1], reason: 'named-feature', kind: 'landmark', why: 'a turn in the directions to the spot', severity: 'medium' })
  }
  for (const m of text.matchAll(/(?:^|[\s(,])(?:by|near|at|past)\s+(the\s+(?:gift shop|visitor cent(?:er|re)|visitors cent(?:er|re)|ranger station|fire station|post office|library|town hall|city hall|boat ramp|boat launch|picnic shelter|water tower|general store|gas station))(?![\p{L}])/gu)) {
    const s = m.index! + m[0].length - m[1].length, e = s + m[1].length
    if (!overlaps(flags, s, e)) flags.push({ start: s, end: e, text: m[1], reason: 'named-feature', kind: 'landmark', why: 'a building a local can walk to', severity: 'medium' })
  }

  // 1e. One building the square holds only one of: "right behind the library", "across from the fire station"
  for (const m of text.matchAll(/(?:^|[\s(,])(?:behind|next to|across from|beside|opposite|in front of|across the (?:road|street) from)\s+(the\s+(?:old\s+)?(?:library|post office|town hall|city hall|fire station|firehouse|schoolhouse|school|church|chapel|cemetery|graveyard|gas station|general store|visitor cent(?:er|re)|visitors cent(?:er|re)|ranger station|museum|courthouse|depot|train station|motel|hotel|diner|restaurant|brewery|water tower|radio tower|cell tower|substation|spillway|ball ?field|golf course|airstrip|landfill))(?![\p{L}])/gu)) {
    const s = m.index! + m[0].length - m[1].length, e = s + m[1].length
    if (!overlaps(flags, s, e)) flags.push({ start: s, end: e, text: m[1], reason: 'named-feature', kind: 'landmark', why: 'a building a local can walk to', severity: 'medium' })
  }

  // 2. Names from the gazetteer (OpenStreetMap and Wikipedia places in and around the cell) that are smaller than the cell.
  const ntext = norm(text)
  const seen = new Set<string>()
  const cands = places
    .map(p => ({ p, name: p.name.replace(/\s*\(.*?\)\s*/g, ' ').split(',')[0].trim(), d: distanceKm(lat, lon, p) }))
    .filter(c => c.name.length >= 4 && !GENERIC.has(norm(c.name)) && !speciesWords.has(norm(c.name)))
    // longest name first; of places sharing a name, the nearest one explains the flag
    .sort((a, b) => b.name.length - a.name.length || a.d - b.d)
  // a name is coarse when any place carrying it is at least cell-sized (Wikipedia gives a point, OpenStreetMap the outline)
  const coarseNames = new Set(cands.filter(c => isCoarsePlace(c.p, cell)).map(c => norm(c.name)))
  // A city (OpenStreetMap place=city) is usually about as large as the square: "Espoo" says no more than the map does.
  // When the city's own outline is known and is clearly smaller (a small city whose outline is mapped), it stays a town; "near" or
  // "suburban" before a city still narrows it.
  const half = (() => { const z = cellSizeKm(cell); return z.ns * z.ew * 0.5 })()
  const areaKm2 = (p: Place) => { const [s, w, n, e] = p.bbox!; return km(s, (w + e) / 2, n, (w + e) / 2) * km((s + n) / 2, w, (s + n) / 2, e) }
  // A city node has no outline; in the US the Census area decides: a city covering a quarter of the square or more is coarse
  // (Raleigh, Wilmington), a smaller one is a town (Framingham)
  const cityNames = new Set(cands.filter(c => c.p.kind === 'city').map(c => norm(c.name))
    .filter(k => !cands.some(c => norm(c.name) === k && c.p.bbox && SETTLEMENT.test(c.p.kind) && areaKm2(c.p) < half))
    .filter(k => { const a = usCityKm2(k, admin, cell.id); return a == null || a >= half / 2 }))
  for (const k of cityNames) coarseNames.add(k)
  const coarseMulti = [...coarseNames].filter(n => n.includes(' '))
  const isCoarseKnown = (phrase: string) => { const k = norm(phrase); return coarseNames.has(k) || coarseMulti.some(n => k.endsWith(' ' + n)) }
  for (const { p, name, d } of cands) {
    const key = norm(name)
    if (seen.has(key)) continue
    if (d > 25) continue
    const cityOnly = cityNames.has(key) && !cands.some(c => norm(c.name) === key && isCoarsePlace(c.p, cell))
    if ((coarseNames.has(key) && !cityOnly) || isCoarseName(name, admin)) continue
    const oneWord = !key.includes(' ')
    if (oneWord && COMMON.has(key)) continue
    const re = new RegExp('(^|[^\\p{L}\\p{N}])(' + escapeRe(key) + ')(?=$|[^\\p{L}\\p{N}])', 'gu')
    for (const m of ntext.matchAll(re)) {
      // map back to the original text: norm() keeps character count except for decomposed accents and collapsed spaces
      const pos = locate(text, name, m.index! + m[1].length)
      if (!pos) continue
      let [s, e] = pos
      // norm() collapses white space, so the span can start or end on a line break: the flag covers only the name
      while (s < e && /\s/.test(text[s])) s++
      while (e > s && /\s/.test(text[e - 1])) e--
      // a one-word name written in lower case is an ordinary word here ("past the gate"), not the place
      if (oneWord && !/^\p{Lu}/u.test(text.slice(s, e))) continue
      if (cityOnly && !NARROW_BEFORE.test(text.slice(0, s))) continue
      // a name that goes on in capitals is part of a longer name ("Sudbury River", "Framingham State University"):
      // take the whole name, and skip it when the whole name is a coarse one
      let end = e
      const tail = text.slice(e).match(CAPS_TAIL)
      if (tail) {
        const whole = text.slice(s, e + tail[0].length)
        if (isCoarseKnown(whole) || /\b(?:County|Parish|Borough|Shire)$/.test(whole.trim())) continue
        end = e + tail[0].length
      }
      // "Washington Co.", "White Mountain National Forest": the name of a county or a big forest
      if (COARSE_NEXT.test(text.slice(end))) continue
      seen.add(key)
      const site = /reserve|preserve|wetland|bog|fen|marsh|swamp|path|footway|track|trail|stream|spring|peak|cliff|water|wood|heath|grassland|protected|park|meadow|valley|natural/i.test(p.kind)
      flags.push({ start: s, end, text: text.slice(s, end), reason: 'named-place', source: p.source, kind: p.kind, at: [p.lat, p.lon], km: Math.round(d * 10) / 10, severity: site || d < 5 ? 'high' : 'medium',
        // a town's point is only its centre, so the distance to it says little: name the kind instead
        why: SETTLEMENT.test(p.kind) ? (p.kind === 'city' ? 'names a city smaller than the square the public map shows' : 'names a town, village or neighbourhood in the square') : d < 0.05 ? 'names the place the photo was taken' : `names a place ${fmtKm(d)} from where you stood` })
    }
  }

  // 3. Named landscape features the gazetteer may not know: "Doe Run", "Tannersville Cranberry Bog", "Lake Hope", "NSG Hoher Meißner".
  const after = FEATURE_AFTER.slice().sort((a, b) => b.length - a.length).map(escapeRe).join('|')
  const before = FEATURE_BEFORE.slice().sort((a, b) => b.length - a.length).map(escapeRe).join('|')
  const reAfter = new RegExp(`((?:${WORD}\\s+){1,4})(?:${after})\\b`, 'gu')
  // a name before a lower-case site word: "the Big Ivy picnic area", "the Panther Creek trail"
  const reLower = new RegExp(`((?:${WORD}\\s+){1,3})(?:picnic area|picnic ground|picnic shelter|day[- ]use area|parking area|parking lot|trailhead|trail head|campground|campsite|boat ramp|boat launch|overlook|fire road|access road|logging road|trail|lookout|spur|pull-?off|preserve|reserve|sanctuary|refuge|natural area|wildlife area|game lands?)(?![\\p{L}])`, 'gu')
  const reBefore = new RegExp(`\\b(?:${before})\\s+(?:${WORD})(?:\\s+(?:${WORD}|de|du|des|la|le|am|an|im|der|di|del|von|van|of|on))*`, 'gu')
  for (const re of [reAfter, reBefore, reLower]) for (const m of text.matchAll(re)) {
    let s = m.index!, e = s + m[0].length
    // a name never runs over a line break or a sentence end: the feature word ends the name after one, starts it before one
    const ps = pieces(text.slice(s, e))
    if (ps.length > 1) { const p = re !== reBefore ? ps[ps.length - 1] : ps[0]; e = s + p[1]; s += p[0] }
    let phrase = text.slice(s, e)
    // drop leading stop words ("The", "In", months)
    const words = phrase.split(/\s+/)
    while (words.length > 1 && (STOP_CAPS.has(words[0].replace(/[.,]/g, '')) || FAMILY.test(words[0])) && !/^(Spring|Fall|Summer|Winter|Rock|Wild)$/.test(words[0])) { s += words[0].length; phrase = phrase.slice(words[0].length); s += phrase.length - phrase.trimStart().length; phrase = phrase.trimStart(); words.shift() }
    e = s + phrase.length
    if (words.length < 2) continue
    if (words.every(w => STOP_CAPS.has(w) || speciesWords.has(norm(w)))) continue
    // a preserve inside a range ("the Bull Run Mountains preserve") is a site, whatever the range is
    const reserveTail = re === reLower && /(?:preserve|reserve|sanctuary|refuge|natural area|wildlife area|game lands?)$/.test(phrase)
    if (!reserveTail && (isCoarseName(phrase, admin) || isCoarseKnown(phrase) || COARSE_NEXT.test(text.slice(e)))) continue
    flags.push({ start: s, end: e, text: phrase, reason: 'named-feature', severity: 'high', why: 'names a specific site (a trail, bog, stream, reserve, peak...)' })
  }

  // 4. "near X" / "at X" / "bei X" with a capitalised name we do not already know: probably a small place.
  const reNear = new RegExp(`\\b(?:near|nr\\.?|at|outside|behind|above|below|by|bei|nahe|près de|vers|presso|vicino a|cerca de|u|v|ve|w|nära|lähellä)\\s+((?:${WORD})(?:\\s+${WORD}){0,3})`, 'gu')
  for (const m of text.matchAll(reNear)) {
    const p0 = pieces(m[1])[0]
    const name = m[1].slice(0, p0[1])
    const s = m.index! + m[0].length - m[1].length, e = s + name.length
    const first = name.split(/\s+/)[0]
    if (STOP_CAPS.has(first) || speciesWords.has(norm(first))) continue
    if (isCoarseName(name, admin) || isCoarseKnown(name) || COARSE_NEXT.test(text.slice(e))) continue
    if (overlaps(flags, s, e)) continue
    flags.push({ start: s, end: e, text: name, reason: 'near-place', severity: 'medium', why: 'looks like a small place name; a town or hamlet narrows the search to a few km' })
  }

  // a person's name in a credit ("photo by Jane Woods") is not a place, whatever it ends in
  // "Ben Lomond spineflower": a place name inside the species' own common name is not a place
  const spSpans: Array<[number, number]> = (inp.species ?? []).filter(s => /\s/.test(s.trim())).flatMap(s =>
    [...text.matchAll(new RegExp(escapeRe(s.trim()).replace(/\s+/g, '\\s+'), 'gi'))].map(m => [m.index!, m.index! + m[0].length] as [number, number]))
  return mergeFlags(text, flags.filter(f => !credits.some(([a, b]) => f.start >= a && f.start < b) && !spSpans.some(([a, b]) => f.start >= a && f.end <= b)))
}

// A name that goes on into a longer one: up to two more capitalised words, then a feature or institution noun
// ("Sudbury River", "Framingham State University"). A species name or a credit after the place is left alone.
const TAIL_NOUNS = ['River', 'University', 'College', 'Library', 'Museum', 'Station', 'Center', 'Centre', 'Airport', 'Hospital', 'Campus', ...FEATURE_AFTER.filter(w => !/^(Wood|Woods|Common|Down|Downs|Head|Key|Branch|Fork|Rain|Run|Spring|Moss|Rock|Bald|Down)$/.test(w))]
const CAPS_TAIL = new RegExp(`^(?:[ \\t]+${WORD}){0,2}?[ \\t]+(?:${TAIL_NOUNS.sort((a, b) => b.length - a.length).map(escapeRe).join('|')})\\b`, 'u')

const RANK: Record<Reason, number> = { 'coordinates': 0, 'grid-ref': 1, 'named-place': 2, 'named-feature': 3, 'near-place': 4 }
// "on the east shore of", "the north end of": a relative position glued to a flagged name leaks with it.
const REL_BEFORE = /(?:\b(?:the\s+)?(?:north|south|east|west|northern|southern|eastern|western|north-?east(?:ern)?|north-?west(?:ern)?|south-?east(?:ern)?|south-?west(?:ern)?|upper|lower|far|near)\s+(?:shore|side|end|edge|bank|slope|flank|rim|corner|part|arm|tip|margin|outlet|inlet)\s+of\s+(?:the\s+)?)$/i

/** Overlapping flags become one flag over their union; it keeps the most specific reason (a gazetteer match over a word pattern). */
export function mergeFlags(text: string, flags: Flag[]): Flag[] {
  const sorted = flags.slice().sort((a, b) => a.start - b.start || b.end - a.end)
  const out: Flag[] = []
  for (const f of sorted) {
    const prev = out[out.length - 1]
    if (prev && f.start < prev.end) {
      const best = RANK[f.reason] < RANK[prev.reason] ? f : prev
      const end = Math.max(prev.end, f.end)
      out[out.length - 1] = { ...best, start: prev.start, end, text: text.slice(prev.start, end), severity: prev.severity === 'high' || f.severity === 'high' ? 'high' : 'medium' }
    } else out.push({ ...f })
  }
  for (const f of out) {
    const m = text.slice(0, f.start).match(REL_BEFORE)
    if (m) { f.start -= m[0].length; f.text = text.slice(f.start, f.end) }
    // a possessive tail ("Spring Lake's") belongs to the name
    const tail = text.slice(f.end).match(/^['’]s\b/)
    if (tail) { f.end += tail[0].length; f.text = text.slice(f.start, f.end) }
  }
  return out
}

function fmtKm(d: number): string { return d < 1 ? `${Math.round(d * 1000 / 50) * 50} m` : `${d.toFixed(1)} km` }

/** Find name in text at or near a normalized index; returns original-text span. */
function locate(text: string, name: string, approx: number): [number, number] | null {
  const n = norm(name)
  for (const delta of [0, -1, 1, -2, 2, -3, 3, -5, 5, -8, 8]) {
    const s = approx + delta
    if (s < 0) continue
    for (let len = name.length - 2; len <= name.length + 4; len++) {
      const seg = text.slice(s, s + len)
      if (norm(seg) === n) return [s, s + len]
    }
  }
  const i = norm(text).indexOf(n)
  return i >= 0 ? [i, i + name.length] : null
}

const LEAD = /\s*(?:,|;|—|-)?\s*(?:(?:just|right|a\s+bit|a\s+little|slightly|somewhere)\s+)?(?<![A-Za-zÀ-ÿ'’])(?:(?:with)?in|inside|at|on|near|nr\.?|by|from|beside|along|above|below|beneath|under|behind|outside|off|around|round|opposite|next\s+to|close\s+to|bei|im|am|an|in der|près de|à|au|dans|presso|cerca de|u|v|w)?\s*(?:(?:the|a|an)\s+)?$/i

// "just past", "a few steps off", "a short walk from", "200 m from": distance words left dangling once the place is gone.
const CONNECT = /\s*,?\s*(?:(?:just|right|only|about|roughly|some)\s+)?(?:(?:a\s+(?:few\s+(?:steps|minutes(?:'?\s*walk)?)|short\s+(?:walk|drive|hike|way)|little\s+way|stone'?s\s+throw|(?:few\s+)?(?:hundred\s+)?(?:metres|meters|yards|feet|miles|km|mile))|(?:\d+(?:[.,]\d+)?|a\s+couple(?:\s+of)?|two|three|five|ten)\s*(?:m|km|mi|miles?|yards?|yds|ft|feet|metres?|meters?|minutes?|min)(?:'?\s*walk)?)\s*(?:(?:north|south|east|west|upstream|downstream|uphill|downhill)\s*)?)?(?<![A-Za-zÀ-ÿ'’])(?:past|beyond|off|from|of|away\s+from|up|down|across|toward|towards|to|into|over|via|after|before)\s*(?:the\s+)?$/i
const DIST_ONLY = /\s*,?\s*(?:(?:just|right|only|about|roughly|some)\s+)?(?:a\s+(?:few\s+(?:steps|minutes(?:'?\s*walk)?)|short\s+(?:walk|drive|hike|way)|little\s+way|stone'?s\s+throw|(?:few\s+)?(?:hundred\s+)?(?:metres|meters|yards|feet|miles?|km|kilometres?|kilometers?)|half(?:\s+a)?\s+mile|quarter(?:\s+of\s+a)?\s+mile)|half\s+a\s+mile|(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|a\s+couple(?:\s+of)?|several)\s+(?:miles?|km|kilometres?|kilometers?|minutes?|hours?|yards|metres|meters|feet)|\d+(?:[.,]\d+)?\s*(?:m|km|mi|miles?|yards?|ft|feet|metres?|meters?|minutes?)\.?|(?<![A-Za-zÀ-ÿ'’])(?:(?:north|south|east|west)(?:\s*-?\s*(?:east|west))?(?:ern)?(?:\s+(?:side|end|edge))?|[NSEW]|NE|NW|SE|SW))\s*$/i
// Prepositions and articles (English, German, French) that cannot end a clause once the place after them is gone.
const PREP = /^(?:of|to|toward|towards|past|via|from|into|onto|up|down|across|through|beyond|between|near|by|at|on|in|off|along|around|round|above|below|under|beneath|behind|beside|outside|inside|opposite|within|over|von|vom|zum|zur|nach|bei|beim|im|am|an|auf|hinter|neben|vor|über|unter|oberhalb|unterhalb|entlang|nahe|zwischen|gegenüber|bis|de|du|des|d'|près|vers|sur|sous|au|aux|dans|au-dessus|au-dessous|en-dessous|au-delà|derrière|devant|le\s+long|à|côté|face|en|cerca|junto|al|del|por|hacia|desde|hasta|entre|tras|detrás|frente|sobre|bajo|pasando|presso|vicino|sopra|sotto|lungo|nel|nella|alla|dal|dalla|perto|ao)$/i
// "on the ridge where [the Vulcan Lake trail drops]": a relative word left with nothing after it
const REL = /^(?:where|which|that|when|whereby|wo|où|dove|donde|qui|que|qu'|quel|quelle|che|cui|que|wobei|welche|welcher|welches)$/i
const ART = /^(?:the|a|an|der|die|das|dem|den|le|la|les|l'|el|los|las|un|una|il|lo|gli)$/i
// "near the old [Orton Plantation gate]": a preposition, an article and a word or two that described the place.
function trimDangling(head: string, describedOnly: boolean): string {
  const words = head.trimEnd().split(/\s+/)
  // a bare preposition or article at the end ("oberhalb von", "zum") goes, repeatedly
  let n = words.length
  while (n > 0 && (PREP.test(words[n - 1]) || ART.test(words[n - 1]) || REL.test(words[n - 1]))) n--
  // "sur le sentier qui monte", "the trail that climbs": a relative clause cut off by the place goes with it
  for (let k = n - 1; k >= Math.max(1, n - 3); k--) if (REL.test(words[k])) { n = k; break }
  while (n > 0 && n < words.length && (PREP.test(words[n - 1]) || ART.test(words[n - 1]))) n--
  if (n === words.length && describedOnly) {
    // otherwise only "prep + article + lowercase words", like "near the old"
    for (let k = words.length - 2; k >= Math.max(0, words.length - 4); k--) {
      if (!PREP.test(words[k])) continue
      const tail = words.slice(k + 1)
      if (tail.some(w => ART.test(w)) && tail.every(w => /^[\p{Ll}'’-]+$/u.test(w))) n = k
      break
    }
  }
  if (n === words.length) return head
  const lead = head.match(/^\s*/)![0]
  return lead + words.slice(0, n).join(' ').trimStart()
}

function trimLead(head: string): string {
  for (let k = 0; k < 4; k++) {
    const next = head.replace(LEAD, '').replace(CONNECT, '').replace(DIST_ONLY, '')
    if (next === head) break
    head = next
  }
  return head
}



// Where a clause ends: a comma, semicolon, dash, line break or the end of a sentence ("St." and "1.5" do not end one).
const ABBR = /(?:^|[\s(])(?:St|Mt|Rd|Ft|Dr|Mr|Mrs|Ms|Prof|Ave|Hwy|Rte|Co|Jr|Sr|nr|ca|approx|vs|mi|ft|yds?|ssp|subsp|var|spp|sp|cf|aff|[A-Z])$/
function clauseEnd(text: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    const ch = text[i]
    if (ch === ',' || ch === ';' || ch === '!' || ch === '?' || ch === '\n' || ch === '—' || ch === '(' || ch === ')') return i
    if (ch === '.' && (i + 1 >= text.length || /\s/.test(text[i + 1])) && !ABBR.test(text.slice(Math.max(0, i - 8), i))) return i
  }
  return text.length
}

/** Remove each flagged name with the rest of its clause (what follows a place name in the same clause is about the place:
 * "the Boiling Spring Lakes fire tower", "the Arden Valley Road lot"), and the little words before it ("just past the"),
 * then add the coarse area once. */
export function rewrite(text: string, flags: Flag[], admin: Admin, cellId?: string): string {
  if (!flags.length) return text
  let out = ''
  let last = 0
  for (const f of flags.slice().sort((a, b) => a.start - b.start)) {
    if (f.start < last) continue
    const raw = text.slice(last, f.start)
    let head = trimLead(raw)
    head = trimDangling(head, !/\b(?:in|at|on|near|by|from|along|off|of|to|past|around|round|behind|under|beside|above|below|inside|outside|opposite|im|am|an|bei)\b/i.test(raw.slice(head.length)))
    // a later clause or sentence left with only a word or two ("…in the fen, parked", "Delaware. Parked") goes with the place
    let cut = Math.max(head.lastIndexOf(','), head.lastIndexOf(';'), head.lastIndexOf('—')), keep = 0
    for (const m of head.matchAll(/[.!?](?=\s)/g)) if (m.index! > cut && !(head[m.index!] === '.' && ABBR.test(head.slice(Math.max(0, m.index! - 8), m.index!)))) { cut = m.index!; keep = 1 }
    if (cut >= 0 && head.slice(cut + 1).trim().split(/\s+/).filter(Boolean).length <= 2) head = head.slice(0, cut + keep)
    out += head
    last = clauseEnd(text, f.end)
  }
  out += text.slice(last)
  out = out.replace(/\s+([,.;:)])/g, '$1').replace(/\(\s*\)/g, '').replace(/([.;:!?])\s*[,;:]+/g, '$1').replace(/([.!?])(?:\s*\.)+/g, '$1')
    .replace(/([.!?])\s+([a-z])/g, (m, p: string, c: string, i: number) => p === '.' && ABBR.test(out.slice(Math.max(0, i - 8), i)) ? m : p + ' ' + c.toUpperCase())
    .replace(/([\p{L}\p{N}])\(/gu, '$1 (').replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ').replace(/^[\s,;:.-]+|[\s,;:-]+$/g, '').trim()
  // a distance left with nothing to measure from (", a short climb", ", a few steps") goes
  out = out.replace(/,\s*(?:(?:just|about|only|maybe|roughly)\s+)?(?:a\s+(?:short|quick|steep|long|little|easy)\s+(?:walk|climb|hike|drive|way|scramble|paddle|stroll)|(?:a\s+few|a\s+couple(?:\s+of)?|two|three|four)\s+(?:more\s+)?(?:steps|minutes|yards|feet|metres|meters|switchbacks|bends|turns|curves|hundred\s+(?:yards|feet|metres|meters))|(?:\S+\s+)?minutes?(?:'?\s*walk)?)\s*(?=[.!?]?\s*$)/i, '')
  if (/^[\s\p{P}]*$/u.test(out)) out = ''
  if (/^\p{Lu}/u.test(text.trimStart()) && /^\p{Ll}/u.test(out)) out = out[0].toUpperCase() + out.slice(1)
  // The county is read at the square's centre and the square can straddle counties, so only the state-level name is added.
  const broad = admin.names.filter(n => !/\b(County|Parish|Borough|District|Kreis|Landkreis|Okres|Municipality)\b/i.test(n))
    // a cell that two states share names only the country: the state at its centre may not be the photo's
    .filter(n => !(cellId && US_MIXED.has(cellId) && US_BIG.has(n)))
  const area = broad.slice(0, 2).join(', ')
  const bare = !out
  if (area && !admin.names.some(n => norm(out).includes(norm(n)))) {
    const end = out.match(/[.!?]$/)
    out = !out ? area : end ? `${out.slice(0, -1)} (${area})${end[0]}` : `${out} (${area})`
  }
  // the caption ended a sentence, so the rewrite does too (a flag can take the last full stop with it: "Goring.")
  if (out && !bare && /[.!?]["'”’)]*\s*$/.test(text) && !/[.!?]["'”’)]*$/.test(out)) out += '.'
  return out
}