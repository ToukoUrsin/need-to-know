// Fixes from the second blind judge round (11.12.2026): a name the maps do not have is never silently passed, and a site and
// the place after it are two chips that the rewrite still cuts as one.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { rewrite, scanCaption, scanCaptionFull } from './caption'
import { cellOf } from './geo'

const fx = JSON.parse(readFileSync(new URL('./fixtures/cades-cove.gaz.json', import.meta.url), 'utf8'))
const at = [35.604, -83.798] as const
const g = fx[cellOf(at[0], at[1]).id]
const species = ['Cypripedium acaule', "pink lady's slipper"]
const scan = (text: string) => scanCaptionFull({ text, lat: at[0], lon: at[1], places: g.places, admin: g.admin, species })

describe('Cades Cove captions', () => {
  it('splits "Rich Mountain Loop Trail near Cades Cove" into two chips, each with its own reason', () => {
    const text = "Pink lady's slippers on the Rich Mountain Loop Trail near Cades Cove, just past the John Oliver Cabin."
    const { flags } = scan(text)
    expect(flags.map(f => f.text)).toEqual(['Rich Mountain Loop Trail', 'Cades Cove', 'John Oliver Cabin'])
    expect(new Set(flags.map(f => f.why)).size).toBe(3)
    expect(rewrite(text, flags, g.admin, cellOf(at[0], at[1]).id)).toBe("Pink lady's slippers. Tennessee.")
  })
  it('flags a named cabin the maps do not have', () => {
    const { flags } = scan("Pink lady's slippers, just past the John Oliver Cabin")
    expect(flags.map(f => f.text)).toEqual(['John Oliver Cabin'])
  })
  it('keeps what follows the town, as before the split', () => {
    const text = 'Pink lady slippers along the Rich Mountain Loop Trail near Cades Cove, about twenty plants in flower.'
    const { flags } = scan(text)
    expect(flags).toHaveLength(2)
    expect(rewrite(text, flags, g.admin, cellOf(at[0], at[1]).id)).toBe('Pink lady slippers, about twenty plants in flower. Tennessee.')
  })
})

describe('names no map has', () => {
  it('a name after "past" that nothing flagged is a hint, not silently clean', () => {
    const r = scan("Pink lady's slippers just past the Oliver place, by the creek.")
    expect(r.flags).toEqual([])
    expect(r.hints.map(h => h.text)).toEqual(['Oliver'])
  })
  it('two capitalised words that are not on the maps are a hint', () => {
    expect(scan('Elsie Gridley Mitigation Bank, in a big vernal pool.').hints.map(h => h.text)).toEqual(['Elsie Gridley Mitigation Bank'])
  })
  it('"the cabin" after past is a hint; plant names, months, states and initials are not', () => {
    expect(scan('Just past the old cabin.').hints).toEqual([])   // "the old cabin" is already a flag
    expect(scan('A few steps past the cabin, in the shade.').hints.map(h => h.text)).toEqual(['the cabin'])
    expect(scan('Pink Lady Slipper in May, Tennessee. Compare Cypripedium acaule. Photo by J. Smith.').hints).toEqual([])
    expect(scan('Lovely day. Royal Palm and Indian Warrior nearby.').hints).toEqual([])
  })
  it('a hint does not count as a flag', () => {
    expect(scanCaption({ text: 'Just past the Oliver place.', lat: at[0], lon: at[1], places: g.places, admin: g.admin })).toEqual([])
  })
})
