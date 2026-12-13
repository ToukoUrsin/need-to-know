// Every request the app sends to its backend goes through this fetch. A request that got no answer at all (a network failure:
// offline, a dropped connection, DNS) is sent again at most twice, 0.4 s and then 1.2 s later, but only when sending it twice
// cannot do anything twice:
//  - reads (GET, HEAD) and DELETE;
//  - the inserts the app makes with its own random id or token (finds, find_secrets, find_invites): a second copy of a row that
//    already landed is refused by the primary key (HTTP 409 WRITE_CONFLICT), and the app reads the row back and counts it as
//    saved when it is there (src/actions.ts);
//  - accept_invite: one invite gives one person one use, so a second copy is refused ("already used"); the row lock that makes
//    two people racing for one link end with one winner is unchanged (migrations/20261211140000_demo_sandbox.sql);
//  - the account check upsert (resolution=merge-duplicates), remember_places (on conflict do nothing), owns_find (a read);
//  - sign-in, sign-out (a second session at most) and sign-up (a second sign-up of the same e-mail is refused, and the app then
//    signs in with the same password).
// A gateway that answers 429, or 502/503/504 to a read, is asked again within the same two retries (the client's own transport
// retry is turned off in backend.ts, so the two retries are the only ones).
export const RETRY_DELAYS_MS = [400, 1200]

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

const urlOf = (input: RequestInfo | URL) => typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
const methodOf = (input: RequestInfo | URL, init?: RequestInit) =>
  (init?.method ?? (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase()
function headerOf(input: RequestInfo | URL, init: RequestInit | undefined, name: string): string {
  const h = init?.headers ?? (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined)
  if (!h) return ''
  if (h instanceof Headers) return h.get(name) ?? ''
  if (Array.isArray(h)) return h.find(([k]) => k.toLowerCase() === name)?.[1] ?? ''
  for (const [k, v] of Object.entries(h)) if (k.toLowerCase() === name) return String(v)
  return ''
}

const SAFE_POST = [
  /\/rest\/(finds|find_secrets|find_invites)(\?|$)/,
  /\/rest\/rpc\/(accept_invite|invite_opened_by_me|owns_find|remember_places)(\?|$)/,
  /\/auth\/(sign-in\/email|sign-up\/email|sign-out|get-session)(\?|$)/,
]

/** May this request be sent a second time after it got no answer? */
export function mayResend(input: RequestInfo | URL, init?: RequestInit): boolean {
  const method = methodOf(input, init), url = urlOf(input)
  if (method === 'GET' || method === 'HEAD' || method === 'DELETE') return true
  if (method !== 'POST') return false
  if (/\/rest\/inat_checks(\?|$)/.test(url)) return headerOf(input, init, 'prefer').includes('resolution=merge-duplicates')
  return SAFE_POST.some(r => r.test(url))
}

const aborted = (e: unknown, init?: RequestInit) => !!init?.signal?.aborted || (e as any)?.name === 'AbortError'
const transient = (r: Response, method: string) => r.status === 429 || ([502, 503, 504].includes(r.status) && (method === 'GET' || method === 'HEAD' || r.headers.get('retry-after') !== null))

export function makeRetryFetch(base: Fetch = (i, o) => fetch(i, o), sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))): Fetch {
  return async (input, init) => {
    const again = mayResend(input, init), method = methodOf(input, init)
    // a Request's body can be read once, so every attempt sends its own copy
    const send = () => base(typeof Request !== 'undefined' && input instanceof Request ? input.clone() : input, init)
    for (let attempt = 0; ; attempt++) {
      const last = !again || attempt >= RETRY_DELAYS_MS.length
      let r: Response
      try { r = await send() } catch (e) {
        if (last || aborted(e, init)) throw e
        await sleep(RETRY_DELAYS_MS[attempt]); continue
      }
      if (last || !transient(r, method)) return r
      try { await r.body?.cancel() } catch {}
      await sleep(RETRY_DELAYS_MS[attempt])
    }
  }
}

export const retryFetch = makeRetryFetch()
