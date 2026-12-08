import { describe, expect, it } from 'vitest'
import { removedBlocks, sameImageData, segments, stripLocation } from './jpeg'

const seg = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]
const txt = (s: string) => [...s].map(c => c.charCodeAt(0))
// A tiny JPEG: JFIF, an EXIF block holding a GPS tag name, a comment, then "image data" ending in EOI.
const scan = [0xff, 0xda, 0, 8, 1, 2, 3, 4, 5, 6, 0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]
const file = new Uint8Array([0xff, 0xd8, ...seg(0xe0, txt('JFIF\0\x01\x01')), ...seg(0xe1, txt('Exif\0\0GPSLatitude 42.3376')), ...seg(0xfe, txt('at Lost Pond Trail')), ...scan])
const has = (b: Uint8Array, s: string) => new TextDecoder('latin1').decode(b).includes(s)

describe('stripLocation', () => {
  it('lists what it removes', () => expect(removedBlocks(file)).toEqual(['EXIF camera details', 'comment']))
  it('removes the GPS and the comment, keeps the picture byte for byte', () => {
    const out = stripLocation(file, {})
    expect(has(out, 'GPSLatitude')).toBe(false)
    expect(has(out, 'Lost Pond')).toBe(false)
    expect(sameImageData(file, out)).toBe(true)
    expect(segments(out).map(s => s.label)).toEqual(['JFIF', 'image data'])
  })
  it('adds back only the credit', () => {
    const out = stripLocation(file, { artist: 'A. Botanist', copyright: 'CC BY 4.0' })
    expect(has(out, 'A. Botanist')).toBe(true)
    expect(has(out, 'GPSLatitude')).toBe(false)
    expect(sameImageData(file, out)).toBe(true)
  })
  it('drops an MPF block and an extra image after the end marker, keeps the colour profile', () => {
    const extra = [0xff, 0xd8, ...seg(0xe1, txt('Exif\0\0GPSLatitude 42.3376')), ...scan]
    const phone = new Uint8Array([0xff, 0xd8, ...seg(0xe0, txt('JFIF\0\x01\x01')), ...seg(0xe2, txt('ICC_PROFILE\0\x01\x01')), ...seg(0xe2, txt('MPF\0II*\0')), ...scan, ...extra])
    expect(removedBlocks(phone)).toEqual(['APP2', 'extra image after the photo'])
    const out = stripLocation(phone, {})
    expect(has(out, 'GPSLatitude')).toBe(false)
    expect(has(out, 'MPF')).toBe(false)
    expect(has(out, 'ICC_PROFILE')).toBe(true)
    expect(sameImageData(phone, out)).toBe(true)
    expect(out.length).toBe(2 + 11 + 18 + scan.length)
  })
  it('drops bytes trailing the end marker', () => {
    const t = new Uint8Array([...file, ...txt('42.3376,-71.4243')])
    expect(removedBlocks(t)).toContain('data after the end of the image')
    expect(has(stripLocation(t, {}), '42.3376')).toBe(false)
  })
  it('keeps every scan of a progressive file', () => {
    const second = [...seg(0xc4, [0x10, 1, 2, 3]), 0xff, 0xda, 0, 8, 1, 2, 3, 4, 5, 6, 0x77, 0xff, 0xd0, 0x88, 0xff, 0xd9]
    const prog = new Uint8Array([0xff, 0xd8, ...seg(0xe0, txt('JFIF\0\x01\x01')), ...scan.slice(0, -2), ...second])
    const out = stripLocation(prog, {})
    expect(out.length).toBe(prog.length)
    expect(sameImageData(prog, out)).toBe(true)
  })
  it('refuses a file that is not a JPEG', () => expect(() => segments(new Uint8Array([1, 2, 3, 4]))).toThrow())
})
