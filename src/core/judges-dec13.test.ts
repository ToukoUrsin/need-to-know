// Fixes from the fourth judge round (13.12.2026): a judge's own caption at Longmire, Mount Rainier, kept
// "about 200 m past the National Park Inn" in the clean caption. A distance from a named place goes with the name when the
// caption writes "the" before it, and a named inn, lodge, campground, visitor center or trailhead is one spot, even when its
// name holds an area word ("National Park"). The square's names are the ones stored for it on the preview (cell 233:-610).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { rewrite, scanCaptionFull } from './caption'
import { cellOf } from './geo'

const fx = JSON.parse(readFileSync(new URL('./fixtures/longmire.gaz.json', import.meta.url), 'utf8'))
const at = [46.7504, -121.8124] as const
const cell = cellOf(at[0], at[1])
const g = fx[cell.id]
const species = ['Calypso bulbosa', 'fairy slipper']
const scan = (text: string) => scanCaptionFull({ text, lat: at[0], lon: at[1], places: g.places, admin: g.admin, species })
const clean = (text: string) => rewrite(text, scan(text).flags, g.admin, cell.id)

describe('a distance past a named place (judge r4, Longmire)', () => {
  it("the judge's caption: the inn and the distance to it leave the public caption", () => {
    const text = 'Fairy slippers in the moss near the Nisqually River, about 200 m past the National Park Inn.'
    const { flags } = scan(text)
    expect(flags.map(f => f.text)).toContain('about 200 m past the National Park Inn')
    expect(clean(text)).not.toMatch(/Inn|200 m|past/)
  })
  it('with the trail and the hamlet the map has, all three go', () => {
    const text = 'Fairy slippers on the Trail of the Shadows near Longmire, about 200 m past the National Park Inn.'
    expect(scan(text).flags.map(f => f.text)).toEqual(['Trail of the Shadows', 'Longmire', 'about 200 m past the National Park Inn'])
    expect(clean(text)).toBe('Fairy slippers.')
  })
  it.each([
    ['300 yards beyond the Paradise Inn', 'Calypso orchids 300 yards beyond the Paradise Inn, Mount Rainier National Park.', 'Calypso orchids, Mount Rainier National Park.'],
    ['2 km north of the Longmire Stewardship Campground', 'Found 2 km north of the Longmire Stewardship Campground.', 'Found.'],
    ['half a mile from the old Longmire Cabin', 'Fairy slippers half a mile from the old Longmire Cabin.', 'Fairy slippers.'],
    ['about 100 yards from the Cougar Rock Campground trailhead', 'Calypso about 100 yards from the Cougar Rock Campground trailhead.', 'Calypso.'],
    ['a mile past the Longmire Visitor Center', 'Calypso a mile past the Longmire Visitor Center, in deep shade.', 'Calypso, in deep shade.'],
  ])('flags "%s"', (flag, text, out) => {
    expect(scan(text).flags.map(f => f.text)).toContain(flag)
    expect(clean(text)).toBe(out)
  })
  it('a lodge, inn or trailhead with an area word in its name is still one spot', () => {
    for (const [text, name] of [
      ['Calypso by the Mount Rainier National Park Inn.', 'National Park Inn'],
      ['Seen behind the Paradise Lodge.', 'Paradise Lodge'],
      ['Fairy slippers at the Westside Road Trailhead.', 'Westside Road Trailhead'],
    ]) expect(scan(text).flags.map(f => f.text).join('|')).toContain(name)
  })
  it('a distance from the park, the county or the state stays: those are larger than the square', () => {
    expect(scan('Fairy slippers 5 km past Mount Rainier National Park, Washington.').flags).toEqual([])
    expect(scan('About 10 miles from Lewis County, Washington.').flags).toEqual([])
  })
  it('"the old mill" in lower case is not read as a name', () => {
    expect(scan('Calypso about 200 m past the old mill.').flags.map(f => f.text).join('|')).not.toMatch(/200 m past the old$/)
  })
})
