import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { rewrite, scanCaption, type Place } from './caption'
import { SAMPLES } from '../samples'

const gaz = (id: string) => JSON.parse(readFileSync(new URL('../samples/' + id + '.gaz.json', import.meta.url), 'utf8'))

describe('scanCaption on the three samples', () => {
  for (const s of SAMPLES) {
    it(s.id, () => {
      const g = gaz(s.id)
      const flags = scanCaption({ text: s.caption, lat: s.lat, lon: s.lon, places: g.places, admin: g.admin, species: [s.taxon.name, s.taxon.commonName!] })
      expect(flags.length).toBeGreaterThan(0)
      const clean = rewrite(s.caption, flags, g.admin)
      for (const f of flags) expect(clean).not.toContain(f.text)
    })
  }
  it('garden: flags the trail, the garden and the brook, keeps the state', () => {
    const s = SAMPLES[0], g = gaz('garden')
    const flags = scanCaption({ text: s.caption, lat: s.lat, lon: s.lon, places: g.places, admin: g.admin })
    const words = flags.map(f => f.text).join(' | ')
    expect(words).toContain('Lost Pond Trail')
    expect(words).toContain('Garden in the Woods')
    expect(words).toContain('Hop Brook')
    expect(words).not.toContain('Massachusetts')
    expect(words).not.toMatch(/^Purple|\| Purple/)
    expect(rewrite(s.caption, flags, g.admin)).toContain('Massachusetts')
  })
})

describe('ordinary words are not places', () => {
  const at = { lat: 42.3376, lon: -71.4243 }
  const places: Place[] = [
    { name: 'Purple', lat: 42.34, lon: -71.42, kind: 'path', source: 'osm' },
    { name: 'Past', lat: 42.34, lon: -71.43, kind: 'path', source: 'osm' },
    { name: 'Hopkinton', lat: 42.23, lon: -71.52, kind: 'town', source: 'osm' },
  ]
  const scan = (text: string) => scanCaption({ text, ...at, places, admin: { names: ['Massachusetts'] } }).map(f => f.text)
  it('skips a one-word name that is a common word', () => expect(scan('Purple flowers just past the gate.')).toEqual([]))
  it('skips a one-word name written in lower case', () => expect(scan('we walked from hopkinton')).toEqual([]))
  it('still flags a capitalised one-word town', () => expect(scan('Seen near Hopkinton in June.')).toEqual(['Hopkinton']))
})

describe('coordinates and grid references', () => {
  const scan = (text: string) => scanCaption({ text, lat: 51.5, lon: -0.1, places: [], admin: { names: [] } }).map(f => f.reason)
  it('decimal coordinates', () => expect(scan('found at 51.50123, -0.12345')).toContain('coordinates'))
  it('two-decimal coordinates (about 1 km)', () => expect(scan('found at 42.34, -71.42')).toContain('coordinates'))
  it('latitude and longitude written out', () => expect(scan('lat 42.3376 lon -71.4243')).toContain('coordinates'))
  it('hemisphere first', () => expect(scan('N42.3376 W71.4243')).toContain('coordinates'))
  it('degrees and decimal minutes', () => expect(scan('at 42 20.25N 71 25.46W')).toContain('coordinates'))
  it('measurements are not coordinates', () => expect(scan('Pitchers 1.25 m tall, leaves 0.50 m')).not.toContain('coordinates'))
  it('one decimal is coarser than the square, so not flagged', () => expect(scan('somewhere near 42.3, -71.4')).not.toContain('coordinates'))
  it('OS grid reference', () => expect(scan('grid ref TQ 30123 80456')).toContain('grid-ref'))
})

describe('whole names and what is left after the rewrite', () => {
  const at = { lat: 42.3376, lon: -71.4243 }
  const admin = { names: ['Massachusetts'] }
  const places: Place[] = [
    { name: 'Sudbury', lat: 42.38, lon: -71.41, kind: 'town', source: 'osm' },
    { name: 'Framingham', lat: 42.28, lon: -71.42, kind: 'town', source: 'osm' },
  ]
  const run = (text: string) => { const flags = scanCaption({ text, ...at, places, admin }); return { flags: flags.map(f => f.text), clean: rewrite(text, flags, admin) } }
  it('takes the whole capitalised name', () => expect(run('Pitcher plants along the Sudbury River, June 2026.').flags).toEqual(['Sudbury River']))
  it('leaves no fragment behind', () => expect(run('Pitcher plants along the Sudbury River, June 2026.').clean).toBe('Pitcher plants, June 2026 (Massachusetts).'))
  it('drops a facility word left at the end of the clause', () => expect(run('Pitcher plants behind the Framingham State University library.').clean).toBe('Pitcher plants (Massachusetts).'))
})

describe('account check: what a judge saw flagged that names no small place', () => {
  const at = { lat: 34.05, lon: -77.91 }
  const places: Place[] = [
    { name: 'Snows Cut', lat: 34.06, lon: -77.9, kind: 'canal', source: 'osm' },
    { name: 'Sugarloaf Dune', lat: 34.04, lon: -77.92, kind: 'dune', source: 'osm' },
    { name: 'Kure Beach', lat: 33.99, lon: -77.91, kind: 'town', source: 'osm' },
    { name: 'Washington', lat: 34.07, lon: -77.93, kind: 'hamlet', source: 'osm' },
    { name: 'Wilmington', lat: 34.21, lon: -77.89, kind: 'city', source: 'osm' },
    { name: 'Millbrook', lat: 34.08, lon: -77.95, kind: 'village', source: 'osm' },
  ]
  const scan = (text: string) => scanCaption({ text, ...at, places, admin: { names: ['New Hanover County', 'North Carolina', 'United States'] } }).map(f => f.text)
  it('a credit is a person, not a place', () => {
    expect(scan('Cypripedium reginae Orchidaceae Seneca County, NY photo by Jane Woods scanned from slide')).toEqual([])
    expect(scan('Cirsium pitcheri Asteraceae Lake Co., MI photo by Jane D. Woods')).toEqual([])
    expect(scan('ID by JM')).toEqual([])
    expect(scan('New for the state! Found by Ann Fielder')).toEqual([])
  })
  it('"found by" a lake is still the lake', () => expect(scan('Found by Lake Hope, abundant.')).toContain('Lake Hope'))
  it('"<Name> Co." and "Cnty" are counties', () => {
    expect(scan('Old field, Washington Co., NY')).toEqual([])
    expect(scan('Old field, Washington Cnty')).toEqual([])
    expect(scan('Sandy roadside near Washington Co.')).toEqual([])
  })
  it('a city is as large as the square, unless the words narrow it or its outline is small', () => {
    expect(scan('Weedy lot in Wilmington')).toEqual([])
    expect(scan('Weedy lot in suburban Wilmington')).toEqual(['Wilmington'])
    const small: Place[] = [{ name: 'Port Ellis', lat: 34.05, lon: -77.9, kind: 'city', source: 'osm' },
      { name: 'Port Ellis', lat: 34.05, lon: -77.9, kind: 'administrative', source: 'osm', bbox: [34.0, -77.95, 34.1, -77.85] }]
    expect(scanCaption({ text: 'Tortoise in Port Ellis, Florida', ...at, places: small, admin: { names: ['Florida'] } }).map(f => f.text)).toEqual(['Port Ellis'])
  })
  it('coordinates in degrees, minutes and seconds with the hemisphere first', () =>
    expect(scan('Big Sky Wilderness N 44 10\' 05" W 116 02\' 41" Elevation 4100 ft')).toEqual(['N 44 10\' 05" W 116 02\' 41"']))
  it('a wilderness area is a site, a wilderness is not', () => {
    expect(scan('Rare plant, Washington Wilderness Area')).toContain('Washington')
    expect(scan('Rare plant, Washington Wilderness')).toEqual([])
  })
  it('a town is still a town', () => expect(scan('Sedge meadow on a farm in Millbrook')).toEqual(['Millbrook']))
  it('never one flag across a sentence end', () => {
    const a = scan('Flytraps near SNOWS CUT. NEW HANOVER COUNTY.')
    expect(a).toContain('SNOWS CUT')
    expect(a.every(t => !/[.!?]\s/.test(t))).toBe(true)
    const b = scan('Seen at SUGARLOAF DUNE. KURE BEACH nearby.')
    expect(b.every(t => !/[.!?]\s/.test(t))).toBe(true)
    expect(b).toEqual(expect.arrayContaining(['SUGARLOAF DUNE', 'KURE BEACH']))
    expect(scan('Rare plant at Mt. Hollis today.')).toContain('Mt. Hollis')
  })
  it('never one flag across a line break, and a family name is not part of a place', () => {
    const a = scan("Sarracenia rubra\nSarraceniaceae\nRaven's Head State park area\nphoto by Jane Woods")
    expect(a.every(t => !t.includes('\n') && !t.startsWith('Sarraceniaceae'))).toBe(true)
    expect(a).toContain("Raven's Head")
    expect(scan('Rhododendron ferrugineum Ericaceae Grauer Peak, alpine')).toEqual(['Grauer Peak'])
  })
  it('a state code before a date is not a road', () => {
    expect(scan('near Ortega Experimental Range, Gila Co. AZ 11 January 1990 scanned from slide')).toEqual([])
    expect(scan('Lake Co., MI 13 July 1992')).toEqual([])
    expect(scan('Lake Co., MI 2019')).toEqual([])
    expect(scan('Pullout on AZ 87 at the bend')).toContain('AZ 87')
  })
  it('a national forest or national park after a name is coarse', () => {
    expect(scan('Otter Pond in the White Mountain National Forest')).toContain('Otter Pond')
    expect(scan('Otter Pond in the White Mountain National Forest')).not.toContain('White Mountain')
    expect(scan('Cedar Hammock Trail Everglades National Park, FL')).toEqual(['Cedar Hammock Trail'])
  })
})
