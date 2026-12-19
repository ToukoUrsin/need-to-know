// Fixes from the eleventh judge round (19.12.2026).
// 1. Distances: "the Sudbury River" was 11.5 km "from where you stood" on the sample photo. The river runs 2.4 km east of it; the
//    11.5 km was to a pond of the river mapped as "The Sudbury River", whose name ("The …") was not tied to the river's pieces.
//    A line or an area is measured to the nearest point of its nearest piece, never to a label node; a long line whose box holds
//    the point, and a Wikipedia point for a river, give no number.
// 2. Kind labels: "about 200 m past the Atsion Recreation Area" was labelled OPENSTREETMAP · HAMLET (the hamlet Atsion). The site
//    word decides the kind; OpenStreetMap maps it as landuse=recreation_ground, which the live query now asks for.
// 3. The rewrite: what follows a place in its clause stays when it goes on about the find ("…were in full bloom"); a habitat
//    noun owned by the place stays ("on the shore of Lake Cochituate" keeps "on the shore").
// Stored place names: production cell_places of the two squares, read 2026-12-19 (src/core/fixtures/*.gaz.json).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { featureDistance, featureKey, refineFlags, rewrite, scanCaptionFull, shapeNames, type Place } from './caption'
import { geometryQuery, joinRings, nearestKm, parseShapes, type Pt } from './nearest'
import { osmKind, parseOverpass, overpassQuery, overpassQueryParts } from './gazetteer'
import { facts } from '../ui/Tags'
import { cellOf } from './geo'

const load = (n: string) => {
  const j = JSON.parse(readFileSync(new URL('./fixtures/' + n + '.gaz.json', import.meta.url), 'utf8'))
  return { ...j, places: j.places.map((r: any[]) => ({ name: r[0], lat: r[1], lon: r[2], kind: r[3], source: r[4], ...(r[5] ? { bbox: r[5] } : {}) })) as Place[] }
}
const nj = load('atsion'), ma = load('framingham')
const species = ['Sarracenia purpurea', 'purple pitcher plant']
const scan = (g: any, text: string) => scanCaptionFull({ text, lat: g.at[0], lon: g.at[1], places: g.places, admin: g.admin, species })
const clean = (g: any, text: string) => { const r = scan(g, text); return rewrite(text, r.flags, g.admin, g.cell) }

// the judges' own captions, word for word
const TAM_NJ = 'Pitcher plants along the Batsto River near Atsion Lake, about 200 m past the Atsion Recreation Area beach, just off Route 206.'
const TAM_MA = 'Saw them on the boardwalk by the Sudbury River below Nobscot Hill, near Callahan State Park, ten minutes from the Framingham Centre train station.'
const PM_MA = 'Pitcher plants on the shore of Lake Cochituate, a few minutes past the Callahan State Park parking lot in Framingham. Look for the third pool past the gate.'

describe('a river is measured to its nearest piece (judge r11)', () => {
  it('"the Sudbury River" on the sample photo is the river (longer than the square, named with Nobscot Hill), not a reservoir 11.5 km off', () => {
    const f = scan(ma, TAM_MA).flags.find(x => /Sudbury/.test(x.text))!
    expect(f.text).toBe('Sudbury River')
    expect(f.kind).toBe('river')
    expect(f.name).toBe('Sudbury River')
    expect(f.why).toMatch(/longer than the square, named with a site on it/)
    expect(f.km).toBeLessThan(3)
  })
  it("its shape from the map gives the distance to the river's nearest point", () => {
    const fl = scan(ma, TAM_MA).flags
    expect(shapeNames(fl)).toContain('Sudbury River')
    // one way of the river as OpenStreetMap maps it (its ends; the stored box of this way is 1.4 km from the photo, the line 2.3 km)
    const shapes = new Map([['Sudbury River', { lines: [[[42.3126511, -71.4184484], [42.3254668, -71.4019283]] as Pt[]], rings: [] }]])
    const f = refineFlags(fl, ma.at[0], ma.at[1], shapes).find(x => x.name === 'Sudbury River')!
    expect(f.exact).toBe(true)
    expect(f.km).toBeGreaterThan(2.1); expect(f.km).toBeLessThan(2.4)
    expect(f.why).toMatch(/its nearest point is 2\.\d km from where you stood/)
  })
  it('"The Sudbury River" and "Sudbury River" are one feature', () => {
    expect(featureKey('The Sudbury River')).toBe(featureKey('Sudbury River'))
    expect(featureKey('the Hop Brook')).toBe(featureKey('Hop Brook'))
  })
  it('the Batsto River is measured to the edge of its mapped course (3.5 km west of it), the lake to its outline', () => {
    const fl = scan(nj, TAM_NJ).flags
    expect(fl.find(x => x.text === 'Batsto River')?.km).toBe(3.5)
    expect(fl.find(x => x.text === 'Atsion Lake')?.km).toBeLessThan(0.6)
  })
  const at = [42.3376, -71.4243] as const
  const piece = (o: Partial<Place>): Place => ({ name: 'Test River', lat: 0, lon: 0, kind: 'river', source: 'osm', ...o })
  it('a long river whose box holds the point gives no number (the nearest bank may be kilometres off)', () => {
    const r = featureDistance(at[0], at[1], [piece({ bbox: [42.2, -71.6, 42.5, -71.3], lat: 42.35, lon: -71.45 })])
    expect(r.km).toBeNull()
    expect(r.why).toMatch(/river that runs through this part of the square/)
  })
  it('a small piece nearby gives the number even when a long piece\'s box holds the point', () => {
    const r = featureDistance(at[0], at[1], [piece({ bbox: [42.2, -71.6, 42.5, -71.3] }), piece({ bbox: [42.3370, -71.4250, 42.3380, -71.4246] })])
    expect(r.km).toBeLessThan(0.5)
  })
  it('a Wikipedia point for a river (its mouth) gives no number', () => {
    expect(featureDistance(at[0], at[1], [piece({ source: 'wikipedia', kind: 'wikipedia', lat: 42.46, lon: -71.36 })]).km).toBeNull()
  })
  it('a park outline is measured to its edge, and inside it is 0', () => {
    expect(featureDistance(at[0], at[1], [piece({ kind: 'park', bbox: [42.33, -71.43, 42.34, -71.42] })]).km).toBe(0)
    const out = featureDistance(at[0], at[1], [piece({ kind: 'park', bbox: [42.35, -71.43, 42.36, -71.42] })]).km!
    expect(out).toBeGreaterThan(1.3); expect(out).toBeLessThan(1.5)
  })
  it('a peak or a spring (a point on the map) is measured to that point', () => {
    expect(featureDistance(at[0], at[1], [piece({ name: 'Nobscot Hill', kind: 'peak', lat: 42.3458, lon: -71.4492 })]).km).toBeCloseTo(2.2, 1)
  })
})

describe('a site is labelled by what it is, not by the hamlet it is named after (judge r11)', () => {
  it('"Atsion Recreation Area" is a recreation area named after the hamlet Atsion', () => {
    const f = scan(nj, TAM_NJ).flags.find(x => /Recreation Area/.test(x.text))!
    expect(f.kind).toBe('recreation area')
    expect(f.base).toBe('hamlet')
    expect(facts(f)).toBe('recreation area · named after a hamlet on OpenStreetMap')
    expect(facts(f)).not.toMatch(/^OpenStreetMap · hamlet/i)
  })
  it('the kind comes from the tag that says what a place is', () => {
    expect(osmKind({ name: 'Atsion Recreation Area', landuse: 'recreation_ground' })).toBe('recreation_ground')
    expect(osmKind({ name: 'X', place: 'hamlet', boundary: 'administrative' })).toBe('hamlet')
    expect(osmKind({ name: 'X', boundary: 'protected_area', natural: 'wood' })).toBe('protected_area')
    expect(osmKind({ name: 'X', leisure: 'park', place: 'locality' })).toBe('park')
    expect(osmKind({ name: 'X', landuse: 'forest' })).toBe('forest')
  })
  it('the live query asks for recreation grounds, and its two parts still ask for exactly what it asks', () => {
    const c = cellOf(39.7412, -74.7215)
    expect(overpassQuery(c)).toMatch(/recreation_ground/)
    const [core, detail] = overpassQueryParts(c)
    expect(core).not.toMatch(/"leisure"~"\^\(park/)
    expect(detail).toMatch(/"leisure"~"\^\(park\|recreation_ground\)\$"/)
    expect(parseOverpass({ elements: [{ type: 'way', bounds: { minlat: 39.738, minlon: -74.732, maxlat: 39.740, maxlon: -74.728 }, tags: { name: 'Atsion Recreation Area', landuse: 'recreation_ground' } }] })[0].kind).toBe('recreation_ground')
  })
})

describe('the rewrite keeps what is not about the place (judge r11)', () => {
  it("the PM judge's caption keeps \"on the shore\" and the sentence after", () => {
    expect(clean(ma, PM_MA)).toBe('Pitcher plants on the shore. Look for the third pool past the gate.')
  })
  it("the TAM judge's Pine Barrens caption: every phrase after the plant names a place or a distance from one", () => {
    expect(clean(nj, TAM_NJ)).toBe('Pitcher plants.')
  })
  it("the TAM judge's sample caption keeps the boardwalk", () => {
    expect(clean(ma, TAM_MA)).toBe('Saw them on the boardwalk.')
  })
  it('a verb after the place keeps the rest of the clause', () => {
    expect(clean(nj, 'Pitcher plants by the Batsto River were in full bloom, about forty of them.')).toBe('Pitcher plants were in full bloom, about forty of them.')
    expect(clean(nj, 'Pitcher plants near Atsion Lake growing in wet sand with sundews.')).toBe('Pitcher plants growing in wet sand with sundews.')
  })
  it('"with" after a place and a noun of the place keeps what comes with it', () => {
    expect(clean(nj, 'Sundews in the Atsion Lake bog with pitcher plants all around.')).toBe('Sundews with pitcher plants all around.')
  })
  it('a preposition after the place still starts another place phrase, which goes', () => {
    expect(clean(ma, 'Pitcher plants on the shore of Lake Cochituate in Framingham, June 2026.')).toBe('Pitcher plants on the shore, June 2026.')
    expect(clean(ma, 'Pitcher plants past the Callahan State Park parking lot near the dam.')).toBe('Pitcher plants.')
  })
})

describe('the nearest point of a shape (core/nearest)', () => {
  const at = [42.3376, -71.4243] as const
  it('a line: to the nearest point of its nearest segment', () => {
    const r = nearestKm(at[0], at[1], { lines: [[[42.3126511, -71.4184484], [42.3254668, -71.4019283]]], rings: [] })!
    expect(r.km).toBeGreaterThan(2.1); expect(r.km).toBeLessThan(2.4)
  })
  it('an outline: 0 inside, else to its edge', () => {
    const ring: Pt[] = [[42.33, -71.43], [42.34, -71.43], [42.34, -71.42], [42.33, -71.42], [42.33, -71.43]]
    expect(nearestKm(at[0], at[1], { lines: [], rings: [ring] })).toEqual({ km: 0, inside: true })
    const far: Pt[] = ring.map(([la, lo]) => [la + 0.02, lo] as Pt)
    expect(nearestKm(at[0], at[1], { lines: [], rings: [far] })!.km).toBeCloseTo((42.35 - 42.3376) * 111.195, 1)
  })
  it('a park made of several ways is joined into one outline', () => {
    const r = joinRings([[[0, 0], [0, 1]], [[1, 1], [0, 1]], [[1, 1], [1, 0], [0, 0]]])
    expect(r.rings.length).toBe(1); expect(r.open.length).toBe(0)
  })
  it('reads Overpass shapes: a loop path stays a line, a park relation becomes an outline', () => {
    const s = parseShapes({ elements: [
      { type: 'way', tags: { name: 'Loop Trail', highway: 'path' }, geometry: [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }, { lat: 1, lon: 1 }, { lat: 0, lon: 0 }] },
      { type: 'relation', tags: { name: 'Big Park', type: 'multipolygon', leisure: 'park' }, members: [
        { type: 'way', role: 'outer', geometry: [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }] }, { type: 'way', role: 'outer', geometry: [{ lat: 0, lon: 1 }, { lat: 1, lon: 1 }, { lat: 0, lon: 0 }] }] },
    ] })
    expect(s.get('Loop Trail')).toEqual({ lines: [[[0, 0], [0, 1], [1, 1], [0, 0]]], rings: [] })
    expect(s.get('Big Park')!.rings.length).toBe(1)
  })
  it('the query carries the names and the square, never the point', () => {
    const q = geometryQuery(cellOf(at[0], at[1]), ['Sudbury River', 'Joe\'s "Pond"'])
    expect(q).toContain('way["name"="Sudbury River"](42.1500,-71.6500,42.4500,-71.3500)')
    expect(q).toContain('\\"Pond\\"')
    expect(q).not.toMatch(/42\.3376|71\.4243/)
  })
})
