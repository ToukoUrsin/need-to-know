import { describe, expect, it } from 'vitest'
import { chipOrder, facts } from './Tags'
import { isNamed, namedTaxon, NOT_IDENTIFIED } from './Species'
import type { Flag } from '../core/caption'

const f = (p: Partial<Flag>): Flag => ({ start: 0, end: 1, text: 'x', reason: 'near-place', severity: 'medium', why: '', ...p })

describe('chip facts', () => {
  it('a name found after a word says that word', () => {
    expect(facts(f({ cue: 'behind' }))).toBe('"behind" + a name')
    expect(facts(f({ cue: 'near' }))).toBe('"near" + a name')
  })
  it('never says "near" when the caption did not', () => {
    expect(facts(f({ kind: 'distance' }))).not.toMatch(/near/)
    expect(facts(f({}))).not.toMatch(/near/)
  })
})

describe('chip order', () => {
  it('names that give the spot away first, then nearest first', () => {
    const flags = [f({ text: 'Espoo', km: 14.1 }), f({ text: 'Kalajärvi', severity: 'high', km: 0.1 }), f({ text: 'Nuuksio', km: 8.3 })]
    expect(chipOrder(flags).map(i => flags[i].text)).toEqual(['Kalajärvi', 'Nuuksio', 'Espoo'])
  })
})

describe('a find named in the owner\'s own words', () => {
  it('is not a species', () => {
    const t = namedTaxon('  osprey   nest ')
    expect(t.name).toBe('osprey nest')
    expect(isNamed(t)).toBe(true)
    expect(isNamed({ id: 48, name: 'Calypso bulbosa', rank: 'species' })).toBe(false)
    expect(namedTaxon(NOT_IDENTIFIED).name).toBe('not identified')
  })
})
