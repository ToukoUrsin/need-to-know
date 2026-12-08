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
  it('refuses a file that is not a JPEG', () => expect(() => segments(new Uint8Array([1, 2, 3, 4]))).toThrow())
})
