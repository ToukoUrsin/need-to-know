// Fixes from the eighth judge round (14.12.2026).
// 1. The rewrite left "by the outflow" when it cut "Mud Lake" from "by the outflow of Mud Lake": a lower-case noun the place owned goes with it.
// 2. "behind Haltia nature centre" was explained as '"near" + a name': the chip names the word that put the name there.
// 3. Nuuksio, Finland: with OpenStreetMap timed out, the lake named at the point (Kalajärvi) was missed and Espoo, a city larger
//    than the square, was "worth a look". The square's Finnish Wikipedia articles (stored here as the check got them on
//    2026-12-18) name the lake, and the town at the square's centre comes with its size from Nominatim.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { rewrite, scanCaptionFull, type Flag } from './caption'
import { cellOf } from './geo'
import { overpassQuery, overpassQueryParts } from './gazetteer'

const flag = (text: string, name: string): Flag => { const start = text.indexOf(name); return { start, end: start + name.length, text: name, reason: 'named-place', severity: 'high' } as Flag }
const nd = { names: ['Benson County', 'North Dakota', 'United States'] }

describe('a noun that belonged to the cut place goes with it (judge r8)', () => {
  it("the judge's Sheldon caption reads as a sentence", () => {
    const t = "Ram's-head lady's slippers by the outflow of Mud Lake, just past the Pine Ridge Campground boat launch. Sheldon, ND."
    const out = rewrite(t, ['Mud Lake', 'Pine Ridge Campground boat launch', 'Sheldon'].map(n => flag(t, n)), nd)
    expect(out).toBe("Ram's-head lady's slippers. North Dakota.")
  })
  it('"past the boat launch at <place>" goes whole', () => {
    const t = 'Calypso orchids just past the boat launch at Pine Ridge Campground.'
    expect(rewrite(t, [flag(t, 'Pine Ridge Campground')], nd)).toBe('Calypso orchids.')
  })
  it('"on the shore of <lake>" keeps "on the shore": a habitat, not the way there (changed in judge round r11)', () => {
    const t = "Pink lady's slippers on the shore of Kalajärvi, in deep moss."
    expect(rewrite(t, [flag(t, 'Kalajärvi')], { names: ['Uusimaa', 'Finland'] })).toBe("Pink lady's slippers on the shore, in deep moss.")
  })
  it('a noun phrase that did not belong to the place stays', () => {
    const t = "Pink lady's slippers in the woods behind the houses on Chestnut Street."
    expect(rewrite(t, [flag(t, 'Chestnut Street')], nd)).toBe("Pink lady's slippers in the woods behind the houses.")
  })
})

const fx = JSON.parse(readFileSync(new URL('./fixtures/nuuksio.gaz.json', import.meta.url), 'utf8'))['301:123']
const at = [60.3046, 24.7195] as const
const cell = cellOf(at[0], at[1])
const scan = (text: string, withTown = true) => scanCaptionFull({ text, lat: at[0], lon: at[1], places: [...fx.wikipedia, ...(withTown ? fx.centreTown : [])], admin: fx.admin, species: ['Calypso bulbosa', 'calypso orchid'] })
const caption = 'Calypso orchids on the shore of Kalajärvi, behind Haltia nature centre. Espoo, June 2026.'

describe('Nuuksio, Finland, with OpenStreetMap timed out (judge r8)', () => {
  it('is the right square', () => expect(cell.id).toBe('301:123'))
  it('the lake at the point is flagged from Finnish Wikipedia', () => {
    const k = scan(caption).flags.find(f => f.text === 'Kalajärvi')
    expect(k?.reason).toBe('named-place')
    expect(k?.severity).toBe('high')
    expect(k?.km).toBeLessThan(0.5)
  })
  it('"behind Haltia" says behind, not near', () => {
    const h = scan(caption).flags.find(f => f.text.startsWith('Haltia'))
    expect(h?.cue).toBe('behind')
  })
  it('Espoo, a city of 326,280 larger than the square, is not flagged once the centre town is known', () => {
    expect(scan(caption).flags.map(f => f.text)).not.toContain('Espoo')
    // without it (Nominatim did not answer either) the city stays "worth a look": the safe side
    expect(scan(caption, false).flags.find(f => f.text === 'Espoo')?.severity).toBe('medium')
  })
  it('the clean caption keeps the city and drops the lake and the centre', () => {
    const out = rewrite(caption, scan(caption).flags, fx.admin, cell.id)
    // (the shore stays since judge round r11: a habitat, not the way there)
    expect(out).not.toMatch(/Kalaj|Haltia/)
    expect(out).toMatch(/^Calypso orchids/)
  })
})

describe("a find named in the owner's own words is checked like the caption", () => {
  it('"osprey nest at Mud Lake" is published as "osprey nest"', () => {
    const name = 'osprey nest at Mud Lake'
    const { flags, hints } = scanCaptionFull({ text: name, lat: 47.85, lon: -99.1, places: [], admin: nd, species: [] })
    expect(flags.length + hints.length).toBeGreaterThan(0)
    expect(rewrite(name, [...flags, ...hints.map(h => ({ ...h, reason: 'near-place' as const, severity: 'medium' as const, why: '' }))], nd)).toBe('osprey nest')
  })
})

describe('the OpenStreetMap query in two parts', () => {
  it('asks together for exactly what the one query asks', () => {
    const c = cellOf(60.3, 24.7)
    const lines = (q: string) => q.split('\n').slice(1, -1)
    const [a, b] = overpassQueryParts(c)
    expect(a).toContain('[timeout:10]')
    const both = [...lines(a), ...lines(b)].join('\n')
    for (const l of lines(overpassQuery(c))) {
      if (l.includes('"waterway"')) { expect(both).toContain('"waterway"~"^(river|waterfall)$"'); expect(both).toContain('"waterway"~"^(stream|brook)$"') }
      else expect(both).toContain(l)
    }
    expect(lines(a).length + lines(b).length).toBe(lines(overpassQuery(c)).length + 1)
  })
})
