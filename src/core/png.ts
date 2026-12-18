// PNG chunks a share card keeps: the image itself and nothing else. A canvas export carries no camera metadata or
// position, but some browsers add colour or density chunks; every chunk that is not the picture is dropped, so the file
// holds pixels only (IHDR, PLTE, tRNS, IDAT, IEND).
const KEEP = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'])
const SIG = [137, 80, 78, 71, 13, 10, 26, 10]

export function pngChunks(b: Uint8Array): string[] {
  const out: string[] = []
  for (let i = 8; i + 8 <= b.length;) {
    const len = ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3]
    out.push(String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]))
    i += 12 + len
  }
  return out
}

/** The same PNG with every chunk but the picture's removed. Throws on a file that is not a PNG. */
export function stripPng(b: Uint8Array): Uint8Array {
  if (b.length < 8 || SIG.some((v, i) => b[i] !== v)) throw new Error('not a PNG')
  const parts: Uint8Array[] = [b.subarray(0, 8)]
  let i = 8, size = 8
  while (i + 8 <= b.length) {
    const len = ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3]
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7])
    const end = i + 12 + len
    if (end > b.length) throw new Error('truncated PNG')
    if (KEEP.has(type)) { parts.push(b.subarray(i, end)); size += end - i }
    i = end
    if (type === 'IEND') break
  }
  const out = new Uint8Array(size); let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
