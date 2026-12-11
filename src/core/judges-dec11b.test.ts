import { describe, expect, it } from 'vitest'
import { rewrite, scanCaption, type Place } from './caption'

// Judges 11.12 (second round): rows from the production store (cell_places), copied as they are.
const wa = { names: ['Chelan County', 'Washington', 'United States'] }
const nason: Place[] = [
  { name: 'Nason Creek', lat: 47.76623, lon: -120.796484, kind: 'locality', source: 'osm' },
  { name: 'Nason Creek', lat: 47.7848623, lon: -120.9070703, kind: 'stream', source: 'osm', bbox: [47.760081, -121.1007875, 47.8096435, -120.7133532] },
  { name: 'Nason Creek Campground', lat: 47.7998286, lon: -120.7155795, kind: 'camp_site', source: 'osm', bbox: [47.7965322, -120.7178991, 47.803125, -120.7132598] },
]
// near Lake Wenatchee, a few hundred metres from the campground
const at = { lat: 47.8015, lon: -120.719 }

describe('"<Name> campground" is one site, not the creek it is named after', () => {
  const t = 'Calypso orchids under the firs at the Nason Creek campground.'
  it('flags the campground as a site, with no distance to the creek', () => {
    const f = scanCaption({ text: t, ...at, places: nason, admin: wa })
    expect(f.map(x => x.text)).toEqual(['Nason Creek campground'])
    expect(f[0].kind).toMatch(/camp/)
    expect(f[0].severity).toBe('high')
    expect(f[0].km).toBeLessThan(1)
  })
  it('also when the store has only the creek', () => {
    const f = scanCaption({ text: t, ...at, places: nason.filter(p => p.kind !== 'camp_site'), admin: wa })
    expect(f.map(x => x.text)).toEqual(['Nason Creek campground'])
    expect(f[0].kind).toBe('campground')
    expect(f[0].why).toMatch(/campground: one site/)
    expect(f[0].why).not.toMatch(/km/)
  })
  it('a creek is as far as its nearest piece, not its middle', () => {
    const f = scanCaption({ text: 'Calypso orchids along Nason Creek.', ...at, places: nason, admin: wa })
    expect(f.map(x => x.text)).toEqual(['Nason Creek'])
    expect(f[0].km).toBeLessThan(1)
  })
  it('the rewrite ends with the state and the month, the way a person writes it', () => {
    const f = scanCaption({ text: t, ...at, places: nason, admin: wa })
    expect(rewrite(t, f, wa, '239:-604', '2026-06-14')).toBe('Calypso orchids under the firs. Washington, June 2026.')
    expect(rewrite(t, f, wa, '239:-604')).toBe('Calypso orchids under the firs. Washington.')
    expect(rewrite(t, f, { names: ['United States'] }, '239:-604')).toBe('Calypso orchids under the firs.')
  })
})

describe('"Boiling Spring Lakes Preserve" is a preserve, not the town', () => {
  const nc = { names: ['Brunswick County', 'North Carolina', 'United States'] }
  const places: Place[] = [
    { name: 'Boiling Spring Lake', lat: 34.0375866, lon: -78.051757, kind: 'wetland', source: 'osm', bbox: [34.0236657, -78.0661808, 34.0515074, -78.0373332] },
    { name: 'Boiling Spring Lakes', lat: 34.0313504, lon: -78.0672677, kind: 'village', source: 'osm' },
    { name: 'Boiling Spring Lakes, North Carolina', lat: 34.03277778, lon: -78.06861111, kind: 'wikipedia', source: 'wikipedia' },
    { name: 'Southport', lat: 33.921563, lon: -78.0202677, kind: 'town', source: 'osm' },
  ]
  const t = 'Venus flytraps in the Boiling Spring Lakes Preserve after the burn.'
  it('names a preserve', () => {
    const f = scanCaption({ text: t, lat: 34.02, lon: -78.08, places, admin: nc })
    expect(f.map(x => x.text)).toEqual(['Boiling Spring Lakes Preserve'])
    expect(f[0].kind).toBe('preserve')
    expect(f[0].why).not.toMatch(/city|town/)
    expect(rewrite(t, f, nc, '170:-391', '2026-05-02')).toBe('Venus flytraps. North Carolina, May 2026.')
  })
  it('the town on its own is still the town', () => {
    const f = scanCaption({ text: 'Venus flytraps outside Boiling Spring Lakes.', lat: 34.02, lon: -78.08, places, admin: nc })
    expect(f[0].why).toMatch(/town/)
  })
})
