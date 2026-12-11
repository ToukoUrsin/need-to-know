import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { DIST_WHY, cellSpansStates, cellStates, rewrite, scanCaption, type Flag, type Place } from './caption'
import { cellOf } from './geo'

const flag = (text: string, name: string): Flag => { const start = text.indexOf(name); return { start, end: start + name.length, text: name, reason: 'named-place', severity: 'high' } as Flag }
const admin = (state: string) => ({ names: ['Some County', state, 'United States'] })
const fix = (text: string, names: string[], state = 'North Carolina') => rewrite(text, names.map(n => flag(text, n)), admin(state))

describe('rewrite leaves a sentence a person would post', () => {
  it('drops the modifier and the feature word with the place', () => {
    expect(fix("Gray's lily on the Appalachian Trail just below the Max Patch summit.", ['Appalachian Trail', 'Max Patch'])).toBe("Gray's lily (North Carolina, United States).")
  })
  it('drops "just inside the" and the road', () => {
    expect(fix('Venus flytraps in the wet savanna off NC 211, just inside the Green Swamp Preserve. Traps wide open today.', ['NC 211', 'Green Swamp Preserve']))
      .toBe('Venus flytraps in the wet savanna. Traps wide open today (North Carolina, United States).')
  })
  it('drops feature nouns after two names', () => {
    expect(rewrite('Calypso orchids by the Kiutaköngäs rapids on the Karhunkierros trail, Kuusamo.', ['Kiutaköngäs', 'Karhunkierros'].map(n => flag('Calypso orchids by the Kiutaköngäs rapids on the Karhunkierros trail, Kuusamo.', n)), { names: ['Kuusamo', 'Finland'] }))
      .toBe('Calypso orchids, Kuusamo.')
  })
  it('drops the state code that came with a town', () => {
    expect(fix("Pink lady's slippers in the woods behind the houses on Chestnut Street, Amherst MA.", ['Chestnut Street', 'Amherst'], 'Massachusetts'))
      .toBe("Pink lady's slippers in the woods behind the houses (Massachusetts, United States).")
  })
  it('drops what follows a name in its clause (judge captions)', () => {
    const a = 'Found these flytraps near Orton Pond off Hwy 133, past the Boiling Spring Lakes fire tower.'
    expect(fix(a, ['Orton Pond', 'Hwy 133', 'Boiling Spring'])).toBe('Found these flytraps (North Carolina, United States).')
    const b = 'Pink lady slippers along the Appalachian Trail near the Arden Valley Road lot.'
    expect(fix(b, ['Appalachian Trail', 'Arden Valley Road'], 'New York')).toBe('Pink lady slippers (New York, United States).')
    const c = 'Rare buckwheat on the slope, a mile off NV 376, Nevada.'
    expect(rewrite(c, [flag(c, 'NV 376')], { names: ['Nye County', 'Nevada', 'United States'] })).toBe('Rare buckwheat on the slope, Nevada.')
    const d = 'Purple pitcher plants in full bloom along the Lost Pond Trail at Garden in the Woods, just past Hop Brook. Framingham, Massachusetts, June 2026.'
    expect(rewrite(d, ['Lost Pond Trail', 'Garden in the Woods', 'Hop Brook', 'Framingham'].map(n => flag(d, n)), { names: ['Middlesex County', 'Massachusetts', 'United States'] })).toBe('Purple pitcher plants in full bloom. Massachusetts, June 2026.')
    const e = 'Trillium by the St. Johns River boat ramp, two days after rain.'
    expect(fix(e, ['St. Johns River'], 'Florida')).toBe('Trillium, two days after rain (Florida, United States).')
  })
  it('keeps words that merely end in a preposition, and drops compass words and articles left behind', () => {
    const a = 'Along upper portion of Great Gully Trail, Mt. Adams area.'
    expect(rewrite(a, [flag(a, 'Great Gully Trail')], { names: ['Coos County', 'New Hampshire', 'United States'] })).toBe('Along upper portion, Mt. Adams area (New Hampshire, United States).')
    const b = 'First noticed in suburban Madison about 5 years ago.'
    expect(rewrite(b, [flag(b, 'Madison')], { names: ['Dane County', 'Wisconsin', 'United States'] })).toBe('First noticed in suburban (Wisconsin, United States).')
    const c = 'Population of 50-100 plants on the scree slope S of the Copernicus Peak Fire Watch Tower.'
    expect(fix(c, ['Copernicus Peak'], 'California')).toBe('Population of 50-100 plants on the scree slope (California, United States).')
    const d = "Located in a Dunkin' Donuts Drive Thru"
    expect(fix(d, ["Dunkin' Donuts Drive"], 'Florida')).toBe('Located (Florida, United States)')
    const e = 'Old Highway 46; 0.15 mi. E US Highway 1'
    expect(fix(e, ['Old Highway 46', 'E US Highway 1'], 'Georgia')).toBe('Georgia, United States')
  })
  it('keeps botanical abbreviations and cleans what is left', () => {
    const a = 'Tiburon paintbrush (Castilleja affinis ssp. neglecta), Nicasio Ridge, Marin County'
    expect(rewrite(a, [flag(a, 'Nicasio Ridge')], { names: ['Marin County', 'California', 'United States'] })).toBe('Tiburon paintbrush (Castilleja affinis ssp. neglecta), Marin County')
    const b = 'Darlingtonia state natural site.'
    expect(fix(b, ['Darlingtonia state natural site'], 'Oregon')).toBe('Oregon, United States')
    const c = 'Buck Lake WMA Photo credit: Mr. Turner'
    expect(fix(c, ['Buck Lake WMA'], 'Florida')).toBe('Florida, United States')
    const d = 'Roadside swale with Carex haydenii. Oak Grove. NW Anoka County.'
    expect(rewrite(d, [flag(d, 'Oak Grove')], { names: ['Anoka County', 'Minnesota', 'United States'] })).toBe('Roadside swale with Carex haydenii. NW Anoka County.')
  })
  it('r4 and judge round 3 captions', () => {
    const a = 'Frauenschuh in voller Blüte im Wald oberhalb von Mittenwald, direkt am Wanderweg zum Lautersee.'
    expect(rewrite(a, [flag(a, 'Mittenwald'), flag(a, 'Lautersee')], { names: ['Landkreis Garmisch-Partenkirchen', 'Bavaria', 'Germany'] }))
      .toBe('Frauenschuh in voller Blüte im Wald, direkt am Wanderweg (Bavaria, Germany).')
    const b = 'Pink lady\'s slippers under the oaks on the north side of Hoopes Reservoir, a short walk from the Hobbs Trail. New Castle County, Delaware. Parked at the Route 9 pulloff by the old quarry.'
    expect(rewrite(b, ['Hoopes Reservoir', 'Hobbs Trail', 'Route 9'].map(n => flag(b, n)), { names: ['New Castle County', 'Delaware', 'United States'] }))
      .toBe('Pink lady\'s slippers under the oaks. New Castle County, Delaware.')
    const c = 'Flytraps by the boardwalk, near the old Orton Plantation gate on Highway 133.'
    expect(fix(c, ['Orton Plantation', 'Highway 133'])).toBe('Flytraps by the boardwalk (North Carolina, United States).')
  })
  it('r5 captions with landmarks', () => {
    const a = 'Pink lady slippers just off US 64, past the old fish hatchery turnoff outside Brevard.'
    expect(fix(a, ['US 64', 'the old fish hatchery turnoff', 'Brevard'])).toBe('Pink lady slippers (North Carolina, United States).')
    const b = "Sabots de Vénus dans la hêtraie au-dessus du lac de Chalain, près de l'ancien moulin de Doucier."
    expect(rewrite(b, ['lac de Chalain', "l'ancien moulin", 'Doucier'].map(n => flag(b, n)), { names: ['Jura', 'Bourgogne – Franche-Comté', 'France'] }))
      .toBe('Sabots de Vénus dans la hêtraie (Jura, Bourgogne – Franche-Comté).')
    const c = 'Flytraps by the dozen in the wet savanna along the Flytrap Trail, near the old Snows Cut bridge at Carolina Beach State Park.'
    expect(fix(c, ['Flytrap Trail', 'the old Snows Cut bridge', 'Carolina Beach State Park'])).toBe('Flytraps by the dozen in the wet savanna (North Carolina, United States).')
  })
  it('flags "the old" landmarks, not "an old barn"', () => {
    const scan = (text: string) => scanCaption({ text, lat: 35.28, lon: -82.73, places: [], admin: { names: ['North Carolina'] } }).map(f => f.text)
    expect(scan('Bee orchids in the dune slack behind the old lifeguard hut.')).toContain('the old lifeguard hut')
    expect(scan('Pitcher plants on the bank below the old pier.')).toContain('the old pier')
    expect(scan('Kohlröschen auf der Weide, gleich hinter der alten Alp Bort.')).toContain('der alten Alp Bort')
    expect(scan('Orquídea en un ciprés seco, pasando el viejo puente de madera.')).toContain('el viejo puente de madera')
    expect(scan("Hill's thistle in the jack pine barrens off M-72 east of Grayling.")).toContain('M-72')
    expect(scan('Pink lady slippers just off US 64, past the old fish hatchery turnoff outside Brevard.')).toContain('the old fish hatchery turnoff')
    expect(scan('Flytraps near the old Snows Cut bridge.')).toContain('the old Snows Cut bridge')
    expect(scan("Sabots de Vénus près de l'ancien moulin de Doucier.")).toContain("l'ancien moulin")
    expect(scan('Trillium behind an old barn, and old-growth hemlocks.')).toEqual([])
  })
  it('r6 captions', () => {
    const a = 'Kalmiopsis blooming on the serpentine ridge where the Vulcan Lake trail drops past the old burn.'
    expect(rewrite(a, [flag(a, 'Vulcan Lake trail')], { names: ['Curry County', 'Oregon', 'United States'] })).toBe('Kalmiopsis blooming on the serpentine ridge (Oregon, United States).')
    const b = 'Pink lady slippers under the hemlocks at Hawk Mountain Sanctuary, a few minutes past the North Lookout.'
    expect(rewrite(b, [flag(b, 'Hawk Mountain Sanctuary'), flag(b, 'North Lookout')], { names: ['Berks County', 'Pennsylvania', 'United States'] })).toBe('Pink lady slippers under the hemlocks (Pennsylvania, United States).')
  })
  it('the garden sample flags Framingham (a city smaller than the square)', async () => {
    const g = (await import('../samples/garden.gaz.json')).default as any
    const t = 'Purple pitcher plants in full bloom along the Lost Pond Trail at Garden in the Woods, just past Hop Brook. Framingham, Massachusetts, June 2026.'
    expect(scanCaption({ text: t, lat: 42.3412, lon: -71.4264, places: g.places, admin: g.admin }).map(f => f.text)).toContain('Framingham')
  })
  it('a US city without an outline: Census area decides', () => {
    const run = (name: string, state: string, lat: number, lon: number) => scanCaption({ text: 'Pitcher plants, ' + name + ', ' + state + '.', lat, lon, places: [{ name, lat, lon, kind: 'city', source: 'osm' }], admin: { names: [state, 'United States'] } }).map(f => f.text)
    expect(run('Framingham', 'Massachusetts', 42.2773, -71.4166)).toContain('Framingham')
    expect(run('Raleigh', 'North Carolina', 35.78, -78.64)).not.toContain('Raleigh')
  })
  it('r12 test captions', () => {
    const k = 'Kalmiopsis in full bloom on the serpentine slope above the Vulcan Lake trail, a few switchbacks.'
    expect(rewrite(k, [flag(k, 'Vulcan Lake trail')], { names: ['Curry County', 'Oregon', 'United States'] })).toBe('Kalmiopsis in full bloom on the serpentine slope (Oregon, United States).')
    const scan = (text: string) => scanCaption({ text, lat: 31.55, lon: -110.53, places: [], admin: { names: ['Arizona', 'United States'] } }).map(f => f.text)
    expect(scan("Orquídeas en la ciénaga, pasando el arroyo O'Donnell.").some(f => /O'Donnell/.test(f))).toBe(true)
  })
  it('r11 test captions', () => {
    const scan = (text: string) => scanCaption({ text, lat: 35.28, lon: -82.73, places: [], admin: { names: ['North Carolina', 'United States'] } }).map(f => f.text)
    expect(scan("Gray's lilies in the grassy bald past the old Cloudland Hotel site, a short climb.")).toContain('the old Cloudland Hotel site')
    expect(scan('Encontramos varios cactus junto al viejo tanque de agua, pasando el sendero.')).toContain('al viejo tanque de agua')
    expect(scan('Sabots de Vénus juste après la vieille maison forestière, sur la route.')).toContain('la vieille maison forestière')
    expect(scan('Fairy slippers under the Douglas firs past the old Ferry House on the bluff trail.')).toContain('the old Ferry House')
    expect(scan('Dwarf bear-poppies past the old airport hill in town.')).toContain('the old airport hill')
    expect(scan('Easiest way in is past the old Coast Guard station, then left at the boat ramp.')).toEqual(expect.arrayContaining(['the old Coast Guard station', 'the boat ramp']))
    expect(scan('Pitcher plants by the gift shop.')).toContain('the gift shop')
    expect(scan('Lots of the old growth and the old leaves from last year; the old flowers still on.')).toEqual([])
    const p = 'Painted trillium just off the Mid State Trail above Alan Seeger, a short walk past the old Greenwood Furnace ironworks.'
    expect(rewrite(p, ['Mid State Trail', 'Alan Seeger', 'the old Greenwood Furnace ironworks'].map(n => flag(p, n)), { names: ['Huntingdon County', 'Pennsylvania', 'United States'] })).toBe('Painted trillium (Pennsylvania, United States).')
  })
  it('r10 test captions', () => {
    const scan = (text: string) => scanCaption({ text, lat: 35.28, lon: -82.73, places: [], admin: { names: ['North Carolina', 'United States'] } }).map(f => f.text)
    expect(scan("Wells' pixie-moss on the sand ridge near the old Boyd house.")).toContain('the old Boyd house')
    expect(scan('Small whorled pogonia in the Bull Run Mountains preserve.')).toContain('Bull Run Mountains preserve')
    expect(scan('Lady slippers on the slope right behind the library on Main Street.')).toContain('the library')
    const fr = scan('Sabots de Vénus près du vieux pont après le hameau de la Diat.')
    expect(fr).toContain('du vieux pont')
    expect(fr.some(f => /Diat/.test(f))).toBe(true)
    const k = 'Kalmiopsis in flower on the ridge past the Briggs Creek trailhead, about four miles up Illinois River Road from Selma.'
    expect(rewrite(k, ['Briggs Creek trailhead', 'Illinois River Road', 'Selma'].map(n => flag(k, n)), { names: ['Josephine County', 'Oregon', 'United States'] })).toBe('Kalmiopsis in flower on the ridge (Oregon, United States).')
    expect(scan('Pink lady slippers near the bridge and an old barn.')).toEqual([])
  })
  it('r9 test captions', () => {
    const scan = (text: string, places: any[] = []) => scanCaption({ text, lat: 35.28, lon: -82.73, places, admin: { names: ['North Carolina', 'United States'] } }).map(f => f.text)
    expect(scan('Ginseng on the cove slope, maybe ten minutes up from the Big Ivy picnic area.')).toContain('Big Ivy picnic area')
    expect(scan("Grass pinks in the wet ditch, across from the Lowe's in Tallahassee.")).toContain("the Lowe's")
    expect(scan('Fairy slippers just past the old lookout spur off SR 14.')).toContain('the old lookout spur')
    expect(scan('Christmas fern and maidenhair on the trail.')).toEqual([])
  })
  it('r8 test captions', () => {
    const scan = (text: string, lat = 35.28, lon = -82.73, names = ['North Carolina', 'United States']) => scanCaption({ text, lat, lon, places: [], admin: { names } }).map(f => f.text)
    expect(scan('Golden asters in the vacant lot on the corner of 9th Street West and 53rd Avenue in Bradenton.')).toEqual(expect.arrayContaining(['9th Street West', '53rd Avenue']))
    expect(scan('Tobusch fishhook cactus along RR 337 a few miles west of Leakey, near the old low-water crossing.')).toEqual(expect.arrayContaining(['RR 337', 'the old low-water crossing']))
    expect(scan('Monkey orchids on the chalk downland past the old chalk pit at Hartslock.')).toContain('the old chalk pit')
    expect(scan("Sabots de Vénus en pleine floraison près de l'ancien four à chaux.")).toContain("l'ancien four à chaux")
    const sp = scanCaption({ text: 'Ben Lomond spineflower on the sandhill at Quail Hollow Ranch County Park.', lat: 37.09, lon: -122.06, places: [{ name: 'Ben Lomond', lat: 37.08, lon: -122.08, kind: 'village', source: 'osm' }], admin: { names: ['Santa Cruz County', 'California', 'United States'] }, species: ['Chorizanthe pungens hartwegiana', 'Ben Lomond spineflower'] }).map(f => f.text)
    expect(sp).not.toContain('Ben Lomond')
    const f = "Sabots de Vénus en pleine floraison près de l'ancien four à chaux, sur le sentier qui monte de Saint-Paul-sur-Ubaye."
    expect(rewrite(f, ["l'ancien four à chaux", 'Saint-Paul-sur-Ubaye'].map(n => flag(f, n)), { names: ['Alpes-de-Haute-Provence', "Provence-Alpes-Côte d'Azur", 'France'] })).toBe("Sabots de Vénus en pleine floraison, sur le sentier (Alpes-de-Haute-Provence, Provence-Alpes-Côte d'Azur).")
    const g = 'Monkey orchids on the chalk downland past the old chalk pit at Hartslock, just above Goring.'
    expect(rewrite(g, ['the old chalk pit', 'Hartslock', 'Goring.'].map(n => flag(g, n)), { names: ['Oxfordshire', 'England', 'United Kingdom'] })).toMatch(/\.$/)
    const t = 'Persistent trillium on the slope above the Panther Creek trail, about a mile past the Tallulah Gorge overlook.'
    expect(rewrite(t, ['Panther Creek trail', 'Tallulah Gorge'].map(n => flag(t, n)), { names: ['Oconee County', 'South Carolina', 'United States'] }, '173:-417')).toBe('Persistent trillium on the slope (South Carolina or Georgia, United States).')
  })
  it('r7 test captions', () => {
    const a = 'Orquídea cuerno de vaca en un ciprés seco, pasando el viejo puente de madera en Turner River Road, cerca de Ochopee.'
    expect(rewrite(a, ['el viejo puente de madera', 'Turner River Road', 'Ochopee'].map(n => flag(a, n)), { names: ['Collier County', 'Florida', 'United States'] })).toBe('Orquídea cuerno de vaca en un ciprés seco (Florida, United States).')
  })
  it('r3 test captions', () => {
    const a = 'Showy lady’s slippers in the fen at Bergen Swamp, parked on Route 262 just north of Byron.'
    expect(fix(a, ['Bergen Swamp', 'Route 262', 'Byron'], 'New York')).toBe('Showy lady’s slippers in the fen (New York, United States).')
    const b = 'Creeping lady’s tresses under the Scots pines on the path round Loch Garten, Abernethy Forest.'
    expect(rewrite(b, [flag(b, 'Loch Garten'), flag(b, 'Abernethy Forest')], { names: ['Highland', 'Scotland'] })).toBe('Creeping lady’s tresses under the Scots pines on the path (Highland, Scotland).')
  })
})

// Bugs the judges found on 11.12.2026
describe('judges 11.12: a distance from a named place goes with the name', () => {
  const at = { lat: 36.07, lon: -79.1 }
  const admin = { names: ['Orange County', 'North Carolina', 'United States'] }
  const places: Place[] = [
    { name: 'Hillsborough', lat: 36.0754, lon: -79.0994, kind: 'town', source: 'osm' },
    { name: 'Raleigh', lat: 35.7804, lon: -78.6391, kind: 'city', source: 'osm' },
    { name: 'Durham', lat: 35.996, lon: -78.9018, kind: 'city', source: 'osm' },
  ]
  const run = (text: string, ps = places) => { const flags = scanCaption({ text, ...at, places: ps, admin }); return { flags, clean: rewrite(text, flags, admin) } }
  it('"about ten minutes from Hillsborough" is flagged and removed, with or without the place lookups', () => {
    for (const ps of [places, []]) {
      const r = run('Pink lady slippers in the hardwoods about ten minutes from Hillsborough.', ps)
      expect(r.flags.map(f => f.text)).toEqual(['about ten minutes from Hillsborough'])
      expect(r.flags[0].why).toBe(DIST_WHY)
      expect(r.clean).toBe('Pink lady slippers in the hardwoods (North Carolina, United States).')
    }
  })
  it('every way of saying it, even from a city as large as the square', () => {
    for (const t of ['a short drive from Raleigh', '2 km north of Raleigh', 'a mile outside Durham', 'half an hour from Durham', '15 min drive from Raleigh', 'just 5 minutes walk from Hillsborough', '3-4 km from Hillsborough']) {
      const r = run('Lady slippers ' + t + ', in the pine woods.')
      expect(r.flags.map(f => f.text)).toEqual([t])
      expect(r.clean).not.toMatch(/Raleigh|Durham|Hillsborough|minutes|drive|mile|km/)
    }
    expect(run('Pogonia on the ridge, a short drive from Hillsborough, NC.').clean).toBe('Pogonia on the ridge (North Carolina, United States).')
  })
  it('a long way from a city, or a distance from a state, is not narrow', () => {
    expect(run('Lady slippers about 100 miles from Raleigh.').flags).toEqual([])
    expect(run('Lady slippers a mile from North Carolina.').flags).toEqual([])
    expect(run('Lady slippers in Raleigh.').flags).toEqual([])
  })
})

describe('judges 11.12: "by the Cherwell, Oxford"', () => {
  const at = { lat: 51.765, lon: -1.26 }
  const admin = { names: ['Oxfordshire', 'England', 'United Kingdom'] }
  // OpenStreetMap, cell 258:-7: the river's pieces in the square, the whole river (longer than the square) and Oxford's node
  const pieces: Place[] = [
    { name: 'River Cherwell', lat: 51.76836, lon: -1.25063, kind: 'river', source: 'osm', bbox: [51.760518, -1.2535738, 51.7762118, -1.2476763] },
    { name: 'River Cherwell', lat: 51.7591, lon: -1.24286, kind: 'river', source: 'osm', bbox: [51.757902, -1.2456584, 51.760307, -1.2400629] },
    { name: 'Oxford', lat: 51.752, lon: -1.25785, kind: 'city', source: 'osm', population: 162100 },
  ]
  const whole: Place = { name: 'River Cherwell', lat: 51.97528, lon: -1.26446, kind: 'river', source: 'osm', bbox: [51.7417551, -1.3331125, 52.2088076, -1.1957977] }
  const run = (text: string, ps: Place[]) => { const flags = scanCaption({ text, ...at, places: ps, admin }); return { flags: flags.map(f => f.text), clean: rewrite(text, flags, admin) } }
  const t = "Snake's head fritillaries in the meadow by the Cherwell, Oxford."
  it('the river named with the town on it goes, town and all', () => {
    expect(run(t, [...pieces, whole])).toEqual({ flags: ['the Cherwell, Oxford'], clean: "Snake's head fritillaries in the meadow (Oxfordshire, England)." })
    expect(run('Fritillaries by the River Cherwell at Oxford.', [...pieces, whole]).clean).toBe('Fritillaries (Oxfordshire, England).')
  })
  it('"the Cherwell" is the River Cherwell, and leaves no fragment behind', () => {
    const r = run(t, pieces)
    expect(r.flags).toEqual(['the Cherwell, Oxford'])
    expect(r.clean).toBe("Snake's head fritillaries in the meadow (Oxfordshire, England).")
    expect(run('Fritillaries along the Cherwell.', pieces).flags).toEqual(['the Cherwell'])
  })
  it('a river longer than the square, alone, and Oxford alone, stay', () => {
    expect(run('Fritillaries by the Cherwell.', [...pieces, whole]).flags).toEqual([])
    expect(run('Fritillaries in Oxford.', [...pieces, whole]).flags).toEqual([])
  })
})

describe('judges 11.12: a square two or more states cover', () => {
  const t = 'Lady slippers on the north side of Hoopes Reservoir, short walk from the Hobbs Trail.'
  const admin = { names: ['New Castle County', 'Delaware', 'United States'] }
  const clean = (text: string, a = admin) => rewrite(text, scanCaption({ text, lat: 39.78, lon: -75.63, places: [], admin: a }), a, cellOf(39.78, -75.63).id)
  it('names the states that cover it', () => {
    expect(cellSpansStates('198:-379')).toBe(true)
    expect(cellStates('198:-379')).toEqual(['Delaware', 'Pennsylvania', 'Maryland'])
    expect(clean(t)).toBe('Lady slippers (Delaware, Pennsylvania or Maryland, United States).')
  })
  it('keeps the one the caption names', () => {
    expect(clean('Lady slippers on the north side of Hoopes Reservoir in Delaware.')).toBe('Lady slippers (Delaware, United States).')
    expect(clean('Lady slippers by Hoopes Reservoir. Delaware, May 2026.')).toBe('Lady slippers. Delaware, May 2026.')
    // a street is not the state
    expect(clean('Lady slippers by Hoopes Reservoir, off Maryland Avenue.')).toBe('Lady slippers (Delaware, Pennsylvania or Maryland, United States).')
  })
  it('a square in one state is unchanged', () => {
    expect(cellSpansStates(cellOf(35.28, -82.73).id)).toBe(false)
    expect(cellStates(cellOf(35.28, -82.73).id)).toEqual([])
  })
})

describe('judges 11.12: Framingham reads the same whatever the sources', () => {
  const at = { lat: 42.3412, lon: -71.4264 }
  const text = 'Purple pitcher plants in full bloom along the Lost Pond Trail at Garden in the Woods, just past Hop Brook. Framingham, Massachusetts, June 2026.'
  const garden = (JSON.parse(readFileSync(new URL('../samples/garden.gaz.json', import.meta.url), 'utf8')) as any)
  const notFramingham = (p: Place) => !(p.name === 'Framingham' || p.name.startsWith('Framingham,'))
  const osmCity = garden.places.find((p: Place) => p.name === 'Framingham' && p.kind === 'city')
  // a Wikipedia article for the town 6.5 km from the photo
  const wiki: Place = { name: 'Framingham, Massachusetts', lat: 42.2830, lon: -71.4170, kind: 'wikipedia', source: 'wikipedia' }
  const mixes: Record<string, Place[]> = {
    'sample (OpenStreetMap outline)': garden.places,
    'store (OpenStreetMap node, no outline, and the Wikipedia article nearer)': [...garden.places.filter(notFramingham), { ...osmCity, bbox: undefined }, wiki],
    'OpenStreetMap outline and the Wikipedia article': [...garden.places, wiki],
    'Wikipedia only': [...garden.places.filter(notFramingham), wiki],
  }
  it('same reason, kind and severity', () => {
    const got = Object.entries(mixes).map(([k, places]) => {
      const f = scanCaption({ text, ...at, places, admin: garden.admin }).find(f => f.text === 'Framingham')
      return [k, f && { why: f.why, kind: f.kind, severity: f.severity }]
    })
    for (const [, g] of got) expect(g).toEqual({ why: 'names a city smaller than the square the public map shows', kind: 'city', severity: 'medium' })
  })
  it('a Wikipedia article about a city as large as the square is coarse, like the OpenStreetMap node', () => {
    const scan = (places: Place[]) => scanCaption({ text: 'Weedy lot in Raleigh.', lat: 35.8, lon: -78.65, places, admin: { names: ['Wake County', 'North Carolina', 'United States'] } }).map(f => f.text)
    expect(scan([{ name: 'Raleigh', lat: 35.7804, lon: -78.6391, kind: 'city', source: 'osm' }])).toEqual([])
    expect(scan([{ name: 'Raleigh, North Carolina', lat: 35.7719, lon: -78.6389, kind: 'wikipedia', source: 'wikipedia' }])).toEqual([])
  })
})

describe('judges 11.12: the rewrite uses only the admin it is given', () => {
  const a = { names: ['New Castle County', 'Delaware', 'United States'] }, b = { names: ['Highland', 'Scotland'] }
  const t = 'Lady slippers by Hoopes Reservoir.'
  const run = (admin: { names: string[] }, cellId: string) => rewrite(t, scanCaption({ text: t, lat: 39.78, lon: -75.63, places: [], admin }), admin, cellId)
  it('no state of a US square with another country\'s admin, and no state of another square', () => {
    const first = run(a, '198:-379')
    expect(run(b, '198:-379')).toBe('Lady slippers (Highland, Scotland).')
    expect(run({ names: ['Some County', 'Ohio', 'United States'] }, '200:-420')).toBe('Lady slippers (Ohio, United States).')
    expect(run(a, '198:-379')).toBe(first)
  })
})
