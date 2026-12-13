// Fix from the fifth judge round (13.12.2026): the clean caption repeated the date. A caption that ends
// ", <place>, June 2026." lost the place and kept its own ", June 2026.", and the rewrite then added the month the photo was
// taken: "Purple pitchers, June 2026. June 2026." (and in Finland "Calypso orchids flowering, June 2026. June 2026.").
// The month is now added once, and only when what is left of the caption does not already say when.
import { describe, expect, it } from 'vitest'
import { hasDate, rewrite, type Flag } from './caption'

const flag = (text: string, name: string): Flag => { const start = text.indexOf(name); if (start < 0) throw new Error(name); return { start, end: start + name.length, text: name, reason: 'named-place', severity: 'high' } as Flag }
const flags = (text: string, names: string[]) => names.map(n => flag(text, n))
const count = (s: string, sub: string) => s.split(sub).length - 1
const ma = { names: ['Norfolk County', 'Massachusetts', 'United States'] }
const fi = { names: ['Pohjois-Karjala', 'Finland'] }
const wa = { names: ['Chelan County', 'Washington', 'United States'] }
const WHEN = '2026-06-14'

describe('the date is added once (judge r5)', () => {
  it("the judge's caption: ', Canton, June 2026.' keeps its own date and gets no second one", () => {
    const t = 'Purple pitchers at the Ponkapoag Bog boardwalk off Randolph Avenue, Canton, June 2026.'
    const out = rewrite(t, flags(t, ['Ponkapoag Bog boardwalk', 'Randolph Avenue', 'Canton']), ma, undefined, WHEN)
    expect(out).toBe('Purple pitchers, June 2026.')
  })
  it("the judge's Finland caption", () => {
    const t = 'Calypso orchids flowering at Patvinsuo, Lieksa, June 2026.'
    const out = rewrite(t, flags(t, ['Patvinsuo', 'Lieksa']), fi, undefined, WHEN)
    expect(count(out, 'June 2026')).toBe(1)
    expect(out).toBe('Calypso orchids flowering, June 2026.')
  })
  it.each([
    '14 June 2026', 'June 14, 2026', 'June 14th 2026', 'Jun 2026', 'Jun. 14', '6/14/2026', '14.6.2026', '2026-06-14', 'June 2026', 'summer 2026',
  ])('a caption that already ends with "%s" ends with it once', date => {
    const t = `Calypso orchids at the Nason Creek campground, ${date}.`
    const out = rewrite(t, flags(t, ['Nason Creek campground']), wa, '239:-604', WHEN)
    expect(out).toBe(`Calypso orchids, ${date}.`)
  })
  it("the caption's own date stands, even when the photo's month differs", () => {
    const t = 'Calypso orchids at the Nason Creek campground, May 2025.'
    expect(rewrite(t, flags(t, ['Nason Creek campground']), wa, '239:-604', WHEN)).toBe('Calypso orchids, May 2025.')
  })
  it('a caption that names the month already gets no "June 2026"', () => {
    const t = 'Calypso orchids in June, under the firs at the Nason Creek campground.'
    const out = rewrite(t, flags(t, ['Nason Creek campground']), wa, '239:-604', WHEN)
    expect(out).not.toContain('2026')
    expect(count(out, 'June')).toBe(1)
  })
  it('a state and a date the caption had: both once', () => {
    const t = 'Calypso orchids at the Nason Creek campground, Washington, June 2026.'
    const out = rewrite(t, flags(t, ['Nason Creek campground']), wa, '239:-604', WHEN)
    expect(count(out, 'June 2026')).toBe(1)
    expect(count(out, 'Washington')).toBe(1)
  })
  it('a date the flag took with it is added back once', () => {
    const t = 'Calypso orchids under the firs at the Nason Creek campground on June 14.'
    const out = rewrite(t, flags(t, ['Nason Creek campground']), wa, '239:-604', WHEN)
    expect(count(out, 'June')).toBe(1)
  })
  it('no date in the caption: the month is still added, once', () => {
    const t = 'Calypso orchids under the firs at the Nason Creek campground.'
    expect(rewrite(t, flags(t, ['Nason Creek campground']), wa, '239:-604', WHEN)).toBe('Calypso orchids under the firs. June 2026.')
  })
  it('a height or a count is not a year', () => {
    const t = 'Calypso orchids at 1950 m, about 1200 plants, under the firs at the Nason Creek campground.'
    const out = rewrite(t, flags(t, ['Nason Creek campground']), wa, '239:-604', WHEN)
    expect(out.endsWith('June 2026.')).toBe(true)
    expect(count(out, 'June 2026')).toBe(1)
  })
  it('running the rewrite on its own output adds nothing', () => {
    const t = 'Calypso orchids under the firs at the Nason Creek campground.'
    const once = rewrite(t, flags(t, ['Nason Creek campground']), wa, '239:-604', WHEN)
    const t2 = once + ' Near Nason Creek campground.'
    const twice = rewrite(t2, flags(t2, ['Nason Creek campground']), wa, '239:-604', WHEN)
    expect(count(twice, 'June 2026')).toBe(1)
  })
})

describe('hasDate', () => {
  it.each([
    ['June 2026', true], ['seen in 2026', true], ['3rd of Jun.', true], ['Sept 3', true], ['14.6.26', true],
    ['in June', true], ['Calypso at 1950 m', false], ['about 2000 ft up', false], ['Route 66', false], ['Under the firs', false],
  ])('%s -> %s', (text, want) => expect(hasDate(text, WHEN)).toBe(want))
  it('the month of the photo only counts when it is that month', () => expect(hasDate('in May', WHEN)).toBe(false))
})
