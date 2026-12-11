// The tester's 30 inputs (11.12.2026): the causes behind the misses, as general rules.
import { describe, expect, it } from 'vitest'
import { captionCoverage, rewrite, scanCaption, type Place } from './caption'

const texts = (text: string, lat: number, lon: number, places: Place[], admin = { names: [] as string[] }, species: string[] = []) =>
  scanCaption({ text, lat, lon, places, admin, species }).map(f => f.text)

describe('names in scripts written without spaces', () => {
  // Oze, Gunma: the marsh and the trailhead, as OpenStreetMap writes them (ケ and ノ where the caption has ヶ and の)
  const oze: Place[] = [
    { name: '尾瀬ケ原', lat: 36.93, lon: 139.22, kind: 'wetland', source: 'osm', bbox: [36.91, 139.18, 36.95, 139.27] },
    { name: '山ノ鼻', lat: 36.927, lon: 139.181, kind: 'locality', source: 'osm' },
    { name: '尾瀬国立公園', lat: 36.9, lon: 139.3, kind: 'national_park', source: 'osm', bbox: [36.6, 139.0, 37.2, 139.6] },
  ]
  const cap = '尾瀬ヶ原の木道沿いでミズバショウが満開。山の鼻から30分くらい'
  it('finds a Japanese name inside a run of text, whatever kana variant', () => {
    expect(texts(cap, 36.93, 139.2, oze)).toEqual(['尾瀬ヶ原', '山の鼻'])
  })
  it('finds a Thai name glued to the next word', () => {
    const places: Place[] = [{ name: 'น้ำตกเอราวัณ', lat: 14.37, lon: 99.14, kind: 'waterfall', source: 'osm' }]
    expect(texts('เห็นกล้วยไม้ที่น้ำตกเอราวัณชั้นสาม', 14.37, 99.14, places)).toEqual(['น้ำตกเอราวัณ'])
  })
  it('a name as large as the square is still not flagged', () => {
    expect(texts('尾瀬国立公園で撮影', 36.93, 139.2, oze)).toEqual([])
  })
  it('a caption mostly in another script is not covered by the word rules', () => {
    expect(captionCoverage(cap)).toEqual({ covered: false, why: 'script' })
    expect(captionCoverage('Ромашка на лугу у старой дороги')).toEqual({ covered: false, why: 'script' })
  })
})

describe('which captions the word rules cover', () => {
  it('English, German, French, Spanish, Portuguese and Italian are covered', () => {
    for (const t of ['Marsh fritillaries, early purple orchids and a common lizard. Great day out!',
      'Frauenschuh am Hang oberhalb vom Kochelsee, kurz nach dem Parkplatz',
      'Sabot de Vénus près du lac de Gérardmer, sentier des Roches, Vosges',
      'Lince ibérico cruzando el camino cerca de El Rocío, Doñana.',
      'Orquídea Cattleya walkeriana na trilha do Pico do Itambé, perto de Serro MG',
      'Scarpetta di Venere nel bosco sopra il lago'])
      expect(captionCoverage(t).covered).toBe(true)
  })
  it('Finnish is not', () => {
    expect(captionCoverage('Neidonkenkä Oulangan kansallispuistossa, Pieni Karhunkierros, Jyrävän kosken lähellä')).toEqual({ covered: false, why: 'language' })
  })
  it('empty, emoji-only and short name-only captions are not called unread', () => {
    for (const t of ['', '🌸🌿📸✨🙌', 'Cypripedium calceolus, Kochelsee', 'Bee orchid']) expect(captionCoverage(t).covered).toBe(true)
  })
  it('the species name does not count as a foreign word', () => {
    expect(captionCoverage('neidonkenkä calypso bulbosa', ['Calypso bulbosa', 'neidonkenkä']).covered).toBe(true)
  })
})

describe('inflected names', () => {
  const at = { lat: 66.37, lon: 29.33 }
  const places: Place[] = [
    { name: 'Jyrävä', lat: 66.38, lon: 29.36, kind: 'waterfall', source: 'osm' },
    { name: 'Pieni Karhunkierros', lat: 66.36, lon: 29.32, kind: 'trail', source: 'osm' },
    { name: 'Pine', lat: 66.36, lon: 29.32, kind: 'hamlet', source: 'osm' },
    { name: 'Hollow', lat: 66.36, lon: 29.32, kind: 'path', source: 'osm' },
  ]
  const scan = (t: string) => texts(t, at.lat, at.lon, places)
  it('a Finnish case ending on the name is still the name', () => {
    expect(scan('Neidonkenkä Oulangan kansallispuistossa, Pieni Karhunkierros, Jyrävän kosken lähellä')).toEqual(['Pieni Karhunkierros', 'Jyrävän'])
  })
  it('the last word of a longer name may carry the ending', () => {
    expect(scan('Pieni Karhunkierroksen varrella')).toEqual([])   // more than three letters: not taken as the name
    expect(scan('Pienellä reitillä, Pieni Karhunkierrosta pitkin')).toEqual(['Pieni Karhunkierrosta'])
  })
  it('English endings do not turn words into places', () => {
    expect(scan('Pines and Hollows everywhere, Pineys too')).toEqual([])
  })
  it('a road or path named after a place in one word is that place', () => {
    const p: Place[] = [{ name: 'Walchensee', lat: 47.59, lon: 11.35, kind: 'water', source: 'osm', bbox: [47.57, 11.31, 47.6, 11.39] }]
    const t = 'Frauenschuh am Hang, kurz nach dem Parkplatz an der Walchenseestraße'
    expect(texts(t, 47.65, 11.35, p)).toEqual(['Walchenseestraße'])
    expect(texts('Walchenseeblick von oben', 47.65, 11.35, p)).toEqual([])
  })
  it('a name shorter than four letters takes no ending', () => {
    const p: Place[] = [{ name: 'Oja', lat: 66.37, lon: 29.33, kind: 'hamlet', source: 'osm' }]
    expect(texts('Ojan varrella', at.lat, at.lon, p)).toEqual([])
  })
  it('the rewrite drops the inflected name with its clause', () => {
    const t = 'Neidonkenkä Oulangan kansallispuistossa, Pieni Karhunkierros, Jyrävän kosken lähellä'
    const flags = scanCaption({ text: t, ...at, places, admin: { names: ['Pohjois-Pohjanmaa', 'Suomi / Finland'] } })
    expect(rewrite(t, flags, { names: ['Pohjois-Pohjanmaa', 'Suomi / Finland'] })).not.toMatch(/Jyrävän|Karhunkierros/)
  })
})

describe('abbreviations', () => {
  const silverdale = { lat: 54.19, lon: -2.8 }
  const places: Place[] = [
    { name: 'Gait Barrows National Nature Reserve', lat: 54.185, lon: -2.79, kind: 'nature_reserve', source: 'osm', bbox: [54.18, -2.8, 54.19, -2.78] },
    { name: 'Silverdale', lat: 54.17, lon: -2.83, kind: 'village', source: 'osm' },
    { name: 'Lancashire', lat: 53.8, lon: -2.6, kind: 'administrative', source: 'osm', bbox: [53.4, -3.1, 54.3, -2.0] },
  ]
  const admin = { names: ['Lancashire', 'England', 'United Kingdom'] }
  const cap = 'Slipper orchids @ Gait Barrows NNR, nr Silverdale, Lancs. Abt 200m frm the car prk on Moss Ln'
  it('flags a reserve written as NNR, a lane written Ln, and the village; keeps the county', () => {
    const got = texts(cap, silverdale.lat, silverdale.lon, places, admin)
    expect(got).toContain('Gait Barrows NNR')
    expect(got).toContain('Silverdale')
    expect(got).toContain('Moss Ln')
    expect(got.join('|')).not.toMatch(/Lancs/)
  })
  it('the rewrite keeps none of them', () => {
    const flags = scanCaption({ text: cap, ...silverdale, places, admin })
    const out = rewrite(cap, flags, admin)
    expect(out).not.toMatch(/Gait|Silverdale|Moss/)
    expect(out).toMatch(/^Slipper orchids/)
    expect(out).not.toMatch(/@/)
  })
  it('"<Name> NNR / NWR / SSSI / WMA / SP" is one place even when the map does not know it', () => {
    for (const [t, w] of [['Seen at Leighton Moss NNR today', 'Leighton Moss NNR'], ['Lady slippers in Bombay Hook NWR', 'Bombay Hook NWR'],
      ['On Sandy Ridge SSSI', 'Sandy Ridge SSSI'], ['Pine Barrens WMA, NJ', 'Pine Barrens WMA'], ['Trillium at Hocking Hills SP', 'Hocking Hills SP']])
      expect(texts(t, 40, -75, [])).toContain(w)
  })
  it('a national park written NP stays coarse', () => {
    expect(texts('Lady slippers, Great Smoky Mountains NP', 35.6, -83.5, [])).toEqual([])
  })
  it('a map name with the word written out matches the caption\'s short form, and the other way', () => {
    const p: Place[] = [{ name: 'Bear Mountain', lat: 41.31, lon: -73.99, kind: 'peak', source: 'osm' }, { name: 'Raven Rock Trl', lat: 41.3, lon: -74.0, kind: 'path', source: 'osm' }]
    expect(texts('ledges below Bear Mtn. today', 41.31, -73.99, p)).toEqual(['Bear Mtn'])
    expect(texts('up the Raven Rock Trail', 41.31, -73.99, p)).toEqual(['Raven Rock Trail'])
  })
  it('an abbreviated trail name is flagged when the full name would be', () => {
    const p: Place[] = [{ name: 'Appalachian Trail', lat: 41.3, lon: -73.98, kind: 'path', source: 'osm', bbox: [41.29, -74.0, 41.32, -73.97] }]
    expect(texts('Timber rattler above the Appalachian Trl near the bridge', 41.31, -73.99, p)).toContain('Appalachian Trl')
  })
  it('a trail longer than the square goes when a site on it is named in the same clause, and stays alone', () => {
    const p: Place[] = [
      { name: 'Appalachian Trail', lat: 41.31, lon: -74.0, kind: 'path', source: 'osm', bbox: [41.307, -74.006, 41.311, -74.0] },
      { name: 'Appalachian Trail', lat: 41.3, lon: -74.3, kind: 'trail', source: 'osm', bbox: [40.97, -75.13, 41.64, -73.52] },
      { name: 'Bear Mountain Bridge', lat: 41.32, lon: -73.98, kind: 'wikipedia', source: 'wikipedia' },
    ]
    const at = { lat: 41.31, lon: -73.99, places: p, admin: { names: ['New York', 'United States'] } }
    const t = 'Timber rattler basking on the ledges above the Appalachian Trl near Bear Mtn bridge, NY'
    const f = scanCaption({ text: t, ...at })
    expect(f.map(x => x.text).join('|')).toMatch(/Appalachian Trl/)
    expect(f.map(x => x.text).join('|')).toMatch(/Bear Mtn bridge/i)
    expect(rewrite(t, f, at.admin)).not.toMatch(/Appalachian|Bear/)
    expect(scanCaption({ text: 'Timber rattler on the Appalachian Trail, NY', ...at })).toEqual([])
  })
  it('lower-case "nr" is "near", not a nature reserve', () => {
    const p: Place[] = [{ name: 'Gait Barrows Nature Reserve', lat: 54.185, lon: -2.79, kind: 'nature_reserve', source: 'osm' }]
    expect(texts('Orchids by Gait Barrows nr the road', silverdale.lat, silverdale.lon, p)).toEqual(['Gait Barrows'])
  })
})

describe('city size outside the US', () => {
  const at = { lat: -35.27, lon: 149.1 }
  const admin = { names: ['Australian Capital Territory', 'Australia'] }
  const cap = 'Pair of gang-gangs nesting at Black Mountain Reserve. Canberra'
  it('a city of 100,000 people or more is as coarse as the square', () => {
    const p: Place[] = [{ name: 'Canberra', lat: -35.28, lon: 149.13, kind: 'city', source: 'osm', population: 395790 }, { name: 'Black Mountain Reserve', lat: -35.27, lon: 149.1, kind: 'nature_reserve', source: 'osm' }]
    expect(texts(cap, at.lat, at.lon, p, admin)).toEqual(['Black Mountain Reserve'])
  })
  it('a small city is flagged as a town', () => {
    const p: Place[] = [{ name: 'Queanbeyan', lat: -35.35, lon: 149.23, kind: 'city', source: 'osm', population: 37511 }]
    const f = scanCaption({ text: 'Orchids outside Queanbeyan', ...at, places: p, admin })
    expect(f.map(x => x.text)).toEqual(['Queanbeyan'])
  })
  it('a city whose size nobody gives is worth a look, not a certain leak', () => {
    const p: Place[] = [{ name: 'Canberra', lat: -35.28, lon: 149.13, kind: 'city', source: 'osm' }]
    const f = scanCaption({ text: cap, ...at, places: p, admin })
    expect(f.filter(x => x.text === 'Canberra').map(x => [x.severity, x.why])).toEqual([['medium', 'names a city that may be smaller than the square the public map shows']])
  })
  it('a Wikipedia city article (no OpenStreetMap answer) is worth a look too', () => {
    const p: Place[] = [{ name: 'Canberra', lat: -35.29, lon: 149.13, kind: 'wikipedia', source: 'wikipedia', wtype: 'city' }]
    const f = scanCaption({ text: cap, ...at, places: p, admin })
    const c = f.filter(x => x.text === 'Canberra')
    expect(c.map(x => x.severity)).toEqual(['medium'])
    expect(c[0].why).toMatch(/may be smaller/)
  })
})

describe('rewrites leave no orphaned preposition', () => {
  const cases: Array<[string, string, Place[]]> = [
    ['Orquídea Cattleya walkeriana na trilha do Pico do Itambé, perto de Serro MG', 'Pico do Itambé', [{ name: 'Pico do Itambé', lat: -18.4, lon: -43.33, kind: 'peak', source: 'osm' }]],
    ['Scarpetta di Venere nella Val Fondillo, bellissima', 'Val Fondillo', [{ name: 'Val Fondillo', lat: 41.75, lon: 13.85, kind: 'valley', source: 'osm' }]],
    ['Frauenschuh im Ammergebirge am Kofel', 'Kofel', [{ name: 'Kofel', lat: 47.58, lon: 11.03, kind: 'peak', source: 'osm' }]],
  ]
  for (const [t, name, p] of cases) it(name, () => {
    const flags = scanCaption({ text: t, lat: p[0].lat, lon: p[0].lon, places: p, admin: { names: [] } })
    const out = rewrite(t, flags, { names: [] })
    expect(out).not.toContain(name)
    expect(out).not.toMatch(/\s(?:na|no|do|da|nella|nel|am|im|en|dans|sur)[,.]?(?:\s|$)(?![a-zà-ÿ])/i)
  })
  it('English shorthand ("b/w", "abv") does not dangle', () => {
    const t = 'Tassie devil scat on the Overland Track b/w Waterfall Valley hut & Lake Will'
    const p: Place[] = [{ name: 'Waterfall Valley Hut', lat: -41.71, lon: 145.95, kind: 'hut', source: 'osm' }, { name: 'Lake Will', lat: -41.72, lon: 145.96, kind: 'lake', source: 'osm' }]
    const out = rewrite(t, scanCaption({ text: t, lat: -41.71, lon: 145.95, places: p, admin: { names: [] } }), { names: [] })
    expect(out).not.toMatch(/b\/|Waterfall|Will/)
  })
  it('Portuguese: no stray "na" when the trail goes with the peak', () => {
    const [t, , p] = cases[0]
    const f = scanCaption({ text: t, lat: -18.4, lon: -43.33, places: p, admin: { names: [] } })
      .map(x => ({ ...x, text: 'trilha do Pico do Itambé', start: t.indexOf('trilha'), end: t.indexOf(',') }))
    const out = rewrite(t, f, { names: [] })
    expect(out).not.toMatch(/\bna\b/)
    expect(out).toMatch(/^Orquídea Cattleya walkeriana/)
  })
})

describe('coordinates with minutes and seconds in a caption', () => {
  const scan = (t: string) => scanCaption({ text: t, lat: 51.44, lon: -0.27, places: [], admin: { names: [] } }).filter(f => f.reason === 'coordinates').map(f => f.text)
  it('degrees, minutes, seconds', () => expect(scan('Bee orchid at 51°26\'17"N 0°15\'54"W today').join(' ')).toMatch(/51°26'17"N.*0°15'54"W/))
  it('decimal minutes', () => expect(scan('Bee orchid at N 51° 26.283\' W 0° 15.900\'').length).toBeGreaterThan(0))
  it('curly marks, no spaces', () => expect(scan('at 51°26′17″N, 0°15′54″W').length).toBeGreaterThan(0))
})
