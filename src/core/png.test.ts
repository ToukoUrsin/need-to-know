import { describe, expect, it } from 'vitest'
import { pngChunks, stripPng } from './png'

// a minimal PNG made of the chunks named, each with a few bytes of data (CRCs are not checked by the stripper)
function png(types: string[]): Uint8Array {
  const parts: number[] = [137, 80, 78, 71, 13, 10, 26, 10]
  for (const t of types) {
    const data = t === 'IEND' ? [] : [1, 2, 3, 4]
    parts.push(0, 0, 0, data.length, ...[...t].map(c => c.charCodeAt(0)), ...data, 9, 9, 9, 9)
  }
  return new Uint8Array(parts)
}

describe('stripPng', () => {
  it('keeps the picture chunks and drops text, EXIF, colour and density chunks', () => {
    const b = png(['IHDR', 'sRGB', 'gAMA', 'pHYs', 'tEXt', 'eXIf', 'iTXt', 'IDAT', 'zTXt', 'IDAT', 'IEND'])
    expect(pngChunks(stripPng(b))).toEqual(['IHDR', 'IDAT', 'IDAT', 'IEND'])
  })
  it('leaves a clean file byte for byte', () => {
    const b = png(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'])
    expect([...stripPng(b)]).toEqual([...b])
  })
  it('drops anything after IEND', () => {
    const b = png(['IHDR', 'IDAT', 'IEND', 'tEXt'])
    expect(pngChunks(stripPng(b))).toEqual(['IHDR', 'IDAT', 'IEND'])
  })
  it('refuses a file that is not a PNG', () => {
    expect(() => stripPng(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0]))).toThrow()
  })
})
