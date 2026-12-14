import { describe, expect, it } from 'vitest'
import { parseCoords } from './coords'

describe('parseCoords', () => {
  it('decimal degrees', () => {
    expect(parseCoords('-42.88, 147.33')).toEqual({ lat: -42.88, lon: 147.33 })
    expect(parseCoords('35.8993 -79.0336')).toEqual({ lat: 35.8993, lon: -79.0336 })
  })
  it('degrees, minutes and seconds with hemispheres after', () => {
    const p = parseCoords('51°26\'17"N 0°15\'54"W')!
    expect(p.lat).toBeCloseTo(51.438056, 5); expect(p.lon).toBeCloseTo(-0.265, 5)
  })
  it('curly and prime marks, comma between', () => {
    const p = parseCoords('51°26′17″N, 0°15′54″W')!
    expect(p.lat).toBeCloseTo(51.438056, 5); expect(p.lon).toBeCloseTo(-0.265, 5)
  })
  it('decimal minutes with hemispheres before', () => {
    const p = parseCoords("N 51° 26.283' W 0° 15.900'")!
    expect(p.lat).toBeCloseTo(51.43805, 4); expect(p.lon).toBeCloseTo(-0.265, 4)
  })
  it('spaces only, hemispheres after', () => {
    const p = parseCoords('42 52 48 S 147 19 48 E')!
    expect(p.lat).toBeCloseTo(-42.88, 4); expect(p.lon).toBeCloseTo(147.33, 4)
  })
  it('decimal degrees with hemisphere letters', () => {
    expect(parseCoords('35.8993 N, 79.0336 W')).toEqual({ lat: 35.8993, lon: -79.0336 })
  })
  it('longitude first is still read by its letter', () => {
    const p = parseCoords('0°15\'54"W 51°26\'17"N')!
    expect(p.lat).toBeCloseTo(51.438, 3); expect(p.lon).toBeCloseTo(-0.265, 3)
  })
  it('refuses nonsense and out-of-range values', () => {
    for (const s of ['hello', '51°70\'00"N 0°15\'54"W', '95°00\'N 0°15\'W', '51°26\'17"N', 'N 51 E 0 W 3', '']) expect(parseCoords(s)).toBeNull()
  })
})
