import { describe, expect, it } from 'vitest'
import { explain, statusLine, type Outcome } from './audience'

const net: Outcome = { network: true, status: null, rows: null }
const o = (status: number, rows: unknown[] | null = null, code: string | null = null): Outcome => ({ network: false, status, rows, code })
const point = [{ lat: 35.7, lon: -79.0 }]

describe('what a demo answer means comes from the answer itself', () => {
  it('401: refused, for the signed-out role a missing grant', () => {
    expect(explain('out', o(401, null, '42501'))).toEqual({ kind: 'refused', text: 'Refused: the signed-out role has no grant on the table at all.' })
    expect(explain('stranger', o(401)).kind).toBe('refused')
    expect(explain('stranger', o(401)).text).not.toMatch(/row level security|never invited/i)
  })
  it('200 with no rows: row level security for the stranger, not invited for the friend', () => {
    expect(explain('stranger', o(200, []))).toEqual({ kind: 'empty', text: 'Row level security filtered the row out: this account was never invited.' })
    expect(explain('friend', o(200, []))).toEqual({ kind: 'empty', text: 'No row: the demo friend is not invited to this find.' })
    expect(explain('out', o(200, [])).text).toMatch(/^Unexpected/)
  })
  it('200 with a row: the friend gets the point; for anyone else it is flagged as unexpected', () => {
    expect(explain('friend', o(200, point))).toEqual({ kind: 'row', text: 'The invited friend gets the exact point.' })
    expect(explain('stranger', o(200, point)).text).toMatch(/^Unexpected/)
    expect(explain('out', o(200, point)).text).toMatch(/^Unexpected/)
  })
  it('a network error is a network error for every audience, never an access answer', () => {
    for (const who of ['out', 'stranger', 'friend'] as const) {
      const e = explain(who, net)
      expect(e.kind).toBe('network')
      expect(e.text).toMatch(/^Network problem: couldn't reach the server/)
      expect(e.text).not.toMatch(/row level security|not invited|never invited|no grant/i)
    }
    // a failed sign-in of the demo account that never got an answer is a network error too
    expect(explain('friend', { ...net, signInFailed: true }).kind).toBe('network')
    expect(statusLine(net)).toBe('→ no response (network error)')
  })
  it('5xx: a server fault, not an access answer', () => {
    for (const s of [500, 502, 503, 504]) {
      const e = explain('stranger', o(s))
      expect(e.kind).toBe('server')
      expect(e.text).toContain('HTTP ' + s)
      expect(e.text).not.toMatch(/row level security|never invited/i)
    }
    expect(explain('friend', o(503)).text).not.toMatch(/not invited/)
    expect(statusLine(o(503))).toBe('→ HTTP 503')
  })
  it('a demo sign-in the server refused: the table was not asked', () => {
    expect(explain('stranger', { network: false, status: 401, rows: null, signInFailed: true }).kind).toBe('signin')
  })
  it('anything else is named by its status, not guessed', () => {
    expect(explain('stranger', o(404, null, 'PGRST205'))).toEqual({ kind: 'unexpected', text: 'Unexpected answer: HTTP 404, code PGRST205.' })
    expect(explain('friend', o(200, null)).kind).toBe('unexpected')
  })
})
