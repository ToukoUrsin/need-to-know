// "Ask the database yourself": buttons that send the real Data API request for the exact point(s) of a find or of a whole
// journal, as a signed-out client, as a signed-in stranger and (on the samples) as the shared demo account that was invited,
// and show the answer as it came back.
import { useState } from 'preact/hooks'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { BACKEND_URL } from '../backend'
import { DEMO } from '../demo'
import { retryFetch, RETRY_DELAYS_MS } from '../retryFetch'
import { explain, statusLine, type Outcome, type Who } from '../audience'
import { isNetworkFailure } from '../netError'
import { NetRetry } from './NetRetry'
import { TileMap } from './TileMap'
import type { Cell } from '../core/geo'

const KEY = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string
interface Answer { who: Who; o: Outcome; body: string; points: { lat: number; lon: number }[] }

const filter = (ids: string[]) => ids.length === 1 ? 'find_id=eq.' + ids[0] : 'find_id=in.(' + ids.join(',') + ')'
/** The signed-out request runs in a worker: the 401 is the answer we want to show, and a worker keeps the page's own console clean.
 *  status 0 means no answer came back at all. */
function askSignedOut(ids: string[]): Promise<{ status: number; body: string }> {
  const url = `${BACKEND_URL}/rest/find_secrets?${filter(ids)}&select=find_id,lat,lon`
  const src = 'onmessage=async e=>{try{const r=await fetch(e.data.url,{headers:{apikey:e.data.key}});postMessage({status:r.status,body:await r.text()})}catch(x){postMessage({status:0,body:""})}}'
  return new Promise(res => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
      w.onmessage = e => { res(e.data); w.terminate() }
      w.onerror = () => { res({ status: 0, body: '' }); w.terminate() }
      w.postMessage({ url, key: KEY })
    } catch { retryFetch(url, { headers: { apikey: KEY } }).then(async r => res({ status: r.status, body: await r.text() }), () => res({ status: 0, body: '' })) }
  })
}
// a read, so a request that got no answer is sent again, at most twice (as retryFetch does for every other request)
async function askSignedOutRetrying(ids: string[]) {
  for (let attempt = 0; ; attempt++) {
    const r = await askSignedOut(ids)
    if (r.status !== 0 || attempt >= RETRY_DELAYS_MS.length) return r
    await new Promise(ok => setTimeout(ok, RETRY_DELAYS_MS[attempt]))
  }
}

class DemoSignInFailed extends Error { constructor(public network: boolean, public status: number | null) { super('demo sign-in failed') } }
const clients: Partial<Record<'stranger' | 'friend' | 'member', any>> = {}
async function demoClient(who: 'stranger' | 'friend' | 'member') {
  if (clients[who]) return clients[who]
  // a real account whose session lives only in this page's memory: your own sign-in is untouched
  const c: any = createClient(BACKEND_URL, KEY, { auth: { authMode: 'token', sessionStore: 'memory', storageKey: 'ntk-demo-' + who, crossTabSync: false }, global: { fetch: retryFetch }, db: { retry: false } } as any)
  const s = await c.auth.signIn.email(DEMO[who])
  if (s.error) throw new DemoSignInFailed(isNetworkFailure(s.error), typeof s.error.status === 'number' && s.error.status > 0 ? s.error.status : null)
  return (clients[who] = c)
}

const AS: Record<Who, string> = {
  out: 'anyone with the public key, not signed in',
  stranger: DEMO.stranger.email + ', signed in, never invited',
  friend: DEMO.friend.email + ', signed in, invited to this find',
  member: DEMO.member.email + ', signed in, a member of this journal',
}
const BTN: Record<Who, string> = { out: 'As a stranger (signed out)', stranger: 'As a signed-in stranger', friend: 'As the invited friend', member: 'As a journal member' }

/** ids: the finds whose points are asked for (one find, or every find of a journal). invited: the demo account invited to them. */
export function Probe(p: { ids: string[]; cells: Record<string, Cell>; invited?: 'friend' | 'member' | null; what: string; title?: string; intro?: string; collapsed?: boolean }) {
  const [ans, setAns] = useState<Answer | null>(null); const [busy, setBusy] = useState<Who | null>(null)
  async function ask(who: Who) {
    if (busy || !p.ids.length) return
    setBusy(who); setAns(null)
    const none = '(no response)'
    try {
      if (who === 'out') {
        const r = await askSignedOutRetrying(p.ids)
        const network = r.status === 0
        let said = network ? none : r.body, rows: unknown[] | null = null, code: string | null = null
        if (!network) try {
          const j = JSON.parse(r.body)
          if (Array.isArray(j)) { rows = j; said = j.length ? JSON.stringify(j) : '[]  (no rows)' }
          else { code = j.code ?? null; said = [j.code && 'code ' + j.code, j.message].filter(Boolean).join(' · ') }
        } catch {}
        setAns({ who, o: { network, status: network ? null : r.status, rows, code }, body: said.slice(0, 300), points: [] })
      } else {
        let c: any
        try { c = await demoClient(who) } catch (e) {
          const f = e instanceof DemoSignInFailed ? e : new DemoSignInFailed(isNetworkFailure(e), null)
          setAns({ who, o: { network: f.network, status: f.status, rows: null, signInFailed: !f.network }, body: f.network ? none : '(the demo account was not signed in)', points: [] })
          return
        }
        const q = c.from('find_secrets').select('find_id,lat,lon')
        const r = await (p.ids.length === 1 ? q.eq('find_id', p.ids[0]) : q.in('find_id', p.ids))
        const network = isNetworkFailure(r)
        const rows: any[] | null = !r.error && Array.isArray(r.data) ? r.data : null
        const body = network ? none : r.error ? [r.error.code && 'code ' + r.error.code, r.error.message].filter(Boolean).join(' · ') : rows!.length ? JSON.stringify(rows) : '[]  (no rows)'
        setAns({ who, o: { network, status: network ? null : (r.status ?? null), rows, code: r.error?.code ?? null }, body: body.slice(0, 300),
          points: (rows ?? []).map(x => ({ lat: x.lat, lon: x.lon, id: x.find_id })) as any })
      }
    } catch (e) {
      setAns({ who, o: { network: isNetworkFailure(e), status: null, rows: null }, body: none, points: [] })
    } finally { setBusy(null) }
  }
  const ex = ans && explain(ans.who, ans.o)
  const whos: Who[] = ['out', 'stranger', ...(p.invited ? [p.invited] : [])]
  const firstCell = p.cells[p.ids[0]]
  const inner = (
    <>
      <p class="hint">{p.intro ?? 'Each button sends the real Data API request and shows the answer as it came back.'}{p.invited ? ' The demo accounts are shared, with public passwords; they can read, not save.' : ''}</p>
      <div class="row-btns">
        {whos.map(w => <button key={w} class="btn ghost" disabled={!!busy} onClick={() => ask(w)}>{busy === w ? 'Asking…' : BTN[w]}</button>)}
      </div>
      {ans && ex && (
        <div class="answer" aria-live="polite">
          <pre class="proof">{`GET /rest/find_secrets?${p.ids.length === 1 ? 'find_id=eq.' + p.ids[0].slice(0, 8) + '…' : 'find_id=in.(' + p.ids.length + ' finds)'}&select=find_id,lat,lon\nas: ${AS[ans.who]}\n\n${statusLine(ans.o)}\n${ans.body}`}</pre>
          <div class="means">
            {ex.kind === 'network' || ex.kind === 'server' ? <NetRetry msg={ex.text} onRetry={() => ask(ans.who)} busy={!!busy} /> : <p>{ex.text}</p>}
            {ans.points.length > 0 && firstCell && <TileMap cell={p.cells[(ans.points[0] as any).id] ?? firstCell} point={ans.points[0]} small label={'Map: the first point that came back'} />}
          </div>
        </div>
      )}
    </>
  )
  if (p.collapsed) return (
    <section class="wrap aud-demo" aria-label={p.title ?? 'Check what others get'}>
      <details class="probe-more"><summary>{p.title ?? 'Check what others get'}</summary>{inner}</details>
    </section>
  )
  return (
    <section class="wrap aud-demo" aria-label={'Ask the database: ' + p.what}>
      <h2>{p.title ?? 'Ask the database yourself'}</h2>
      {inner}
    </section>
  )
}
