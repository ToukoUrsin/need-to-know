import { describe, expect, it } from 'vitest'
import { rewrite, type Flag } from './caption'

const flag = (text: string, name: string): Flag => { const start = text.indexOf(name); return { start, end: start + name.length, text: name, reason: 'named-place', severity: 'high' } as Flag }
const admin = (state: string) => ({ names: ['Some County', state, 'United States'] })
const fix = (text: string, names: string[], state = 'North Carolina') => rewrite(text, names.map(n => flag(text, n)), admin(state))

describe('rewrite leaves a sentence a person would post', () => {
  it('drops the modifier and the feature word with the place', () => {
    expect(fix("Gray's lily on the Appalachian Trail just below the Max Patch summit.", ['Appalachian Trail', 'Max Patch'])).toBe("Gray's lily (North Carolina, United States).")
  })
  it('drops "just inside the" and the road', () => {
    expect(fix('Venus flytraps in the wet savanna off NC 211, just inside the Green Swamp Preserve. Traps wide open today.', ['NC 211', 'Green Swamp Preserve']))
      .toBe('Venus flytraps in the wet savanna. Traps wide open today (North Carolina, United States).')
  })
  it('drops feature nouns after two names', () => {
    expect(rewrite('Calypso orchids by the Kiutaköngäs rapids on the Karhunkierros trail, Kuusamo.', ['Kiutaköngäs', 'Karhunkierros'].map(n => flag('Calypso orchids by the Kiutaköngäs rapids on the Karhunkierros trail, Kuusamo.', n)), { names: ['Kuusamo', 'Finland'] }))
      .toBe('Calypso orchids, Kuusamo.')
  })
  it('drops the state code that came with a town', () => {
    expect(fix("Pink lady's slippers in the woods behind the houses on Chestnut Street, Amherst MA.", ['Chestnut Street', 'Amherst'], 'Massachusetts'))
      .toBe("Pink lady's slippers in the woods behind the houses (Massachusetts, United States).")
  })
})
