import { describe, expect, it } from 'vitest'
import { rewrite, type Flag } from './caption'

// The search-box attack (eval/search): searched inside the public square, an area name the rewrite added found the spot
// ("New Hampshire" -> a place 0.4 km from the photo, "Georgia" -> "Georgia's Living Wetlands" at the nature centre).
// So the rewrite adds back only the area names the caption itself had.
const flag = (text: string, name: string): Flag => { const start = text.indexOf(name); return { start, end: start + name.length, text: name, reason: 'named-place', severity: 'high' } as Flag }
const nh = { names: ['Hillsborough County', 'New Hampshire', 'United States'] }
const ms = { names: ['Lafayette County', 'Mississippi', 'United States'] }
const tx = { names: ['Hardin County', 'Texas', 'United States'] }
const nc = { names: ['Brunswick County', 'North Carolina', 'United States'] }
const wa = { names: ['Chelan County', 'Washington', 'United States'] }

describe('the rewrite adds no area name the caption did not have', () => {
  it('no state when the caption named none', () => {
    const t = "Blanding's turtle at New Boston Air Force Base. Credit: USFWS"
    expect(rewrite(t, [flag(t, 'New Boston Air Force Base')], nh)).toBe("Blanding's turtle. Credit: USFWS")
  })
  it('a state inside a flagged name is not the caption naming the state', () => {
    const t = 'A box turtle at the University of Mississippi Field Station.'
    expect(rewrite(t, [flag(t, 'University of Mississippi Field Station')], ms)).toBe('A box turtle.')
  })
  it('a state the caption named on its own comes back after its clause is cut', () => {
    const t = 'Pitcher plants in Big Thicket in east Texas'
    expect(rewrite(t, [flag(t, 'Big Thicket')], tx)).toBe('Pitcher plants. Texas.')
  })
  it('a postal code counts as naming the state', () => {
    const t = 'Venus flytraps at the Boiling Spring Lakes Preserve, NC.'
    expect(rewrite(t, [flag(t, 'Boiling Spring Lakes Preserve')], nc)).toBe('Venus flytraps. North Carolina.')
  })
  it('the month still ends the caption on its own', () => {
    const t = 'Calypso orchids under the firs at the Nason Creek campground.'
    expect(rewrite(t, [flag(t, 'Nason Creek campground')], wa, '239:-604', '2026-06-14')).toBe('Calypso orchids under the firs. June 2026.')
  })
  it('of the states a square straddles, only the ones the caption named', () => {
    const t = 'Persistent trillium on the slope near Panther Creek trail in Georgia'
    expect(rewrite(t, [flag(t, 'Panther Creek trail')], { names: ['Oconee County', 'South Carolina', 'United States'] }, '173:-417')).toBe('Persistent trillium on the slope. Georgia.')
  })
})
