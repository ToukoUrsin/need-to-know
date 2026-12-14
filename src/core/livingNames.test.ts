// A plant's or an animal's name is not a place (11.12.2026): the "not on our maps" rule cut "Oconee Bell" and "Gopher Tortoise"
// from captions. The bundled iNaturalist name list keeps them, unless a mapped place inside the square has the name: then the map wins.
import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { rewrite, scanCaptionFull, type Flag } from './caption'
import { cellOf } from './geo'
import { findLivingNames, loadSpeciesNames } from './speciesNames'

const fx = JSON.parse(readFileSync(new URL('./fixtures/cades-cove.gaz.json', import.meta.url), 'utf8'))
const at = [35.604, -83.798] as const
const cell = cellOf(at[0], at[1])
const g = fx[cell.id]
const trail = { name: 'Pitcher Plant Trail', lat: at[0] + 0.001, lon: at[1] - 0.0005, kind: 'path', source: 'osm' as const }
const scan = (text: string, places = g.places, species: string[] = []) => scanCaptionFull({ text, lat: at[0], lon: at[1], places, admin: g.admin, species })
const published = (text: string, places = g.places) => {
  const r = scan(text, places)
  const cut = [...r.flags, ...r.hints.map((h): Flag => ({ ...h, reason: 'near-place', severity: 'medium', why: '' }))]
  return cut.length ? rewrite(text, cut, g.admin, cell.id) : text
}

beforeAll(() => loadSpeciesNames())

describe('the name list', () => {
  it('has the names of hidden and common species, singular or plural', () => {
    const keys = (t: string) => findLivingNames(t).map(n => n.key)
    expect(keys('Oconee Bell')).toHaveLength(1)
    expect(keys('Gopher Tortoise')).toEqual(['gopher tortoise'])
    expect(keys("Pink Lady's Slipper")).toHaveLength(1)
    expect(keys('Timber Rattlesnake')).toEqual(['timber rattlesnake'])
    expect(keys('Sarracenia alata')).toEqual(['sarracenia alata'])
  })
})

describe('living things are not places', () => {
  it('keeps Oconee Bell', () => {
    const text = 'Oconee Bell blooming along the creek.'
    const r = scan(text)
    expect(r.flags).toEqual([])
    expect(r.hints).toEqual([])
    expect(published(text)).toBe(text)
  })
  it('keeps common and scientific names in a longer caption', () => {
    const r = scan("Saw an Oconee Bell, a Gopher Tortoise and a Timber Rattlesnake today. Pink Lady's Slipper (Cypripedium acaule) too.")
    expect(r.flags).toEqual([])
    expect(r.hints).toEqual([])
  })
  it('still treats an unmapped trail or loop named after a plant or an animal as a place', () => {
    expect(scan('Oconee Bell Trail in April').flags.map(f => f.text)).toEqual(['Oconee Bell Trail'])
    expect(scan('Gopher Tortoise Burrow Loop').hints.map(h => h.text)).toEqual(['Gopher Tortoise Burrow Loop'])
  })
})

describe("a place inside a living thing's name", () => {
  it('is the name of the plant or the animal', () => {
    // Cades Cove is on the map; "Cades Cove" in a made-up common name would be cut by the species list only if listed, so use real ones
    const r = scan('An Adult Wood turtle and a Swamp Pink.')
    expect(r.flags).toEqual([])
  })
  it('goes with the place when the caption also names the place on its own', () => {
    const places = [...g.places, { name: 'Tiburon', lat: at[0] + 0.02, lon: at[1], kind: 'town', source: 'osm' as const }]
    expect(scan('Tiburon mariposa lily.', places).flags).toEqual([])
    expect(scan('Tiburon mariposa lily, on the hill in Tiburon.', places).flags.map(f => f.text)).toEqual(['Tiburon', 'Tiburon'])
  })
})

describe('the map wins', () => {
  const places = [...g.places, trail]
  it('flags "Pitcher Plant Trail"', () => {
    expect(scan('Pitcher Plant Trail in April', places).flags.map(f => f.text)).toEqual(['Pitcher Plant Trail'])
  })
  it('flags "pitcher plant" when the square has a mapped Pitcher Plant trail', () => {
    const r = scan('A pitcher plant in bloom.', places)
    expect(r.flags.map(f => [f.text, f.reason, f.severity])).toEqual([['pitcher plant', 'named-place', 'high']])
    expect(r.flags[0].why).toMatch(/Pitcher Plant Trail/)
    expect(scan('Pitcher Plants (Sarracenia) in bloom.', places, ['Sarracenia alata', 'Pitcher Plant']).flags.map(f => f.text)).toEqual(['Pitcher Plants'])
  })
  it('does not flag "pitcher plant" when no mapped place has the name, or the trail is outside the square or over 2 km away', () => {
    expect(scan('A pitcher plant in bloom.').flags).toEqual([])
    expect(scan('A pitcher plant in bloom.', [...g.places, { ...trail, lat: cell.north + 0.01 }]).flags).toEqual([])
    expect(scan('A pitcher plant in bloom.', [...g.places, { ...trail, lat: at[0] + 0.03 }]).flags).toEqual([])
  })
  it('does not let a one-word name win ("Pine" next to a Pine Trail)', () => {
    expect(scan('A Pine in the fog.', [...g.places, { ...trail, name: 'Pine Trail' }]).flags).toEqual([])
  })
})
