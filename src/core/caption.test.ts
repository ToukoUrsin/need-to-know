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
  it('OS grid reference', () => expect(scan('grid ref TQ 30123 80456')).toContain('grid-ref'))
})
