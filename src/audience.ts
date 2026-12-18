// The find page's "Ask the database yourself" buttons: what an answer means, read from the answer itself (did it arrive, its
// HTTP status, its rows). A network failure says so; it is never shown as a row level security result.
export type Who = 'out' | 'stranger' | 'friend' | 'member'
export interface Outcome {
  /** no answer at all (the request never got a response) */
  network: boolean
  /** the HTTP status, when there was one */
  status: number | null
  /** the rows of a 2xx answer */
  rows: unknown[] | null
  code?: string | null
  /** the demo account's sign-in failed, so the table was never asked */
  signInFailed?: boolean
}
export type Kind = 'network' | 'server' | 'signin' | 'refused' | 'empty' | 'row' | 'unexpected'

export function explain(who: Who, o: Outcome): { kind: Kind; text: string } {
  if (o.network) return { kind: 'network', text: "Network problem: couldn't reach the server, so there is no answer yet. This says nothing about who may read the point." }
  if (o.status !== null && o.status >= 500) return { kind: 'server', text: `The server failed (HTTP ${o.status}). That is not an answer about access: try again.` }
  if (o.signInFailed) return { kind: 'signin', text: `The demo account could not sign in (${o.status ? 'HTTP ' + o.status : 'no status'}), so the table was not asked.` }
  if (o.status === 401 || o.status === 403) return {
    kind: 'refused',
    text: who === 'out' ? 'Refused: the signed-out role has no grant on the table at all.'
      : `Refused with HTTP ${o.status}${o.code ? ' (code ' + o.code + ')' : ''}: the database did not accept this request.`,
  }
  if (o.status !== null && o.status >= 200 && o.status < 300 && Array.isArray(o.rows)) {
    if (o.rows.length === 0) return {
      kind: 'empty',
      text: who === 'stranger' ? 'Row level security filtered the row out: this account was never invited.'
        : who === 'friend' ? 'No row: the demo friend is not invited to this find.'
        : who === 'member' ? 'No row: the demo member is not a member of this journal.'
        : 'Unexpected: the signed-out role was let in, but no row came back.',
    }
    return {
      kind: 'row',
      text: who === 'friend' ? 'The invited friend gets the exact point.'
        : who === 'member' ? `The journal member gets the exact point of ${o.rows.length === 1 ? 'the find' : 'all ' + o.rows.length + ' finds'}: one invite, the whole journal.`
        : who === 'stranger' ? 'Unexpected: this account should see nothing, but the point came back.'
        : 'Unexpected: the signed-out role got the point.',
    }
  }
  return { kind: 'unexpected', text: `Unexpected answer: ${o.status === null ? 'no status' : 'HTTP ' + o.status}${o.code ? ', code ' + o.code : ''}.` }
}

/** The answer line of the proof block: the status as it came back, or that none came back. */
export const statusLine = (o: Outcome) => o.network ? '→ no response (network error)' : '→ HTTP ' + (o.status ?? '?')
