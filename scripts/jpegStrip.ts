// A JPEG with every metadata block cut out: only the image data and its tables stay (APP0/JFIF kept; APP1..APP15 and
// comments dropped). The picture data is not re-encoded.
export function noMetadata(b: Uint8Array): Uint8Array {
  const out: Uint8Array[] = [b.subarray(0, 2)]
  let i = 2
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('not a marker at ' + i)
    const m = b[i + 1]
    if (m === 0xda) { let end = b.length; while (end > i + 2 && !(b[end - 2] === 0xff && b[end - 1] === 0xd9)) end--; out.push(b.subarray(i, end)); break }
    const len = (b[i + 2] << 8) | b[i + 3]
    const keep = !((m >= 0xe1 && m <= 0xef) || m === 0xfe)
    if (keep) out.push(b.subarray(i, i + 2 + len))
    i += 2 + len
  }
  const n = out.reduce((s, x) => s + x.length, 0), r = new Uint8Array(n); let at = 0
  for (const x of out) { r.set(x, at); at += x.length }
  return r
}
