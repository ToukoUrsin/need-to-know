import { useEffect, useRef, useState } from 'preact/hooks'
import { isNetworkFailure, NETWORK_MSG, serverMsg } from './netError'
// the database client is loaded with the first page that needs it, not with the home page
const client = () => import('./backend').then(m => m.backend)

export interface User { id: string; email?: string; name?: string }
let user: User | null = null
let ready = false
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())

export async function refreshSession() {
  const { data } = await (await client()).auth.getSession()
  const u = (data as any)?.session?.user
  user = u ? { id: u.id, email: u.email, name: u.name } : null
  ready = true; emit()
}
export const signedIn = () => user !== null
export async function signOut() { await (await client()).auth.signOut(); user = null; emit() }
export function useSession(): { user: User | null; ready: boolean } {
  const [, tick] = useState(0)
  // the session may have arrived between this render and the subscription (a page loaded lazily): check once on subscribing
  const seen = useRef({ user, ready }); seen.current = { user, ready }
  useEffect(() => { const f = () => tick(x => x + 1); subs.add(f); if (seen.current.user !== user || seen.current.ready !== ready) f(); return () => { subs.delete(f) } }, [])
  return { user, ready }
}

// "Try sharing as a demo": a throwaway account with no e-mail. The address cannot receive mail and the password is random and
// never shown. The database gives everything it saves a 24-hour life (migrations/20261211140000_demo_sandbox.sql).
export const isSandboxEmail = (e?: string | null) => !!e && /^ntk-sandbox-[0-9a-f-]{36}@example\.com$/i.test(e)
export const whoLabel = (u: User) => isSandboxEmail(u.email) ? 'Demo account (24 h)' : u.email
export async function startSandbox(): Promise<string> {
  const c = await client()
  const email = 'ntk-sandbox-' + crypto.randomUUID() + '@example.com'
  const password = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('')
  const fail = (e: any) => isNetworkFailure(e) ? NETWORK_MSG : 'Could not start the demo. ' + serverMsg(e, e?.status)
  try {
    let r: any = await c.auth.signUp.email({ email, password, name: 'Demo' })
    // the address is new and random: "already exists" means a resent sign-up found the account the first one made
    if (r.error?.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') r = { data: null }
    if (r.error) return fail(r.error)
    if (!r.data?.session) { const s: any = await c.auth.signIn.email({ email, password }); if (s.error) return fail(s.error) }
    await refreshSession()
  } catch (e) { return fail(e) }
  return ''
}
