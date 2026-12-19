// Caption scan: find the words in a caption that are more precise than the public grid cell.
// Pure and deterministic: the same caption, point and gazetteer always give the same flags.
import { Cell, cellOf, cellSizeKm, km } from './geo'
import US_AREAS from './us-areas.json'
import { findLivingNames, nameKey, variants, type LivingName } from './speciesNames'
import { nearestKm, type Shape } from './nearest'

export interface Place {
  name: string
  lat: number
  lon: number
  /** bounding box [south, west, north, east] when the place is an area or a line */
  bbox?: [number, number, number, number]
  kind: string      // e.g. nature_reserve, wetland, stream, path, hamlet, wikipedia
  source: 'osm' | 'wikipedia'
  /** OpenStreetMap population tag of a settlement, when mapped */
  population?: number
  /** Wikipedia's coordinate type for an article (city, landmark, river...), when given */
  wtype?: string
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
  /** the flag ends at a town that closes the place phrase ("…Preserve, Las Vegas"): the rewrite keeps what follows it */
  keepAfter?: boolean
  /** the next flag goes with this one ("Rich Mountain Loop Trail" near "Cades Cove"): two chips, one cut in the rewrite */
  link?: boolean
  /** for a name found after a word ("behind Haltia", "by Kalajärvi"): that word, so the chip says what triggered it */
  cue?: string
  /** for a site named after a mapped place ("Atsion Recreation Area" after the hamlet Atsion): the mapped place's own kind */
  base?: string
  /** the mapped name the flag matched ("Sudbury River" for "by the Sudbury River"), so its shape can be asked for by name */
  name?: string
  /** km was measured to the nearest point of the place's shape on the map (true), or estimated from boxes (false or absent) */
  exact?: boolean
}

/** A name or a "past the …" phrase that no rule flagged and no map knows: shown as "not on our maps, check this yourself".
 *  It does not count as a flag, but the public caption leaves it out unless the photographer says it is not a place. */
export interface Hint { start: number; end: number; text: string }

// Buildings with a name ("the John Oliver Cabin", "Elkmont Chapel"): one spot, whether or not a map has it
const LODGING = ['Inn', 'Hotel', 'Motel', 'Resort', 'Hostel', 'Guest House', 'Guesthouse', 'Information Center', 'Information Centre', 'Visitors Centre', 'Picnic Area', 'General Store']
const BUILDING_AFTER = ['Cabin', 'Cabins', 'Hut', 'Shelter', 'Lodge', 'Chapel', 'Church', 'Mill', 'Gristmill', 'Bridge', 'Dam', 'Cemetery', 'Homestead', 'Barn',
  'Schoolhouse', 'School House', 'Lighthouse', 'Tower', 'Fire Tower', 'Lookout Tower', 'Ranger Station', 'Visitor Center', 'Visitors Center', 'Visitor Centre', 'Homeplace', 'Home Place',
  // lodging and visitor points: "the National Park Inn", "Paradise Lodge", "Elkmont Campground", "Sunrise Visitor Center" are one spot
  ...LODGING]

// Feature words: a capitalised name next to one of these is a site, not a region.
const FEATURE_AFTER = [
  'Trail', 'Trailhead', 'Bog', 'Fen', 'Marsh', 'Swamp', 'Mire', 'Moss', 'Run', 'Creek', 'Brook', 'Stream', 'Branch', 'Fork', 'Spring', 'Springs',
  'Lake', 'Pond', 'Pool', 'Tarn', 'Loch', 'Lough', 'Reservoir', 'Cove', 'Canyon', 'Gulch', 'Gorge', 'Hollow', 'Glen', 'Dale', 'Valley', 'Ravine',
  'Natural Area', 'Natural Site', 'Public Reserved Land', 'Reserved Land', 'Public Land', 'Conservation Area', 'Conservation Land', 'Township', 'Twp', 'Game Lands', 'State Game Lands', 'Nature Reserve', 'Nature Preserve', 'Reserve', 'Preserve', 'Sanctuary', 'Refuge', 'Wildlife Area', 'Wildlife Management Area',
  'State Park', 'Park', 'Garden Bog', 'Heath', 'Barrens', 'Prairie', 'Meadow', 'Meadows', 'Savanna', 'Glade', 'Glades', 'Bald', 'Knob',
  'Mountain', 'Mtn', 'Mount', 'Peak', 'Hill', 'Ridge', 'Bluff', 'Bluffs', 'Cliff', 'Cliffs', 'Rock', 'Rocks', 'Crag', 'Tor', 'Butte', 'Mesa', 'Pass', 'Gap', 'Notch', 'Saddle',
  'Head', 'Headland', 'Point', 'Beach', 'Dunes', 'Island', 'Isle', 'Key', 'Bay', 'Inlet', 'Falls', 'Cascade', 'Wood', 'Woods', 'Forest Preserve', 'Copse', 'Common',
  'Recreation Area', 'Recreation Ground', 'Day Use Area',
  'Road', 'Rd', 'Lane', 'Highway', 'Street', 'St', 'Avenue', 'Ave', 'Drive', 'Boulevard', 'Blvd', 'Pike', 'Parkway', 'Pkwy', 'Turnpike', 'Quarry', 'Mine', 'Farm', 'Ranch', 'Campground', 'Overlook', 'Lookout', 'Down', 'Downs', 'Moor', 'Wetland', 'Wetlands',
  // abbreviations people write in notes ("Moss Ln", "Appalachian Trl", "Bear Mtn"), and site designations that make a name one
  // place ("Gait Barrows NNR", "Bombay Hook NWR", "Sandy Ridge SSSI")
  'Ln', 'Trl', 'Pk', 'Pt', 'Cr', 'Ck', 'Crk', 'Fk', 'Hwy', 'Rte', 'Lk', 'Res',
  'NNR', 'LNR', 'NR', 'SSSI', 'NWR', 'WMA', 'SP', 'SNA', 'SNR',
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
const COARSE_WORDS = /\b(?:County|Co\.?|Cnty\.?|Parish|Borough|Province|Provincia|Region|Département|Departement|Department|Kreis|Landkreis|Bezirk|Okres|Kraj|State(?! (?:Park|Natural|Nature|Preserve|Game|Wildlife|Recreation|Beach|Reserve|University|College|Hospital))|Commonwealth|Prefecture|Wilderness|National Forest|State Forest|National Grassland|Bioregion|Ecoregion|Mountains|Range|Plateau|Peninsula|Coast|Highlands|Lowlands|Piedmont|Appalachians|Alps|Pyrenees|Carpathians|National Park|Nat'?l\.? Park|Nat\. Park|National Lakeshore|National Seashore|National Recreation Area|Nat'?l\.? For(?:est|\.)?|Nat\. For(?:est|\.)?|NP|N\.P\.|NF|N\.F\.)(?![\p{L}\p{N}])/u

// Right after a name, these make it a county, a big forest or a range: "Washington Co.", "White Mountain National Forest".
const COARSE_NEXT = /^[ \t]+(?:County|Co\.?|Cnty\.?|Parish|Shire|NP|NF|National Forest|Nat'?l\.? For(?:est|\.)?|Nat\. For(?:est|\.)?|State Forest|Wilderness|National Park|Nat'?l\.? Park|Nat\. Park|National Lakeshore|National Seashore|Mountains|Range)(?![\p{L}\p{N}])(?![ \t]+(?:Area|Park|Preserve|Trail|Trailhead|Road|Rd|Campground|Sanctuary|Lake|Pond|Creek|Station|Fairgrounds|Airport|Inn|Lodge|Hotel|Motel|Resort|Hostel|Visitors?|Information|Ranger|Picnic|General Store|Cabins?|Chapel)(?![\p{L}]))/u
// "suburban Springfield", "near Springfield": words that narrow a city down to part of it
const NARROW_BEFORE = /(?:\b(?:near|nr\.?|outside(?:\s+of)?|suburban|downtown|uptown|outskirts\s+of|edge\s+of|(?:just\s+|right\s+)?(?:north|south|east|west|N|S|E|W|NE|NW|SE|SW)\s+of))\s+$/i
const SETTLEMENT = /^(?:city|town|village|hamlet|suburb|neighbourhood|quarter|locality|isolated_dwelling|administrative|census|place)$/
// Botanical family names ("Orchidaceae") head many notes; they are never part of a place name.
const FAMILY = /^(?:\p{Lu}\p{Ll}+aceae|Compositae|Gramineae|Leguminosae|Cruciferae|Umbelliferae|Labiatae|Palmae|Guttiferae)$/u
// A dotted word that is not an abbreviation ends a sentence: "SNOWS CUT. NEW HANOVER" is two names, not one.
const ABBR_WORD = /^(?:St|Mt|Mtn|Ft|Pt|Co|Cnty|Twp|Rd|Ln|Trl|Fk|Crk|Ck|Pk|Hwy|Rte|Nat|Natl|Nat'l|For|Pen|Is|Isl|Cr|Ck|Lk|Res|Spr|Hts|Jct|Jr|Sr|Dr|Mr|Mrs|Ms|Prof|Ave|Blvd|Pk|Pkwy|NE|NW|SE|SW|\p{L})$/iu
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

// endings that make an English word of a name ("Pines", "Hollowed"), not an inflected name ("Jyrävän", "Kochelsees")
// the end of a one-word road, path, bridge or shore named after a place (German, Dutch, Nordic, Finnish)
const COMPOUND_END = /^(?:er)?(?:straße|strasse|str|weg|wege|steig|stieg|pfad|brücke|ufer|parkplatz|rundweg|wanderweg|höhenweg|hütte|alm|bucht|vägen|väg|gatan|stigen|leden|tie|polku|reitti|silta|pad|straat|dijk)$/
const INFLECT_NOT = /^(?:s|es|ed|er|ers|ing|ly|ish|ian|ist|ism|ity|ful|y|ys|ey|eys|ie|ies|est|ier)$/
const CITY_POP = 100000

const LM_NOUN = 'hatchery|mill|sawmill|quarry|bridge|church|chapel|schoolhouse|school|farmhouse|homestead|cemetery|graveyard|dam|mine|ranger station|fire tower|lookout tower|tower|gate|turnoff|turn-off|pull-?off|parking lot|store|barn|cabin|ford|boat landing|landing|boat ramp|campground|airstrip|railroad grade|railroad bed|rail bed|railbed|trestle|lighthouse|fort|lodge|logging road|mill pond|millpond|hut|lifeguard hut|boathouse|boat house|pier|jetty|wharf|lime kiln|kiln|pump house|pumphouse|well|low-water crossing|low water crossing|crossing|chalk pit|gravel pit|sand pit|clay pit|pit|wildflower nursery|nursery|lookout spur|spur|homeplace|home place|homesite|home site|farm|house|orchard|homestead site|ruins'
const LANDMARK = new RegExp(String.raw`\b(?:[Tt]he\s+old|[Ll]['’]ancien(?:ne)?|[Ll]e\s+vieux|[Ll]a\s+vieille|(?:der|die|dem|den)\s+alten?|[Dd]u\s+vieux|[Aa]u\s+vieux|[Dd]e\s+la\s+vieille|[Àà]\s+la\s+vieille|[Ee]l\s+(?:viejo|antiguo)|[Ll]a\s+(?:vieja|antigua))\s+(?:[\p{L}'’-]+\s+){0,3}?(?:${LM_NOUN}|moulin|pont|carrière|église|chapelle|ferme|gare|scierie|lavoir|Mühle|Brücke|Kirche|Kapelle|Steinbruch|Hütte|Sägewerk|Alp|Alm|four|puits|bergerie|cabane|puente|molino|iglesia|ermita|cantera|mina|faro|granja|estación|presa|aserradero)(?:\s+(?:${LM_NOUN}|de\s+madera|de\s+piedra|à\s+chaux))?(?:[ \t]+\p{Lu}[\p{L}'’-]+){0,2}(?![\p{L}])`, 'gu')

// US Census: cities of 60 km2 or more by state, and the cells more than one state covers, with those states (ops/seed/us-areas.py)
const US_BIG = new Map<string, Map<string, number>>(Object.entries((US_AREAS as any).bigCities as Record<string, Record<string, number>>)
  .map(([st, m]) => [st, new Map(Object.entries(m).map(([n, a]) => [norm(n), a]))]))
const MIXED_RAW = (US_AREAS as any).mixedCells as Record<string, string[]> | string[]
const US_MIXED = new Map<string, string[]>(Array.isArray(MIXED_RAW) ? MIXED_RAW.map(c => [c, [] as string[]]) : Object.entries(MIXED_RAW))
/** The area of a US city by name (km2): from the state's list, or the largest of that name in the states covering the cell when it spans states. 0 if not a large city. */
function usCityKm2(name: string, admin: Admin, cellId: string): number | null {
  if (!admin.names.includes('United States')) return null
  const k = norm(name)
  const mixed = US_MIXED.get(cellId)
  if (mixed) return Math.max(0, ...(mixed.length ? mixed.map(s => US_BIG.get(s)) : [...US_BIG.values()]).map(m => m?.get(k) ?? 0))
  const st = admin.names.find(n => US_BIG.has(n))
  return st ? US_BIG.get(st)!.get(k) ?? 0 : null
}
/** True when more than one US state covers the cell, so the state read at its centre may be the wrong one. */
export const cellSpansStates = (cellId: string) => US_MIXED.has(cellId)
/** The US states that cover a cell more than one state covers, largest share first; [] for a cell in one state. */
export const cellStates = (cellId: string): string[] => US_MIXED.get(cellId) ?? []

// An OpenStreetMap place people live in (not a locality, or a boundary line that carries a river's name)
const TOWN_KIND = /^(?:city|town|village|hamlet|suburb|neighbourhood|quarter|isolated_dwelling)$/
const isTownPlace = (p: Place) => p.source === 'osm' && TOWN_KIND.test(p.kind)
/** A Wikipedia article about a US city the Census lists ("Framingham, Massachusetts"): the same city as OpenStreetMap's node. */
const isWikiCity = (p: Place, name: string, admin: Admin, cellId: string) =>
  p.source === 'wikipedia' && !/[()]/.test(p.name) && (usCityKm2(name, admin, cellId) ?? 0) > 0

// "River Cherwell", "Cherwell River", "Lake Winnipesaukee": a water name and its distinctive part
const WATER_NAME = /^(?:(?:river|lake|loch|lough|rio|río)\s+(.+)|(.+?)\s+(?:river|creek|brook|run|stream|lake|pond|reservoir|canal|bayou|slough|kill))$/
// the town right after a river: ", Oxford", " at Oxford", " through Oxford"
const TOWN_AFTER = new RegExp(`^(?:[ \\t]*,[ \\t]*|[ \\t]+(?:in|at|near|by|through|above|below|outside|past|upstream\\s+of|downstream\\s+of|north\\s+of|south\\s+of|east\\s+of|west\\s+of)[ \\t]+)(${WORD}(?:[ \\t]+${WORD}){0,2})`, 'u')
/** `words` when they are the name of a town in the square (not an area name), else null. */
function townPrefix(words: string, towns: Set<string>, areas: Set<string>): string | null {
  // up to a sentence end ("Tiburon. More info"), and the whole name only: "Kisatchie" in "Kisatchie National Forest" is not the hamlet
  const ws: string[] = []
  for (const x of words.split(/[ \t]+/)) { ws.push(x); if (/[.,;:]$/.test(x) && !ABBR_WORD.test(x.slice(0, -1))) break }
  const w = ws.join(' ').replace(/[.,;:]+$/, '')
  return towns.has(norm(w)) && !areas.has(norm(w)) ? w : null
}

const OLD_ANY = /(?<![\p{L}])(?:[Tt]he\s+old|[Ll]['’]ancien(?:ne)?|[Ll]e\s+vieux|[Ll]a\s+vieille|[Dd]u\s+vieux|[Aa]u\s+vieux|[Dd]e\s+la\s+vieille|(?:der|die|dem|den)\s+alten?|(?:[Ee]l|[Aa]l|[Dd]el)\s+(?:viejo|antiguo)|[Ll]a\s+(?:vieja|antigua))(?![\p{L}])/gu
const OLD_STOP = /^(?:and|or|but|with|where|which|that|who|on|in|at|near|by|from|to|toward|towards|past|off|along|above|below|under|behind|beside|beyond|for|across|is|was|are|were|has|had|have|we|i|it|they|you|then|just|about|still|now|there|here|et|ou|sur|dans|près|vers|avec|y|en|junto|cerca|und|oder|am|im|bei|beim|zum|zur|mit|nach|hinter|über|unter|a|an|the|le|la|les|el|los|las|der|die|das|this|these|those)$/i
const OLD_NOT_PLACE = /^(?:growth|days?|times?|leaves|leaf|stems?|flowers?|blooms?|plants?|seeds?|seedheads?|fronds?|stalks?|rosettes?|pods?|capsules?|man|woman|men|women|guy|lady|folks|timers?|friends?|ways?|pictures?|photos?|photograph|images?|ones?|one|years?|world|country|field|guides?|books?|literature|records?|names?|nomenclature|taxonomy|populations?|colony|clumps?|specimens?|observations?|posts?|notes?|account|camera|lens|phone|trees?|logs?|wood|bark|cones?|fruits?|berries|nests?|shells?|bones?|dog|cat|horse)$/i

// Japanese writes the same name with の or ノ, ヶ, ケ or が ("尾瀬ヶ原", "尾瀬ケ原"): one form for each, before anything else.
// Accents go (NFD, strip), then the text is recomposed (NFC) so kana and Hangul keep one character each.
const KANA_EQ: Record<string, string> = { 'ケ': 'ヶ', 'ヵ': 'ヶ', 'が': 'ヶ', 'ガ': 'ヶ', 'ノ': 'の', '之': 'の' }
export function norm(s: string): string {
  return s.replace(/[ケヵがガノ之]/g, ch => KANA_EQ[ch]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()
}

// Scripts written without spaces between words (or, for Korean, with endings glued to names): a name is found as a substring.
const NOSPACE = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}\p{sc=Tibetan}]/u
const NOSPACE_G = new RegExp(NOSPACE.source, 'gu')
const isNoSpace = (s: string) => NOSPACE.test(s)

// Place abbreviations and designations, written either way: "Moss Ln" is "Moss Lane", "Gait Barrows NNR" is "Gait Barrows National
// Nature Reserve", "Bear Mtn" is "Bear Mountain". Both the caption and the map's names are brought to one short form.
const ABBR_CANON: Record<string, string> = {
  lane: 'ln', ln: 'ln', road: 'rd', rd: 'rd', street: 'st', st: 'st', saint: 'st', ste: 'ste', sainte: 'ste', avenue: 'ave', ave: 'ave', av: 'ave',
  trail: 'trl', trl: 'trl', mountain: 'mt', mount: 'mt', mtn: 'mt', mt: 'mt', mountains: 'mts', mtns: 'mts', mts: 'mts', peak: 'pk', park: 'pk', pk: 'pk', prk: 'pk',
  creek: 'cr', cr: 'cr', ck: 'cr', crk: 'cr', fork: 'fk', fk: 'fk', point: 'pt', pt: 'pt', pointe: 'pt', highway: 'hwy', hwy: 'hwy', route: 'rte', rte: 'rte', rt: 'rte',
  drive: 'dr', dr: 'dr', lake: 'lk', lk: 'lk', fort: 'ft', ft: 'ft', junction: 'jct', jct: 'jct', heights: 'hts', hts: 'hts', springs: 'spgs', spgs: 'spgs',
  spring: 'spg', spg: 'spg', spr: 'spg', boulevard: 'blvd', blvd: 'blvd', parkway: 'pkwy', pkwy: 'pkwy', canyon: 'cyn', cyn: 'cyn', reservoir: 'res', res: 'res',
  national: 'natl', natl: 'natl', "nat'l": 'natl', campground: 'cg', cg: 'cg', island: 'isl', isl: 'isl', brook: 'brk', brk: 'brk', bridge: 'br', br: 'br',
}
const PHRASE_CANON: Array<[string[], string]> = ([
  [['national', 'nature', 'reserve'], 'nnr'], [['local', 'nature', 'reserve'], 'lnr'], [['nature', 'reserve'], 'nr'], [['state', 'nature', 'reserve'], 'snr'],
  [['site', 'of', 'special', 'scientific', 'interest'], 'sssi'], [['national', 'wildlife', 'refuge'], 'nwr'], [['wildlife', 'management', 'area'], 'wma'],
  [['state', 'natural', 'area'], 'sna'], [['state', 'park'], 'sp'], [['national', 'park'], 'np'], [['national', 'forest'], 'nf'], [['state', 'forest'], 'sf'],
] as Array<[string[], string]>).sort((a, b) => b[0].length - a[0].length)
interface CTok { c: string; s: number; e: number }
/** Words of a text in their short form, with their place in the text. Lower-case "nr" is "near", not a nature reserve. */
function canonTokens(text: string): CTok[] {
  const raw = [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)].map(m => ({ w: m[0], n: norm(m[0]), s: m.index!, e: m.index! + m[0].length }))
  const out: CTok[] = []
  for (let i = 0; i < raw.length; i++) {
    const ph = PHRASE_CANON.find(([ws]) => ws.every((w, k) => raw[i + k]?.n === w && (k === 0 || /^[ \t]+$/.test(text.slice(raw[i + k - 1].e, raw[i + k].s)))))
    if (ph) { out.push({ c: ph[1], s: raw[i].s, e: raw[i + ph[0].length - 1].e }); i += ph[0].length - 1; continue }
    const r = raw[i]
    out.push({ c: r.w === 'nr' ? 'near' : ABBR_CANON[r.n] ?? r.n, s: r.s, e: r.e })
  }
  return out
}
const canonKey = (s: string) => canonTokens(s).map(t => t.c).join(' ')

function escapeRe(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

/** Distance from a point to a place: 0 inside its box, else to the nearest edge of the box (or to its point). */
export function distanceKm(lat: number, lon: number, p: Place): number {
  if (!p.bbox) return km(lat, lon, p.lat, p.lon)
  const [s, w, n, e] = p.bbox
  const clat = Math.min(Math.max(lat, s), n), clon = Math.min(Math.max(lon, w), e)
  return km(lat, lon, clat, clon)
}

// a line on the map (its pieces' boxes say little about where its nearest point is) and an area (inside its box is near or inside it)
const LINE_KIND = /^(?:river|stream|brook|canal|ditch|drain|path|footway|track|trail|route|hiking|bridleway|cycleway)$/
const LINE_NAME = /\b(?:River|Creek|Brook|Stream|Run|Canal|Trail|Trl|Path|Greenway|Parkway|Rail Trail|Bikeway|Branch|Fork)$/i
/** The key that ties together the pieces of one mapped feature: its name without a leading "the", in short forms. */
export const featureKey = (name: string) => canonKey(name.replace(/^\s*the\s+/i, ''))
const boxDiagKm = (b: [number, number, number, number]) => km(b[0], b[1], b[2], b[3])
/** The distance from a point to a mapped feature given as its pieces (OpenStreetMap ways and outlines with their boxes,
 *  Wikipedia points): to the nearest point of the nearest piece. A piece's box is a sure bound only when the point is
 *  outside it, or when the piece is small; a long river or trail whose box holds the point may still be kilometres away, so
 *  such a piece gives no number. A Wikipedia point for a river or a trail is its mouth or its start, so it gives none either.
 *  km: the distance, or null when no piece gives a sure one (why then says what is known). piece: the nearest piece. */
export function featureDistance(lat: number, lon: number, pieces: Place[]): { km: number | null; piece?: Place; inside?: boolean; approx?: boolean; why?: string } {
  let best: { km: number; piece: Place; inside: boolean; approx?: boolean } | null = null
  let lineInside: Place | null = null, wikiLine: Place | null = null
  for (const p of pieces) {
    if (p.bbox) {
      const [s, w, n, e] = p.bbox
      const inside = lat >= s && lat <= n && lon >= w && lon <= e
      if (inside && LINE_KIND.test(p.kind) && boxDiagKm(p.bbox) > 1) { lineInside = lineInside ?? p; continue }
      const d = distanceKm(lat, lon, p)
      // the edge of a box is nearer than the line or outline inside it: for a piece more than 300 m across it is an estimate
      if (!best || d < best.km) best = { km: d, piece: p, inside, approx: !inside && boxDiagKm(p.bbox) > 0.3 }
      continue
    }
    // a point: an OpenStreetMap node (a spring, a peak, a viewpoint) is the place itself; a Wikipedia article's point for a
    // river or a trail is not where its nearest bank is
    if (p.source === 'wikipedia' && (LINE_NAME.test(p.name.replace(/\s*\(.*?\)\s*/g, ' ').split(',')[0].trim()) || /river|stream|waterbody|trail/i.test(p.wtype ?? ''))) { wikiLine = wikiLine ?? p; continue }
    if (p.source === 'osm' && LINE_KIND.test(p.kind)) { wikiLine = wikiLine ?? p; continue }
    const d = km(lat, lon, p.lat, p.lon)
    if (!best || d < best.km) best = { km: d, piece: p, inside: false }
  }
  // a whole river or trail (a relation over 10 km across) holds the point in its box while its own ways, which are pieces of it,
  // say where it runs; a shorter way that holds the point may pass nearer than the nearest other piece, so that is an estimate
  if (best && (!lineInside || best.km < 0.5 || boxDiagKm(lineInside.bbox!) > 10)) return best
  if (best) return { ...best, approx: true }
  if (lineInside) return { km: null, piece: lineInside, why: `names a ${LINE_WORD[lineInside.kind] ?? 'river or trail'} that runs through this part of the square, near where you stood` }
  if (wikiLine) return { km: null, piece: wikiLine, why: 'names a river or trail in or near the square (the map gives only one point for it, so no distance)' }
  return best ?? { km: null }
}
const LINE_WORD: Record<string, string> = { river: 'river', stream: 'stream', brook: 'brook', canal: 'canal', path: 'path', footway: 'path', track: 'track', trail: 'trail', route: 'trail', hiking: 'trail', bridleway: 'trail', cycleway: 'trail' }

// flags whose distance can be measured to a shape: a line or an area, not a settlement (named by its kind) or a point
const SHAPE_WHY = /from where you stood|photo was taken|runs through this part|in or near the square|narrows the search to that stretch/
const AREA_KIND = /^(?:water|lake|reservoir|pond|wetland|bog|marsh|swamp|park|nature_reserve|protected_area|national_park|recreation_ground|wood|forest|heath|grassland|scrub|meadow|beach|garden|common)$/
/** The mapped names whose shapes would give a better distance than the stored boxes: lines and areas the caption names. */
export function shapeNames(flags: Flag[]): string[] {
  return [...new Set(flags.filter(f => f.name && !f.exact && f.reason === 'named-place' && SHAPE_WHY.test(f.why) &&
    (LINE_KIND.test(f.kind ?? '') || AREA_KIND.test(f.kind ?? '') || (f.source === 'wikipedia' && f.km == null) || LINE_NAME.test(f.name))).map(f => f.name!))].slice(0, 12)
}
/** The flags again, with the distance of each line or area measured to the nearest point of its shape (0 inside an outline). */
export function refineFlags(flags: Flag[], lat: number, lon: number, shapes: Map<string, Shape>): Flag[] {
  return flags.map(f => {
    if (!f.name || f.exact || f.reason !== 'named-place' || !SHAPE_WHY.test(f.why)) return f
    const s = shapes.get(f.name), n = s ? nearestKm(lat, lon, s) : null
    if (!n) return f
    const d = Math.round(n.km * 10) / 10
    // a river longer than the square keeps its reason, with where its nearest point is
    if (f.why === LONG_SITE_WHY) return { ...f, km: d, exact: true, why: LONG_SITE_WHY + (n.km < 0.05 ? ' (you stood on it)' : ` (its nearest point is ${fmtKm(n.km)} from where you stood)`) }
    return { ...f, km: d, exact: true, why: n.km < 0.05 ? (n.inside ? 'names the place the photo was taken (you stood inside its outline)' : 'names the place the photo was taken')
      : `names a place ${fmtKm(n.km)} from where you stood (to its nearest point on the map)`, severity: f.severity === 'high' || d < 5 ? 'high' as const : 'medium' as const }
  })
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

const SITE_END = new RegExp('(?:' + [...FEATURE_AFTER, ...BUILDING_AFTER].filter(w => !/^(Wood|Woods|Common|Down|Downs|Head|Key|Branch|Fork|Rain)$/.test(w)).map(escapeRe).join('|') + ")(?:'s)?$")
function isCoarseName(name: string, admin: Admin): boolean {
  const n = norm(name)
  if (SITE_END.test(name.trim()) && !/\b(?:Wilderness|National Forest|State Forest|National Park|Nat'?l\.? Park|Nat\. Park)$/.test(name.trim())) return false
  if (COARSE_WORDS.test(name)) return true
  return admin.names.some(a => { const x = norm(a); return x.length > 2 && (n === x || n === x.replace(/ county$/, '') || x.startsWith(n + ' ')) })
}

// Words that show a caption is written in a language the rules were written for (English; and the German, French, Spanish,
// Italian, Portuguese and Dutch feature and preposition words above). Only words written in lower case count: names say nothing.
const COVERED_WORDS = new Set(`the a an and or of in on at by to from with near for is was were are be been this that these those it its my our we you he she they there here just about after before over under along above below between into out up down not no very some few many all one two three four five off past around then than also only still when where while which who has have had got saw seen found see looking look found flowering blooming bloom growing first last next nice lovely great day today yesterday morning afternoon evening trail road side edge photo
der die das und oder im am an auf bei mit von vom zum zur ist sind ein eine einem einen einer nicht nach über unter oberhalb unterhalb kurz dem den des hier sehr auch noch wie bis
le la les de du des et ou dans sur près au aux un une est sont pour par avec vers sous très aussi entre
el los las y o en con por para cerca una es son al sobre junto muy también desde hasta
il lo gli di del della e con per su sul sulla vicino presso tra fra uno è sono molto anche
os as do da dos das em no na nos nas com por para perto um uma é ao muito também
het een en op bij met van naar zijn niet ook`.split(/\s+/))
for (const w of COMMON) COVERED_WORDS.add(w)

export interface Coverage { covered: boolean; why?: 'script' | 'language' }
/** Whether the word rules can read this caption. A caption mostly in another script (Japanese, Thai, Cyrillic...) or in a language
 *  with none of the covered languages' small words is not covered: only the map's names were checked in it. */
export function captionCoverage(text: string, species: string[] = []): Coverage {
  const letters = [...text.matchAll(/\p{L}/gu)].map(m => m[0])
  if (!letters.length) return { covered: true }
  const latin = letters.filter(ch => /\p{sc=Latin}/u.test(ch)).length
  if (latin * 2 < letters.length) return { covered: false, why: 'script' }
  const sp = new Set(species.flatMap(s => norm(s).split(/[\s-]+/)))
  const words = [...text.matchAll(/(?<![\p{L}'’])\p{Ll}[\p{L}'’-]*/gu)].map(m => norm(m[0]).replace(/['’]s$/, '')).filter(w => !sp.has(w))
  const hits = words.filter(w => COVERED_WORDS.has(w)).length
  if ((words.length >= 3 && hits === 0) || (words.length >= 10 && hits / words.length < 0.12)) return { covered: false, why: 'language' }
  return { covered: true }
}

export interface ScanInput { text: string; lat: number; lon: number; places: Place[]; admin: Admin; species?: string[] }

export function scanCaptionFull(inp: ScanInput): { flags: Flag[]; hints: Hint[] } {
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
  // "51°26'17"N 0°15'54"W", "N 51° 26.283' W 0° 15.900'", "51°26.28′N": degrees with minutes (and seconds), any quote marks
  coordRes.unshift([/(?:\b[NSEW]\s*)?\d{1,3}\s*[°º˚]\s*\d{1,2}(?:[.,]\d+)?\s*['′’]\s*(?:\d{1,2}(?:[.,]\d+)?\s*(?:["″”]|'')\s*)?[NSEW]?(?:\s*[,;/]?\s*(?:[NSEW]\s*)?\d{1,3}\s*[°º˚]\s*\d{1,2}(?:[.,]\d+)?\s*['′’]\s*(?:\d{1,2}(?:[.,]\d+)?\s*(?:["″”]|'')\s*)?[NSEW]?)?/g, 'coordinates', 'coordinates in degrees and minutes'])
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
    .map(p => { const name = p.name.replace(/\s*\(.*?\)\s*/g, ' ').split(',')[0].trim(); return { p, name, key: norm(name), d: distanceKm(lat, lon, p) } })
    // "The Meadow" is as generic as "meadow"
    .filter(c => (isNoSpace(c.name) ? (c.name.match(NOSPACE_G) ?? []).length >= 2 : c.name.length >= 4) && !GENERIC.has(c.key) && !GENERIC.has(c.key.replace(/^the /, '')) && !speciesWords.has(c.key))
    // longest name first; of places sharing a name, a settlement (an OpenStreetMap place, or a Wikipedia article about a city the
    // Census lists) explains the flag before any other place, so "Framingham" reads the same whatever mix of sources the square has;
    // after that the nearest one
    .map(c => ({ ...c, rank: isTownPlace(c.p) ? 0 : isWikiCity(c.p, c.name, admin, cell.id) ? 1 : 2 }))
    .sort((a, b) => b.name.length - a.name.length || a.rank - b.rank || a.d - b.d)
  // a name is coarse when any place carrying it is at least cell-sized (Wikipedia gives a point, OpenStreetMap the outline)
  const coarseNames = new Set(cands.filter(c => isCoarsePlace(c.p, cell)).map(c => c.key))
  // A city (OpenStreetMap place=city) is usually about as large as the square: "Espoo" says no more than the map does.
  // When the city's own outline is known and is clearly smaller (a small city whose outline is mapped), it stays a town; "near" or
  // "suburban" before a city still narrows it.
  const half = (() => { const z = cellSizeKm(cell); return z.ns * z.ew * 0.5 })()
  const areaKm2 = (p: Place) => { const [s, w, n, e] = p.bbox!; return km(s, (w + e) / 2, n, (w + e) / 2) * km((s + n) / 2, w, (s + n) / 2, e) }
  // A city node has no outline; in the US the Census area decides: a city covering a quarter of the square or more is coarse
  // (Raleigh, Wilmington), a smaller one is a town (Framingham)
  // (a Wikipedia article counts as a city only where OpenStreetMap has no settlement of that name: OpenStreetMap's kind decides)
  const osmTowns = new Set(cands.filter(c => c.rank === 0).map(c => c.key))
  const cityNames = new Set(cands.filter(c => c.p.kind === 'city' || (c.rank === 1 && !osmTowns.has(c.key))).map(c => c.key)
    .filter(k => !cands.some(c => c.key === k && c.p.bbox && SETTLEMENT.test(c.p.kind) && areaKm2(c.p) < half))
    .filter(k => { const a = usCityKm2(k, admin, cell.id); return a == null || a >= half / 2 }))
  // Outside the US there is no Census list: OpenStreetMap's population tag decides (a city of 100,000 or more covers a good part
  // of the square), and a city whose size nobody gives is flagged as worth a look, not as a certain leak.
  const usAdmin = admin.names.includes('United States')
  const unknownCities = new Set<string>()
  if (!usAdmin) for (const k of [...cityNames]) {
    const same = cands.filter(c => c.key === k && c.p.source === 'osm' && SETTLEMENT.test(c.p.kind))
    const pop = Math.max(0, ...same.map(c => c.p.population ?? 0))
    if (pop >= CITY_POP) continue
    if (same.some(c => c.p.bbox)) continue   // a mapped outline as large as half the square was judged above
    cityNames.delete(k)
    if (!pop) unknownCities.add(k)
  }
  // a Wikipedia article about a city (its coordinates say type:city) that OpenStreetMap does not name in this square
  if (!usAdmin) for (const c of cands) if (c.p.source === 'wikipedia' && c.p.wtype === 'city' && !osmTowns.has(c.key) && !cityNames.has(c.key)) unknownCities.add(c.key)
  for (const k of cityNames) coarseNames.add(k)
  // A named place's flag: a settlement is named by its kind (its point is only its centre, so the distance to it is to the centre
  // whether or not its outline is known), any other place by its distance from the photo.
  // Every mapped piece of a feature, by its name with any leading "the" and in short forms ("The Sudbury River", "Sudbury River"):
  // a river, a trail or a park is mapped as many pieces (or as one outline), and its distance is to the nearest of them.
  const sameName = new Map<string, Place[]>()
  for (const x of cands) if (!SETTLEMENT.test(x.p.kind)) { const k = featureKey(x.name); sameName.set(k, [...(sameName.get(k) ?? []), x.p]) }
  const placeFlag = (c: { p: Place; d: number; rank: number; name: string; key: string }, s: number, end: number): Flag => {
    const p = c.p
    const unknownCity = unknownCities.has(c.key)
    const town = c.rank < 2 || SETTLEMENT.test(p.kind) || unknownCity
    const kind = c.rank === 1 || unknownCity ? 'city' : p.kind
    // a stream, trail, river or park: the distance is to the nearest point of the nearest piece carrying the name, never to a
    // label node or the middle of the feature (featureDistance)
    const near = town ? null : featureDistance(lat, lon, [p, ...(sameName.get(featureKey(c.name)) ?? [])])
    const d = town ? km(lat, lon, p.lat, p.lon) : near!.km ?? 0
    const at: [number, number] = near?.piece ? [near.piece.lat, near.piece.lon] : [p.lat, p.lon]
    const site = /reserve|preserve|wetland|bog|fen|marsh|swamp|path|footway|track|trail|stream|spring|peak|cliff|water|wood|heath|grassland|protected|park|meadow|valley|natural|recreation/i.test(kind)
    if (unknownCity) return { start: s, end, text: text.slice(s, end), reason: 'named-place', source: p.source, kind, name: p.name, at, km: Math.round(d * 10) / 10, severity: 'medium',
      why: 'names a city that may be smaller than the square the public map shows' }
    return { start: s, end, text: text.slice(s, end), reason: 'named-place', source: p.source, kind, name: p.name, at, km: Math.round(d * 10) / 10, severity: site || d < 5 ? 'high' : 'medium',
      why: town ? (kind === 'city' ? 'names a city smaller than the square the public map shows' : 'names a town, village or neighbourhood in the square')
        : near!.km == null ? (near!.why ?? 'names a place in the square')
        : d < 0.05 ? (near!.inside ? 'names the place the photo was taken (you stood inside its outline)' : 'names the place the photo was taken')
        : near!.approx ? `names a place about ${fmtKm(d)} from where you stood` : `names a place ${fmtKm(d)} from where you stood` }
  }
  const coarseMulti = [...coarseNames].filter(n => n.includes(' '))
  const coarseCanon = new Set([...coarseNames].map(canonKey))
  const coarseCanonMulti = [...coarseCanon].filter(n => n.includes(' '))
  const isCoarseKnown = (phrase: string) => {
    const k = norm(phrase), kc = canonKey(phrase)
    return coarseNames.has(k) || coarseMulti.some(n => k.endsWith(' ' + n)) || coarseCanon.has(kc) || coarseCanonMulti.some(n => kc.endsWith(' ' + n))
  }
  // the caption in short forms, for names written with an abbreviation on one side ("Moss Ln", "Gait Barrows NNR")
  const ctoks = canonTokens(text)
  const textShort = ctoks.some(t => t.c !== norm(text.slice(t.s, t.e)))
  const ctokAt = new Map<string, number[]>()
  ctoks.forEach((t, i) => ctokAt.set(t.c, [...(ctokAt.get(t.c) ?? []), i]))
  /** Where a name occurs in the caption: [start, end] in the original text. Names in scripts without spaces are found inside
   *  longer words; a Latin name also matches with a short ending on its last word ("Jyrävän" for Jyrävä), and in short forms. */
  const occurrences = (name: string, key: string): Array<[number, number]> => {
    const out: Array<[number, number]> = []
    if (isNoSpace(key)) {
      for (let i = ntext.indexOf(key); i >= 0; i = ntext.indexOf(key, i + key.length)) { const pos = locate(text, name, i); if (pos) out.push(pos) }
      return out
    }
    const lastWord = key.split(' ').pop()!
    const inflect = [...lastWord].filter(ch => /\p{L}/u.test(ch)).length >= 4
    const re = new RegExp('(^|[^\\p{L}\\p{N}])(' + escapeRe(key) + ')(\\p{L}{1,14})?(?=$|[^\\p{L}\\p{N}])', 'gu')
    for (const m of ntext.matchAll(re)) {
      const pos = locate(text, name, m.index! + m[1].length)
      if (!pos) continue
      if (m[3]) {
        // an ending: only on a name of four letters or more, written in lower case, and not making an ordinary word
        const suf = text.slice(pos[1], pos[1] + m[3].length)
        // or a road, path or bridge named after it, written as one word ("Walchenseestraße", "Jyräväntie")
        const compound = COMPOUND_END.test(m[3]) && /^\p{Ll}+$/u.test(suf)
        if (!compound && (m[3].length > 3 || !inflect || !/^\p{Ll}+$/u.test(suf) || INFLECT_NOT.test(m[3]) || COMMON.has(lastWord + m[3]))) continue
        pos[1] += m[3].length
      }
      out.push(pos)
    }
    const ck = canonKey(name).split(' ')
    if (ck.length >= 2 && (ck.join(' ') !== key || textShort)) {
      for (const i of ctokAt.get(ck[0]) ?? []) {
        if (!ck.every((w, k) => ctoks[i + k]?.c === w && (k === 0 || /^[ \t.\-]*$/.test(text.slice(ctoks[i + k - 1].e, ctoks[i + k].s))))) continue
        const s = ctoks[i].s, e = ctoks[i + ck.length - 1].e
        if (!out.some(([a, b]) => s < b && e > a)) out.push([s, e])
      }
    }
    return out
  }
  // A name can only be in the caption if its first word is (in full or short form): this skips most of a city's thousands of
  // names before any per-name work, which keeps a big square's check well under a second
  const phraseStarts = new Set(PHRASE_CANON.map(([ws]) => ws[0]))
  const mayOccur = (key: string) => {
    if (isNoSpace(key)) return ntext.includes(key)
    const first = key.split(' ')[0]
    return ntext.includes(first) || ctokAt.has(ABBR_CANON[first] ?? first) || phraseStarts.has(first)
  }
  for (const c of cands) {
    const { name, d } = c
    if (d > 25) continue
    const key = norm(name)
    if (seen.has(key) || !mayOccur(key)) continue
    const cityOnly = cityNames.has(key) && !cands.some(c => c.key === key && isCoarsePlace(c.p, cell))
    if ((coarseNames.has(key) && !cityOnly) || isCoarseName(name, admin)) continue
    const noSpace = isNoSpace(key)
    const oneWord = !key.includes(' ') && !noSpace
    if (oneWord && COMMON.has(key)) continue
    for (const pos of occurrences(name, key)) {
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
      const tail = text.slice(e).match(CAPS_TAIL) ?? text.slice(e).match(SITE_TAIL)
      if (tail) {
        const whole = text.slice(s, e + tail[0].length)
        if (isCoarseKnown(whole) || /\b(?:County|Parish|Borough|Shire)$/.test(whole.trim())) continue
        end = e + tail[0].length
      }
      // "Nason Creek campground", "Boiling Spring Lakes Preserve": the name with a site word after it is that one site, not
      // the creek or the town it is named after (a place of that whole name, when mapped, was matched before this one)
      const siteWord = tail ? tailSiteWord(tail[0]) : null
      if (siteWord && !sameKindWord(c.p.kind, siteWord)) {
        seen.add(key)
        flags.push({ start: s, end, text: text.slice(s, end), reason: 'named-place', source: c.p.source, kind: siteWord, base: c.p.kind, severity: 'high', why: siteWhy(siteWord) })
        continue
      }
      // "Washington Co.", "White Mountain National Forest": the name of a county or a big forest
      if (COARSE_NEXT.test(text.slice(end))) continue
      seen.add(key)
      flags.push(placeFlag(c, s, end))
    }
  }

  // 2b. "by the Cherwell": the distinctive part of a mapped river's or lake's name (River Cherwell, Cherwell River, Lake X) after
  // "the" and a word of position is that feature. A river as long as the square says little alone, but with the town on it right
  // after ("the Cherwell, Oxford", "the River Cherwell at Oxford") it is a stretch of bank a few km long, so both go.
  const settlementKeys = new Set(cands.filter(c => c.rank < 2 && c.d <= 25).map(c => c.key))
  const adminKeys = new Set(admin.names.map(n => norm(n)))
  const water = new Map<string, Array<typeof cands[number]>>()
  for (const c of cands) {
    if (c.d > 25 || c.p.source !== 'osm') continue
    const mm = c.key.match(WATER_NAME)
    if (!mm) continue
    const x = (mm[1] ?? mm[2]).trim()
    for (const k of [c.key, 'the ' + x]) {
      // (a short form that is itself a water name is another feature: "the Sudbury River" is not the Sudbury River Reservoir)
      if (k.startsWith('the ') && (x.length < 4 || GENERIC.has(x) || COMMON.has(x) || speciesWords.has(x) || settlementKeys.has(x) || adminKeys.has(x) || WATER_NAME.test(x))) continue
      if (!water.has(k)) water.set(k, [])
      water.get(k)!.push(c)
    }
  }
  for (const [k, cs] of water) {
    if (!ntext.includes(k.replace(/^the /, '').split(' ')[0])) continue
    const short = k.startsWith('the ')
    // a full name not coarse was handled above
    const coarse = cs.some(c => coarseNames.has(c.key))
    if (!short && !coarse) continue
    const re = new RegExp((short ? String.raw`(?<![\p{L}\p{N}])(?:by|along|on|beside|near|above|across|over|below|off|alongside|crossing|from|beyond|past|at|up|down|into)\s+` : String.raw`(?<![\p{L}\p{N}])`) +
      '(' + escapeRe(k).replace(/\s+/g, '\\s+') + ')(?![\\p{L}\\p{N}])', 'giu')
    const c = cs.find(x => /river|stream|canal|water|lake|reservoir|ditch|drain|brook|creek|pond/.test(x.p.kind)) ?? cs[0]
    for (const m of text.matchAll(re)) {
      const s = m.index! + m[0].length - m[1].length
      let e = s + m[1].length
      const name = text.slice(s, e)
      // written as a name ("the Cherwell"), and not the start of a longer one ("the Cherwell Valley Walk")
      if (!/^(?:the\s+)?\p{Lu}/u.test(name) || !/\p{Lu}/u.test(name.replace(/^the\s+/i, '')[0]) || /^[ \t]+\p{Lu}/u.test(text.slice(e))) continue
      if (coarse) {
        const t = text.slice(e).match(TOWN_AFTER)
        const town = t && townPrefix(t[1], settlementKeys, adminKeys)
        if (!town) continue
        e += t![0].length - t![1].length + town.length
        flags.push({ ...placeFlag(c, s, e), why: RIVER_TOWN_WHY, keepAfter: true })
      } else flags.push(placeFlag(c, s, e))
    }
  }

  // 3. Named landscape features the gazetteer may not know: "Doe Run", "Tannersville Cranberry Bog", "Lake Hope", "NSG Hoher Meißner".
  const after = [...FEATURE_AFTER, ...BUILDING_AFTER].sort((a, b) => b.length - a.length).map(escapeRe).join('|')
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
  const reNear = new RegExp(`\\b(near|nr\\.?|at|outside|behind|above|below|by|bei|nahe|près de|vers|presso|vicino a|cerca de|u|v|ve|w|nära|lähellä)\\s+((?:${WORD})(?:\\s+${WORD}){0,3})`, 'gu')
  for (const m of text.matchAll(reNear)) {
    const p0 = pieces(m[2])[0]
    const name = m[2].slice(0, p0[1])
    const s = m.index! + m[0].length - m[2].length, e = s + name.length
    const first = name.split(/\s+/)[0]
    if (STOP_CAPS.has(first) || speciesWords.has(norm(first))) continue
    if (isCoarseName(name, admin) || isCoarseKnown(name) || COARSE_NEXT.test(text.slice(e))) continue
    if (overlaps(flags, s, e)) continue
    flags.push({ start: s, end: e, text: name, reason: 'near-place', severity: 'medium', why: 'looks like a small place name; a town or hamlet narrows the search to a few km', cue: m[1].toLowerCase() })
  }

  // 5. A distance or direction from a named place goes with the name: "ten minutes from Hillsborough", "2 km north of Oxford",
  // "a mile outside Brevard". Even a city as large as the square is narrowed to a few km by it; a state or a county is not.
  for (const m of text.matchAll(DIST_FROM)) {
    // the pattern is case-blind, so the name ends at the first word not written with a capital
    const p0 = pieces(m[2])[0]
    const ws = m[2].slice(0, p0[1]).split(/(?=\s)/)
    const lower = ws.findIndex(w => !/^\s*\p{Lu}/u.test(w))
    const name = ws.slice(0, lower < 0 ? ws.length : lower).join('').replace(/[.,;:]+$/, '')
    if (!name || !/^\p{Lu}/u.test(name)) continue
    const first = name.split(/\s+/)[0]
    if (!distSmall(m[1]) || STOP_CAPS.has(first) || MONTH_NAME.test(first) || speciesWords.has(norm(first))) continue
    if (isCoarseName(name, admin) || COARSE_NEXT.test(text.slice(m.index! + m[0].length - m[2].length + name.length))) continue
    const s = m.index! + m[0].length - m[0].trimStart().length, e = m.index! + m[0].length - m[2].length + name.length
    flags.push({ start: s, end: e, text: text.slice(s, e), reason: 'near-place', kind: 'distance', severity: 'high', why: DIST_WHY })
  }

  // 6. A trail or river longer than the square says little alone, but next to a flagged site in the same clause ("above the
  // Appalachian Trl near Bear Mtn bridge") it names the stretch of it there: it goes with the site.
  const sites = flags.filter(f => (f.reason === 'named-place' || f.reason === 'named-feature') && f.why !== RIVER_TOWN_WHY && !SETTLEMENT.test(f.kind ?? ''))
  if (sites.length) {
    const doneLong = new Set<string>()
    for (const c of cands) {
      const key = c.key
      if (doneLong.has(key) || c.d > 25 || !coarseNames.has(key) || cityNames.has(key) || !mayOccur(key) || isCoarseName(c.name, admin)) continue
      if (!cands.some(x => x.key === key && LINEAR.test(x.p.kind))) continue
      doneLong.add(key)
      for (const [s, e] of occurrences(c.name, key)) {
        if (overlaps(flags, s, e) || !/^\p{Lu}/u.test(text.slice(s, e).replace(/^the\s+/i, ''))) continue
        const near = sites.some(f => (f.start >= e && /^[^,;.!?\n()—]{0,30}$/.test(text.slice(e, f.start))) || (f.end <= s && /^[^,;.!?\n()—]{0,30}$/.test(text.slice(f.end, s))))
        if (near) flags.push({ ...placeFlag({ ...c, rank: 2 }, s, e), severity: 'medium', why: LONG_SITE_WHY })
      }
    }
  }

  // A town right after a flagged site ("the Cherwell, Oxford", "Hawk Mountain Sanctuary near Kempton") says where the site is:
  // it is its own flag with its own reason, linked to the site so the rewrite cuts both at once and leaves no "…, Oxford" behind.
  const towns: Flag[] = []
  for (const f of flags) {
    if ((f.reason !== 'named-place' && f.reason !== 'named-feature') || SETTLEMENT.test(f.kind ?? '') || f.why === RIVER_TOWN_WHY) continue
    const t = text.slice(f.end).match(TOWN_AFTER)
    const town = t && townPrefix(t[1], settlementKeys, adminKeys)
    if (!town) continue
    const s = f.end + t![0].length - t![1].length, e = s + town.length
    const c = cands.find(x => x.rank < 2 && x.key === norm(town)) ?? cands.find(x => x.key === norm(town))
    f.link = true
    // the town closes the place phrase: what follows it ("…Preserve, Las Vegas eating his favourite food") is about the photo
    const cue = t![0].replace(t![1], '').replace(/[\s,]+/g, ' ').trim().toLowerCase()
    towns.push({ ...(c ? placeFlag(c, s, e) : { start: s, end: e, text: town, reason: 'near-place' as Reason, severity: 'high' as const, ...(cue ? { cue } : {}) }), why: TOWN_WITH_SITE_WHY, keepAfter: true })
  }
  flags.push(...towns)

  // a person's name in a credit ("photo by Jane Woods") is not a place, whatever it ends in
  // "Ben Lomond spineflower": a place name inside the species' own common name is not a place
  const spSpans: Array<[number, number]> = (inp.species ?? []).filter(s => /\s/.test(s.trim())).flatMap(s =>
    [...text.matchAll(new RegExp(escapeRe(s.trim()).replace(/\s+/g, '\\s+'), 'gi'))].map(m => [m.index!, m.index! + m[0].length] as [number, number]))
  // A plant's or an animal's name ("Oconee Bell", "Gopher Tortoise", "Sarracenia alata") is not a place, unless a mapped place inside
  // the square carries it ("Pitcher Plant" with the Pitcher Plant Trail 110 m away): then the map wins and the name is flagged
  const living: LivingName[] = []
  const mapWins: Flag[] = []
  for (const n of findLivingNames(text)) {
    const said = text.slice(n.start, n.end)
    // only a name of two or more words ("Pine", "Bear", "Orange" are in too many place names), and only when the mapped place is
    // near where the photo was taken: a Pitcher Plant Trail 4 km off says nothing about the pitcher plants here
    const p = n.words > 1 ? mappedLiving(n.key, places, cell, lat, lon) : null
    if (!p) { living.push(n); continue }
    if (overlaps(flags, n.start, n.end)) continue
    const d = km(lat, lon, p.lat, p.lon)
    mapWins.push({ start: n.start, end: n.end, text: said, reason: 'named-place', source: p.source, kind: p.kind, at: [p.lat, p.lon], km: Math.round(d * 10) / 10, severity: 'high',
      why: `a plant or animal name that is also a place on the map here (${p.name}, ${d < 1 ? Math.round(d * 1000) + ' m' : Math.round(d * 10) / 10 + ' km'} away)` })
  }
  // a place name inside a living thing's name ("Laguna Beach liveforever", "Tiburon mariposa lily"), or a feature word that is the start
  // of one ("Adult Wood turtle", "USFWS Swamp pink"), is the name of the plant or the animal, as with the photo's own species above
  // When the caption also names the place on its own ("Tiburon mariposa lily … on Ring Mountain in Tiburon"), every mention goes.
  const inLiving0 = (f: Flag) => living.some(n => (f.start >= n.start && f.end <= n.end) || (f.start < n.start && f.end > n.start && f.end < n.end))
  const onItsOwn = new Set(flags.filter(f => !inLiving0(f)).map(f => norm(f.text)))
  const inLiving = (f: Flag) => inLiving0(f) && !onItsOwn.has(norm(f.text))
  const merged = mergeFlags(text, [...flags.filter(f => !credits.some(([a, b]) => f.start >= a && f.start < b) && !spSpans.some(([a, b]) => f.start >= a && f.end <= b) && !inLiving(f)), ...mapWins])
  return { flags: merged, hints: findHints(text, merged, { credits, spSpans, speciesWords, admin, known: new Set(cands.map(c => c.key)), isCoarseKnown, living }) }
}

// Feature words a mapped place adds to a living thing's name: "Pitcher Plant Trail", "Trillium Loop", "Gopher Tortoise Nature Trail"
const LIVING_PLACE_TAIL = /(?:\s+(?:trail|trails|trailhead|loop|path|nature|walk|boardwalk|lake|pond|pool|creek|branch|brook|run|spring|springs|road|rd|lane|ln|drive|dr|street|st|avenue|ave|way|hollow|holler|ridge|knob|bald|cove|glade|meadow|meadows|bog|fen|swamp|marsh|island|point|mountain|mtn|hill|preserve|park|falls|gap|bay|beach|camp|campground|area|overlook|grove|wood|woods|savanna|savannah|prairie|flat|flats|garden|gardens|habitat|unit|tract))+$/
const LIVING_PLACE_KM = 2
const livingPlaces = new WeakMap<Place[], Map<string, Map<string, Place[]>>>()
/** A place inside the photo's square, within 2 km of the photo, whose name is the living thing's name, alone or with feature words;
 *  the nearest one. A trail or a stream is mapped as pieces: the distance is to the nearest piece. */
function mappedLiving(key: string, places: Place[], cell: Cell, lat: number, lon: number): Place | null {
  let byCell = livingPlaces.get(places)
  if (!byCell) livingPlaces.set(places, byCell = new Map())
  let idx = byCell.get(cell.id)
  if (!idx) {
    idx = new Map()
    for (const p of places) {
      if (p.lat < cell.south || p.lat > cell.north || p.lon < cell.west || p.lon > cell.east) continue
      const full = nameKey(p.name).replace(/^the /, '')
      for (const k of new Set([full, full.replace(LIVING_PLACE_TAIL, '')])) if (k) idx.set(k, [...(idx.get(k) ?? []), p])
    }
    byCell.set(cell.id, idx)
  }
  const hits = variants(key).flatMap(v => idx!.get(v) ?? []).filter(p => km(lat, lon, p.lat, p.lon) <= LIVING_PLACE_KM)
  if (!hits.length) return null
  return hits.reduce((a, b) => km(lat, lon, a.lat, a.lon) <= km(lat, lon, b.lat, b.lon) ? a : b)
}

/** Flags for a caption: what gives the spot away. */
export function scanCaption(inp: ScanInput): Flag[] { return scanCaptionFull(inp).flags }

const US_STATE_NAMES = new Set('alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada ohio oklahoma oregon pennsylvania tennessee texas utah vermont virginia washington wisconsin wyoming'.split(' ')
  .concat(['new hampshire', 'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'rhode island', 'south carolina', 'south dakota', 'west virginia',
    'united states', 'usa', 'u.s.', 'us', 'canada', 'mexico', 'england', 'scotland', 'wales', 'ireland', 'northern ireland', 'united kingdom', 'uk', 'britain', 'great britain', 'europe', 'north america', 'new england', 'pacific northwest', 'midwest', 'appalachia']))
const HINT_PREP = new RegExp(String.raw`(?<![\p{L}])(?:past|near|by|at|behind|below|above|beyond|beside)\s+(?:the\s+)?(${WORD}(?:[ \t]+(?:${WORD}|of|de|du|la|von|van))*)`, 'gu')
const HINT_LOWER = /(?<![\p{L}])(?:past|near|by|at|behind|below|above|beyond|beside)\s+(the\s+(?:[\p{Ll}'’-]+\s+){0,2}(?:cabin|hut|shelter|lodge|chapel|church|mill|bridge|dam|cemetery|graveyard|tower|fire tower|barn|schoolhouse|homestead|lighthouse|quarry|mine|waterfall|falls|ranger station|homeplace))(?![\p{L}])/gu
const HINT_CAPS = new RegExp(String.raw`(?<![\p{L}\p{N}'’])(${WORD}(?:[ \t]+(?:${WORD}|of|de|du|la|von|van))*[ \t]+${WORD})`, 'gu')
const SENTENCE_START = /^(?:Maybe|Perhaps|Does|Did|Do|Is|Are|Was|Were|Lots|Glad|Tagged|Looks|Look|Saw|Seen|Spotted|Noticed|Growing|Probably|Possibly|Could|Might|Not|No|Yes|Only|Many|Most|All|Both|Each|Every|Some|Several|Thanks|Thank|Please|Note|NOTE|Also|Very|Another|Second|Third|First|Last|Same|Huge|Large|Small|Tiny|Big|Little|Old|New|Young|Male|Female|Pale|Dark|Light)$/
const HINT_NOT_PLACE = /^(?:Palm|Palms|Plant|Plants|Cherry|Peanut|Ear|Ears|Tresses|Warrior|Hairstreak|Grasshopper|Plum|Plums|Beebalm|Clarkia|Douglassia|Orchid|Orchids|Lily|Lilies|Fern|Ferns|Oak|Oaks|Pine|Pines|Maple|Aster|Violet|Violets|Flowers?|Moth|Butterfly|Bee|Bees|Beetle|Fly|Wasp|Ant|Spider|Bird|Warbler|Sparrow|Hawk|Owl|Snake|Frog|Toad|Turtle|Lizard|Rush|Sedge|Grass|Cactus|Cacti|Cholla|Yucca|Agave|Sage|Mint|Thistle|Milkweed|Trillium|Sundew|Pitcher|Pitcherplant|Slipper|Slippers|Ladyslipper|Bloodroot|Ginseng|Goldenseal|Laurel|Rhododendron|Azalea|Manzanita|Willow|Birch|Cedar|Juniper|Spruce|Fir|Hemlock|Cypress|Magnolia|Holly|Dogwood|Redbud|Berry|Berries|Vine|Weed|Wort|Root|Bush|Shrub|Tree|Trees|Fungus|Mushroom|Lichen|Moss|Program|Project|Herbarium|Flora|Formation|Group|Society|Survey|Fire|Guide|Board|Station|Albian|Miocene|Oligocene|Eocene|Pliocene|Pleistocene|Cretaceous|Jurassic|Know|Iphone|iPhone|PDT|PST|EST|EDT|CST|CDT|MST|MDT)$/
interface HintCtx { credits: Array<[number, number]>; spSpans: Array<[number, number]>; speciesWords: Set<string>; admin: Admin; known: Set<string>; isCoarseKnown: (p: string) => boolean; living: LivingName[] }
/** Names that no rule flagged and no map knows: any run of two or more capitalised words, and any name or "the … cabin" after
 *  past, near, by, at, behind, below or above. A place the maps do not have is still a place. */
function findHints(text: string, flags: Flag[], x: HintCtx): Hint[] {
  const out: Hint[] = []
  const taken = (s: number, e: number) => overlaps(flags, s, e) || out.some(h => s < h.end && e > h.start) ||
    x.credits.some(([a, b]) => s < b && e > a) || x.spSpans.some(([a, b]) => s >= a && e <= b)
  const add = (s: number, phrase: string, single: boolean) => {
    // one name per piece: a sentence end or a line break ends it
    const p = pieces(phrase)[0]
    if (!p) return
    phrase = phrase.slice(0, p[1]).replace(/[.,;:'’]+$/, '').replace(/(?:[ \t]+(?:of|de|du|la|von|van))+$/, '')
    let words = phrase.split(/[ \t]+/)
    // leading stop words ("The", "In", months) and a sentence's first ordinary word ("Lovely Rich Mountain") are not the name
    while (words.length && (STOP_CAPS.has(words[0].replace(/[.,]/g, '')) || FAMILY.test(words[0]) || (COVERED_WORDS.has(norm(words[0])) || /ly$/.test(words[0]) || SENTENCE_START.test(words[0])) && /(?:^|[.!?\n…]\s*["“]?)$/.test(text.slice(0, s)))) {
      s += words[0].length; phrase = phrase.slice(words[0].length); s += phrase.length - phrase.trimStart().length; phrase = phrase.trimStart(); words = words.slice(1)
    }
    if (!words.length || (!single && words.length < 2)) return
    const e = s + phrase.length
    const plain = (w: string) => { const n = norm(w.replace(/[.,'’]+$/, '').replace(/['’]s$/, '')); return STOP_CAPS.has(w) || COMMON.has(n) || COVERED_WORDS.has(n) || x.speciesWords.has(n) || MONTH_NAME.test(w) || /^(?:of|de|du|la|von|van)$/.test(w) }
    while (words.length && /^(?:of|de|du|la|von|van)$/.test(words[0])) { s += words[0].length; phrase = phrase.slice(words[0].length); s += phrase.length - phrase.trimStart().length; phrase = phrase.trimStart(); words = words.slice(1) }
    if (!words.length) return
    while (words.length > 1 && /^(?:I|I'm|I’m|I've|I’ve)$/.test(words[words.length - 1])) { words.pop(); phrase = phrase.slice(0, phrase.lastIndexOf(' ')).trimEnd() }
    if (words.every(plain)) return
    // a plant's or an animal's name: what is left once the names of living things are taken out is all ordinary words
    if (x.living.some(n => n.start < s + phrase.length && n.end > s)) {
      let rest = phrase
      for (const n of x.living) if (n.start < s + phrase.length && n.end > s) { const a = Math.max(0, n.start - s), b = Math.min(phrase.length, n.end - s); rest = rest.slice(0, a) + ' '.repeat(b - a) + rest.slice(b) }
      const left = rest.split(/[ \t]+/).map(w => w.replace(/[.,;:'’]+$/g, '')).filter(Boolean)
      // "Oconee Bell Trail" is still a trail
      if (left.every(plain) && !left.some(w => LIVING_PLACE_TAIL.test(' ' + w.toLowerCase()))) return
    }
    // initials and short codes ("W. Blum", "Flag Z", "OBB Board", "S Fla"), living things ("Royal Palm", "Indian Warrior",
    // "Great Purple Hairstreak") and books, programs and rock formations are not places
    if (!single && words.some(w => /^\p{Lu}\.?$/u.test(w) || /^[A-Z]{2,4}[-.]?$/.test(w))) return
    if (!single && HINT_NOT_PLACE.test(words[words.length - 1].replace(/[.,'’]+$/, ''))) return
    if (!single && /^["“'‘]/.test(text.slice(s - 1, s))) return
    // a short all-capitals word is an abbreviation (GPS, ID, USA, NNR), not a name
    if (words.length === 1 && /^[A-Z]{1,4}\.?$/.test(words[0])) return
    const k = norm(phrase)
    if (x.known.has(k) || x.known.has(k.replace(/^the /, '')) || US_STATE_NAMES.has(k) || isCoarseName(phrase, x.admin) || x.isCoarseKnown(phrase) || COARSE_NEXT.test(text.slice(e))) return
    if (taken(s, e)) return
    out.push({ start: s, end: e, text: phrase })
  }
  for (const m of text.matchAll(HINT_PREP)) add(m.index! + m[0].length - m[1].length, m[1], true)
  for (const m of text.matchAll(HINT_LOWER)) { const s = m.index! + m[0].length - m[1].length; if (!taken(s, s + m[1].length)) out.push({ start: s, end: s + m[1].length, text: m[1] }) }
  for (const m of text.matchAll(HINT_CAPS)) add(m.index!, m[1], false)
  return out.sort((a, b) => a.start - b.start)
}

// A name that goes on into a longer one: up to two more capitalised words, then a feature or institution noun
// ("Sudbury River", "Framingham State University"). A species name or a credit after the place is left alone.
const TAIL_NOUNS = ['River', 'University', 'College', 'Library', 'Museum', 'Station', 'Center', 'Centre', 'Airport', 'Hospital', 'Campus', ...FEATURE_AFTER.filter(w => !/^(Wood|Woods|Common|Down|Downs|Head|Key|Branch|Fork|Rain|Run|Spring|Moss|Rock|Bald|Down)$/.test(w))]
const CAPS_TAIL = new RegExp(`^(?:[ \\t]+${WORD}){0,2}?[ \\t]+(?:${TAIL_NOUNS.sort((a, b) => b.length - a.length).map(escapeRe).join('|')})\\b`, 'u')

// A lower-case site word after a mapped name: "the Nason Creek campground", "Bear Lake trailhead", "Hop Brook picnic area"
const SITE_WORDS = 'campground|campsite|camp ground|trailhead|trail head|picnic area|picnic ground|picnic site|day[- ]use area|parking area|parking lot|car park|boat ramp|boat launch|overlook|lookout|preserve|reserve|sanctuary|refuge|natural area|wildlife area|boardwalk|bridge|dam|falls|cabin|shelter|lodge|visitor cent(?:er|re)'
const SITE_TAIL = new RegExp(`^[ \\t]+(?:${SITE_WORDS})(?![\\p{L}])`, 'u')
const SITE_NOUN = new RegExp(`(?:${SITE_WORDS}|${['Recreation Area', 'Recreation Ground', 'Day Use Area', 'Campground', 'Trailhead', 'Preserve', 'Nature Preserve', 'Reserve', 'Nature Reserve', 'Sanctuary', 'Refuge', 'Natural Area', 'Wildlife Area', 'Wildlife Management Area', 'Conservation Area', 'State Park', 'Park', 'Overlook', 'Lookout', 'Bog', 'Fen', 'Marsh', 'Swamp', 'Trail', 'Pond', 'Lake', 'Spring', 'Springs', 'Falls', 'Meadow', 'Meadows', 'Barrens', 'Glade', 'Glades', 'Quarry', 'Farm', 'Ranch', 'Station', 'Museum', 'Airport', 'Center', 'Centre', 'University', 'College', 'NNR', 'LNR', 'SSSI', 'NWR', 'WMA', 'SNA'].map(escapeRe).join('|')})$`, 'iu')
/** The site word a name's tail ends in ("campground", "Preserve"), lower case; null when the tail is not a site word. */
function tailSiteWord(tail: string): string | null {
  const m = tail.trim().match(SITE_NOUN)
  return m ? m[0].toLowerCase().replace(/\s+/g, ' ') : null
}
/** The place matched is already that kind of site ("Hop Brook" the stream before "Brook" never happens; a park before "Park"). */
function sameKindWord(kind: string, word: string): boolean {
  const k = kind.toLowerCase()
  return (/camp/.test(word) && /camp/.test(k)) || (/preserve|reserve|sanctuary|refuge|natural area|wildlife|conservation|nnr|lnr|sssi|nwr|wma|sna/.test(word) && /reserve|protected|national_park/.test(k)) ||
    (/park/.test(word) && /park/.test(k)) || (/trail/.test(word) && /path|footway|track|trail|route|hiking/.test(k)) || (/pond|lake/.test(word) && /water|lake|pond|reservoir/.test(k))
}
const siteWhy = (word: string) => `names a ${word}: one site, smaller than the square the public map shows`

// "about ten minutes from", "a short drive from", "2 km north of", "a mile outside", "half an hour from", "15 min drive from"
const NUM_W = String.raw`(?:\d+(?:[.,]\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|forty-five|fifty|a\s+few|a\s+couple(?:\s+of)?|several|half\s+a|a\s+half|a\s+quarter(?:\s+of\s+a)?|quarter\s+of\s+a|\d+(?:[.,]\d+)?\s*(?:-|to|or)\s*\d+(?:[.,]\d+)?)`
const UNIT = String.raw`(?:km|kms|kilomet(?:er|re)s?|klicks?|mi|miles?|m|met(?:er|re)s?|yards?|yds?|ft|feet|minutes?|mins?|min\.?)`
const MODE = String.raw`(?:['’]?s?[\s-]*(?:walk|walking|drive|driving|hike|hiking|ride|bike\s+ride|paddle|stroll|by\s+car|on\s+foot))?`
const DIST_PHRASE = String.raw`(?:(?:just|about|around|roughly|approximately|approx\.?|some|only|maybe|less\s+than|under|nearly|almost|~)\s*)?(?:${NUM_W}[\s-]*${UNIT}${MODE}|(?:a|one)\s+mile${MODE}|half\s+an\s+hour${MODE}|a\s+half[\s-]hour${MODE}|a\s+(?:short|quick|little|brief|easy|nice|few\s+minutes['’]?)\s+(?:walk|drive|hike|ride|way|distance|paddle|bike\s+ride|stroll)|a\s+stone['’]?s\s+throw|minutes)`
const DIST_DIR = String.raw`(?:\s+(?:due\s+)?(?:north|south|east|west|north-?east|north-?west|south-?east|south-?west|northeast|northwest|southeast|southwest|[NSEW]|NE|NW|SE|SW|NNE|NNW|ENE|ESE|SSE|SSW|WSW|WNW|upstream|downstream|uphill|downhill|up(?:-|\s)?river|down(?:-|\s)?river|inland|out|outside|away))?`
const DIST_FROM = new RegExp(String.raw`(?<![\p{L}\p{N}])(${DIST_PHRASE})${DIST_DIR}\s+(?:from|of|outside(?:\s+of)?|out\s+of|past|beyond|away\s+from|short\s+of|before|after|up\s+from|down\s+from|west\s+of|east\s+of|north\s+of|south\s+of)\s+(?:(?:the\s+)?(?:town|village|city|centre|center)\s+of\s+|downtown\s+|central\s+|the\s+(?:(?:old|historic|main|big|little|upper|lower|new)\s+)?)?((?:${WORD})(?:[ \t]+${WORD}){0,3})`, 'giu')
const MONTH_NAME = /^(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?$/
const LONG_SITE_WHY = 'a trail or river longer than the square, named with a site on it, narrows the search to that stretch'
const LINEAR = /^(?:path|footway|track|trail|route|hiking|bridleway|cycleway|river|stream|canal)$/
const TOWN_WITH_SITE_WHY = 'names the town by the site, which says which one it is and where'
const RIVER_TOWN_WHY = 'a river or lake named with the town on it narrows the search to a few km of shore'
export const DIST_WHY = 'a distance from a named place narrows the search to a few km'
const WORD_NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, fifty: 50 }
/** A distance small enough to narrow a search: up to an hour away, 30 km or 20 miles; any distance in metres, yards or feet. */
function distSmall(phrase: string): boolean {
  const p = phrase.toLowerCase().replace(/^(?:just|about|around|roughly|approximately|approx\.?|some|only|maybe|less\s+than|under|nearly|almost|~)\s*/, '')
  const m = p.match(/^(\d+(?:[.,]\d+)?|[a-z-]+)(?:\s*(?:-|to|or)\s*(\d+(?:[.,]\d+)?))?[\s-]*(km|kms|kilomet|klick|mi|mile|minute|mins?\b|min\.?)/)
  if (!m) return true
  const n = m[2] ? parseFloat(m[2].replace(',', '.')) : /^\d/.test(m[1]) ? parseFloat(m[1].replace(',', '.')) : WORD_NUM[m[1]] ?? 3
  const u = m[3]
  return u.startsWith('k') ? n <= 30 : u.startsWith('mi') && !u.startsWith('min') ? n <= 20 : n <= 60
}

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
      out[out.length - 1] = { ...best, start: prev.start, end, text: text.slice(prev.start, end), severity: prev.severity === 'high' || f.severity === 'high' ? 'high' : 'medium',
        // a distance from the place says more than the place alone
        ...(prev.why === DIST_WHY || f.why === DIST_WHY ? { why: DIST_WHY } : {}),
        keepAfter: f.end > prev.end ? f.keepAfter : f.end < prev.end ? prev.keepAfter : f.keepAfter || prev.keepAfter,
        link: f.end > prev.end ? f.link : f.end < prev.end ? prev.link : f.link || prev.link }
      if (!out[out.length - 1].keepAfter) delete out[out.length - 1].keepAfter
      if (!out[out.length - 1].link) delete out[out.length - 1].link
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
const PREP = /^(?:@|b\/w?|btwn|betw|abv|frm|nr|of|to|toward|towards|past|via|from|into|onto|up|down|across|through|beyond|between|near|by|at|on|in|off|along|around|round|above|below|under|beneath|behind|beside|outside|inside|opposite|within|over|von|vom|zum|zur|nach|bei|beim|im|am|an|auf|hinter|neben|vor|über|unter|oberhalb|unterhalb|entlang|nahe|zwischen|gegenüber|bis|de|du|des|d'|près|vers|sur|sous|au|aux|dans|au-dessus|au-dessous|en-dessous|au-delà|derrière|devant|le\s+long|à|côté|face|en|cerca|junto|al|del|por|hacia|desde|hasta|entre|tras|detrás|frente|sobre|bajo|pasando|presso|vicino|sopra|sotto|lungo|nel|nella|nello|nei|negli|nelle|alla|allo|ai|agli|alle|al|dal|dalla|dallo|dai|dagli|dalle|sul|sulla|sullo|sui|sugli|sulle|della|dello|dei|degli|delle|verso|tra|fra|perto|ao|aos|à|às|na|nas|no|nos|da|das|do|dos|em|pela|pelo|pelas|pelos|junto|sob|até|após|ante|dentro|fuera|cerca|bei|ab|aus|durch|gegen|ohne|um|in|im|ins|vers|chez|parmi|outre|en|dans|entre|sur|sous|depuis|par|pour|avec|del|dello|nach|nahe)$/i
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

const OWNED_GAP = /^\s*(?:of|at)\s+(?:the\s+)?$/i
// "of": the noun is part of the place ("the outflow of", "the shore of"); "at": only a spot on the way there ("past the boat launch
// at"), not a description of where the plant grows ("under the firs at", "in the woods at" stay)
const OWNED = /(?:^|[\s,;])(?:(?:just|right)\s+)?(?:past|by|beyond|behind|near|at|off|along|across|below|above|beside|beneath|under|around|toward|towards|over|on|up|down)\s+(?:the|a|an)\s+[\p{Ll}'’-]+(?:\s+[\p{Ll}'’-]+){0,2}\s*$/u
const OWNED_AT = /(?:^|[\s,;])(?:(?:just|right)\s+)?(?:past|by|beyond|behind|near|off|beside|across|toward|towards)\s+(?:the|a|an)\s+[\p{Ll}'’-]+(?:\s+[\p{Ll}'’-]+){0,2}\s*$/u

// A habitat a plant grows in, owned by the place only by "of": "on the shore of", "along the banks of", "in the bogs of".
const HABITAT_OWNED = /(?:^|[\s,;])(?:on|along|at|in|around|by|beside|near|above|below|over|across)\s+(?:the|a|an)\s+(?:(?:north|south|east|west|northern|southern|eastern|western|upper|lower|wet|sandy|rocky|boggy|marshy|muddy|grassy|open)\s+)?(?:shore|shores|shoreline|edge|edges|bank|banks|margin|margins|slope|slopes|flanks|floodplain|bogs|marshes|swamps|wetlands|woods|forests|meadows|fields|dunes|barrens|pine barrens|hills|hillsides)\s*$/i

// What follows a place in its clause is about the place ("…Recreation Area beach", "…parking lot in Framingham") unless it goes
// on about the find: a verb or a participle ("…were in full bloom", "…growing in wet sand"), or "with", "among". Then only the
// place phrase goes and the rest of the clause stays. A lower-case noun or two between the place and that word belonged to the
// place ("the Mud Lake boardwalk, covered in…" is cut at the comma anyway; "the Mud Lake bog growing…" keeps "growing…").
const KEEP_MARK = /^(?:is|are|was|were|has|have|had|grow|grows|grew|growing|bloom|blooms|bloomed|blooming|flower|flowers|flowered|flowering|fruiting|budding|covered|covering|carpeting|carpeted|dotted|dotting|scattered|thriving|sprouting|emerging|nesting|feeding|foraging|basking|perched|sitting|hiding|climbing|looked|looks|look|seemed|seem|still|just\s+(?:coming|starting|opening|beginning)|coming\s+up|in\s+(?:full\s+|peak\s+)?(?:bloom|flower|fruit|seed|bud)|with|among|amongst|amid|amidst|alongside\s+(?:the\s+)?\p{Ll}+(?:s|es)\b|together\s+with|next\s+to\s+(?:the\s+)?\p{Ll}+(?:s|es)\b)(?![\p{L}])/iu
const KEEP_GAP_WORD = /^\p{Ll}[\p{Ll}'’-]*$/u
function keepFrom(text: string, from: number, end: number, nextFlag: number): number {
  const stop = Math.min(end, nextFlag)
  const words = [...text.slice(from, stop).matchAll(/\S+/g)]
  for (let k = 0; k < words.length && k <= 3; k++) {
    const w = words[k], at = from + w.index!
    if (KEEP_MARK.test(text.slice(at, stop))) return at - (/\s/.test(text[at - 1] ?? '') ? 1 : 0)
    // only lower-case nouns of the place may stand between it and the kept words: a preposition starts another place phrase
    if (!KEEP_GAP_WORD.test(w[0]) || PREP.test(w[0]) || ART.test(w[0]) || REL.test(w[0])) break
  }
  return end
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

const STATE_OF_CODE = new Map<string, string>('AL:Alabama,AK:Alaska,AZ:Arizona,AR:Arkansas,CA:California,CO:Colorado,CT:Connecticut,DE:Delaware,FL:Florida,GA:Georgia,IL:Illinois,IA:Iowa,KS:Kansas,KY:Kentucky,LA:Louisiana,MD:Maryland,MA:Massachusetts,MI:Michigan,MN:Minnesota,MS:Mississippi,MO:Missouri,MT:Montana,NE:Nebraska,NV:Nevada,NH:New Hampshire,NJ:New Jersey,NM:New Mexico,NY:New York,NC:North Carolina,ND:North Dakota,OH:Ohio,PA:Pennsylvania,RI:Rhode Island,SC:South Carolina,SD:South Dakota,TN:Tennessee,TX:Texas,UT:Utah,VT:Vermont,VA:Virginia,WA:Washington,WV:West Virginia,WI:Wisconsin,WY:Wyoming,DC:District of Columbia'.split(',').map(p => p.split(':') as [string, string]))

/** Of the given area names, those the caption names in its own words: outside every flagged name ("University of Mississippi
 * Field Station" does not name Mississippi), as a whole word, or for a US state its postal code (", NC"). Searched inside the
 * public square, an area name finds what is named after the area there ("Georgia's Living Wetlands" at a nature centre), so
 * the rewrite adds back only the area names the photographer wrote. */
function ownAreaNames(text: string, flags: Flag[], names: string[]): string[] {
  let t = text
  for (const f of flags) t = t.slice(0, f.start) + ' '.repeat(Math.max(0, f.end - f.start)) + t.slice(f.end)
  const codes = new Set([...t.matchAll(new RegExp(`(?<![\\p{L}])(?:${US_STATES}|DC)(?![\\p{L}])`, 'gu'))].map(m => STATE_OF_CODE.get(m[0])))
  const named = statesNamed(t, names)
  return names.filter(n => named.includes(n) || codes.has(n))
}

const STATE_CODE_AFTER = new RegExp(`^,[ \\t]*(?:${US_STATES})\\b\\.?(?=[ \\t]*(?:[.,;!?)\\n]|$))`)

/** Of the given states, those the text names as a whole word ("West Virginia" does not name Virginia). */
function statesNamed(text: string, states: string[]): string[] {
  let t = text
  const out: string[] = []
  for (const s of states.slice().sort((a, b) => b.length - a.length)) {
    // a whole word, and not the start of a longer name ("Maryland Avenue", "Delaware Water Gap")
    const re = new RegExp('(?<![\\p{L}])' + escapeRe(s).replace(/\s+/g, '\\s+') + '(?![\\p{L}])(?![ \\t]+(?!(?:USA|US|U\\.S\\.|United|January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)(?![\\p{L}]))\\p{Lu})', 'gu')
    if (re.test(t)) { out.push(s); t = t.replace(re, ' ') }
  }
  return states.filter(s => out.includes(s))
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "June 2026" from an ISO date or date-time; '' when there is none. */
function monthYear(when?: string): string {
  const m = when?.match(/^(\d{4})-(\d{2})/)
  return m && +m[2] >= 1 && +m[2] <= 12 ? MONTHS[+m[2] - 1] + ' ' + m[1] : ''
}

const MONTH_RE = '(?:' + MONTHS.map(m => m + '|' + m.slice(0, 3) + (m === 'September' ? '|Sept' : '')).join('|') + ')\\.?'
// a year on its own ("seen in 2026"), not a height or a count ("1950 m", "2000 ft", "1200 plants")
const YEAR_RE = '(?<![\\p{L}\\p{N}#])(?:1[89]|20)\\d\\d(?![\\p{L}\\p{N}])(?!\\s*(?:m|ft|feet|foot|metres?|meters?|km|mi|miles?|yards?|yds?|plants?|stems?|flowers?|steps)(?![\\p{L}]))'
const DATE_IN = new RegExp([
  YEAR_RE,
  '(?<![\\p{L}])' + MONTH_RE + '(?![\\p{L}])\\s+\\d{1,2}(?:st|nd|rd|th)?\\b', // "June 14", "Jun 3rd"
  '\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MONTH_RE + '(?![\\p{L}])', // "14 June", "3rd of Jun."
  '\\b\\d{1,4}[./-]\\d{1,2}[./-]\\d{2,4}\\b', // 6/14/26, 14.6.2026, 2026-06-14
].join('|'), 'u')
/** The text already says when: a date or a year in any form, or the very month of `when` ("in June"). Then the rewrite adds
 * no month of its own: a caption that ends ", June 2026." stays that way instead of ending "June 2026. June 2026." */
export function hasDate(text: string, when?: string): boolean {
  if (DATE_IN.test(text)) return true
  const m = when?.match(/^\d{4}-(\d{2})/)
  const name = m ? MONTHS[+m[1] - 1] : undefined
  return !!name && new RegExp('(?<![\\p{L}])(?:' + name + '|' + name.slice(0, 3) + '\\.?)(?![\\p{L}])', 'u').test(text)
}

/** Remove each flagged name with the rest of its clause (what follows a place name in the same clause is about the place:
 * "the Boiling Spring Lakes fire tower", "the Arden Valley Road lot"), and the little words before it ("just past the"),
 * then add the coarse area once, if the caption named it. */
export function rewrite(text: string, flags: Flag[], admin: Admin, cellId?: string, when?: string): string {
  if (!flags.length) return text
  let out = ''
  let last = 0, join = false
  const sorted = flags.slice().sort((a, b) => a.start - b.start)
  for (const [i, f] of sorted.entries()) {
    if (f.start < last) continue
    // a site linked to the town after it ("…Trail near Cades Cove"): the words between them go with both
    const linked = !!f.link && !!sorted[i + 1] && sorted[i + 1].start >= f.end
    if (!join) {
      const raw = text.slice(last, f.start)
      let head = trimLead(raw)
      // "near the old [Orton Plantation gate]" describes the place; "on the ridge, [a short drive from Hillsborough]" does not
      const gap = raw.slice(head.length)
      head = trimDangling(head, f.why !== DIST_WHY && !/[,;—]/.test(gap) && !/\b(?:in|at|on|near|by|from|along|off|of|to|past|around|round|behind|under|beside|above|below|inside|outside|opposite|im|am|an|bei)\b/i.test(gap))
      // "by the outflow of [Mud Lake]", "past the boat launch at [Pine Ridge Campground]": a lower-case noun that belonged to the place
      // goes with it, with its preposition, so the rewrite does not leave "by the outflow" pointing at nothing
      // (a habitat noun is about the plant, not the way there: "on the shore of [Lake Cochituate]" keeps "on the shore")
      if (OWNED_GAP.test(gap)) { const m = head.match(/^\s*of\b/i.test(gap) ? OWNED : OWNED_AT); if (m && !(/^\s*of\b/i.test(gap) && HABITAT_OWNED.test(m[0]))) head = head.slice(0, m.index! + (/^[,;]/.test(m[0]) ? 0 : m[0].length - m[0].trimStart().length)) }
      // a later clause or sentence left with only a word or two ("…in the fen, parked", "Delaware. Parked") goes with the place
      let cut = Math.max(head.lastIndexOf(','), head.lastIndexOf(';'), head.lastIndexOf('—')), keep = 0
      for (const m of head.matchAll(/[.!?](?=\s)/g)) if (m.index! > cut && !(head[m.index!] === '.' && ABBR.test(head.slice(Math.max(0, m.index! - 8), m.index!)))) { cut = m.index!; keep = 1 }
      if (cut >= 0 && head.slice(cut + 1).trim().split(/\s+/).filter(Boolean).length <= 2) head = head.slice(0, cut + keep)
      out += head
    }
    join = linked
    if (linked) { last = f.end; continue }
    last = f.keepAfter ? f.end : keepFrom(text, f.end, clauseEnd(text, f.end), sorted[i + 1]?.start ?? text.length)
    // a state code left alone after the place (", NC") goes with it; the area is added back below
    const code = text.slice(last).match(STATE_CODE_AFTER)
    if (code) last += code[0].length
  }
  out += text.slice(last)
  out = out.replace(/\s+([,.;:)])/g, '$1').replace(/\(\s*\)/g, '').replace(/([.;:!?])\s*[,;:]+/g, '$1').replace(/([.!?])(?:\s*\.)+/g, '$1')
    .replace(/([.!?])\s+([a-z])/g, (m, p: string, c: string, i: number) => p === '.' && ABBR.test(out.slice(Math.max(0, i - 8), i)) ? m : p + ' ' + c.toUpperCase())
    .replace(/([\p{L}\p{N})])\(/gu, '$1 (').replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ').replace(/^[\s,;:.-]+|[\s,;:-]+$/g, '').trim()
  // a distance left with nothing to measure from (", a short climb", ", a few steps") goes
  out = out.replace(/,\s*(?:(?:just|about|only|maybe|roughly)\s+)?(?:a\s+(?:short|quick|steep|long|little|easy)\s+(?:walk|climb|hike|drive|way|scramble|paddle|stroll)|(?:a\s+few|a\s+couple(?:\s+of)?|two|three|four)\s+(?:more\s+)?(?:steps|minutes|yards|feet|metres|meters|switchbacks|bends|turns|curves|hundred\s+(?:yards|feet|metres|meters))|(?:\S+\s+)?minutes?(?:'?\s*walk)?)\s*(?=[.!?]?\s*$)/i, '')
  if (/^[\s\p{P}]*$/u.test(out)) out = ''
  if (/^\p{Lu}/u.test(text.trimStart()) && /^\p{Ll}/u.test(out)) out = out[0].toUpperCase() + out.slice(1)
  // The county is read at the square's centre and the square can straddle counties, so only the state-level name is added,
  // and only an area name the caption itself had: an added one is a new search word ("New Hampshire" inside the square found
  // the spot in the search-box attack, eval/search).
  const own = ownAreaNames(text, flags, [...admin.names, ...(cellId ? US_MIXED.get(cellId) ?? [] : [])])
  let broad = admin.names.filter(n => !/\b(County|Parish|Borough|District|Kreis|Landkreis|Okres|Municipality)\b/i.test(n) && own.includes(n))
  // A cell that two or more states share: the state at its centre may not be the photo's, so the rewrite names the states that
  // cover it ("Delaware or Pennsylvania"), or the one of them the caption itself names.
  // (only with a US admin: the states come from the cell id, everything else from the admin this call is given)
  const states = cellId && admin.names.includes('United States') ? US_MIXED.get(cellId) : undefined
  if (states) {
    broad = broad.filter(n => !US_BIG.has(n) && !states.includes(n))
    const st = states.filter(s => own.includes(s))
    if (st.length) broad = [st.length === 1 ? st[0] : st.slice(0, -1).join(', ') + ' or ' + st[st.length - 1], ...broad]
  }
  // The area the caption named is added back the way a person would write it, as its own short line at the end: "Calypso orchids. Washington, June 2026."
  // "United States" alone says nothing a reader needs.
  if (broad.length > 1) broad = broad.filter(n => n !== 'United States')
  if (broad.length === 1 && broad[0] === 'United States') broad = []
  const area = broad.slice(0, 2).join(', ')
  const bare = !out
  // the month is added once, and only when what is left of the caption does not already say when
  const month = hasDate(out, when) ? '' : monthYear(when)
  if ((area && ![...admin.names, ...(states ?? [])].some(n => norm(out).includes(norm(n)))) || (!area && month)) {
    const line = [area, month].filter(Boolean).join(', ')
    out = !out ? line : `${/[.!?]["'”’)]*$/.test(out) ? out : out + '.'} ${line}.`
  }
  // the caption ended a sentence, so the rewrite does too (a flag can take the last full stop with it: "Goring.")
  if (out && !bare && /[.!?]["'”’)]*\s*$/.test(text) && !/[.!?]["'”’)]*$/.test(out)) out += '.'
  return out
}