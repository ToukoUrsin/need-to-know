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
