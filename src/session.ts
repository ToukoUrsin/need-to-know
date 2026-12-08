import { useEffect, useState } from 'preact/hooks'
import { backend } from './backend'

export interface User { id: string; email?: string; name?: string }
let user: User | null = null
let ready = false
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())

export async function refreshSession() {
  const { data } = await backend.auth.getSession()
  const u = (data as any)?.session?.user
  user = u ? { id: u.id, email: u.email, name: u.name } : null
  ready = true; emit()
}
export const signedIn = () => user !== null
export async function signOut() { await backend.auth.signOut(); user = null; emit() }
export function useSession(): { user: User | null; ready: boolean } {
  const [, tick] = useState(0)
  useEffect(() => { const f = () => tick(x => x + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  return { user, ready }
}
