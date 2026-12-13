import { describe, expect, it } from 'vitest'
import { makeRetryFetch, mayResend, RETRY_DELAYS_MS } from './retryFetch'
import { isNetworkFailure, NETWORK_MSG } from './netError'

const B = 'https://backend.test'
const failed = () => Promise.reject(new TypeError('Failed to fetch'))
function script(...steps: (() => Promise<Response>)[]) {
  const calls: string[] = []
  const f = (input: RequestInfo | URL, init?: RequestInit) => { calls.push((init?.method ?? 'GET') + ' ' + String(input)); const s = steps.shift(); if (!s) throw new Error('no more steps'); return s() }
  return { f, calls }
}
const slept: number[] = []
const noSleep = async (ms: number) => { slept.push(ms) }

describe('which requests may be sent again after no answer', () => {
  it('reads, deletes and the writes whose second copy is refused or changes nothing', () => {
    expect(mayResend(B + '/rest/finds?id=eq.1', { method: 'GET' })).toBe(true)
    expect(mayResend(B + '/rest/finds?id=eq.1', { method: 'DELETE' })).toBe(true)
    expect(mayResend(B + '/rest/finds', { method: 'POST' })).toBe(true)
    expect(mayResend(B + '/rest/find_secrets', { method: 'POST' })).toBe(true)
    expect(mayResend(B + '/rest/find_invites?select=token', { method: 'POST' })).toBe(true)
    expect(mayResend(B + '/rest/rpc/accept_invite', { method: 'POST' })).toBe(true)
    expect(mayResend(B + '/auth/sign-in/email', { method: 'POST' })).toBe(true)
    expect(mayResend(B + '/auth/sign-up/email', { method: 'POST' })).toBe(true)
    expect(mayResend(B + '/rest/inat_checks', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } })).toBe(true)
  })
  it('not a plain insert into inat_checks, an update, or any other function', () => {
    expect(mayResend(B + '/rest/inat_checks', { method: 'POST' })).toBe(false)
    expect(mayResend(B + '/rest/finds?id=eq.1', { method: 'PATCH' })).toBe(false)
    expect(mayResend(B + '/rest/rpc/beat', { method: 'POST' })).toBe(false)
  })
})

describe('retryFetch', () => {
  it('sends a request that got no answer again, at most twice, with a short pause', async () => {
    slept.length = 0
    const s = script(failed, failed, failed)
    await expect(makeRetryFetch(s.f, noSleep)(B + '/rest/finds', { method: 'POST' })).rejects.toThrow('Failed to fetch')
    expect(s.calls.length).toBe(3)
    expect(slept).toEqual(RETRY_DELAYS_MS)
  })
  it('one failure, then the answer', async () => {
    const s = script(failed, async () => new Response('[]', { status: 200 }))
    const r = await makeRetryFetch(s.f, noSleep)(B + '/rest/find_secrets?find_id=eq.1')
    expect(r.status).toBe(200)
    expect(s.calls.length).toBe(2)
  })
  it('never resends a write that may not be sent twice', async () => {
    const s = script(failed, async () => new Response('', { status: 204 }))
    await expect(makeRetryFetch(s.f, noSleep)(B + '/rest/rpc/beat', { method: 'POST' })).rejects.toThrow()
    expect(s.calls.length).toBe(1)
  })
  it('never resends a request the page cancelled', async () => {
    const ctl = new AbortController(); ctl.abort()
    const s = script(() => Promise.reject(new DOMException('aborted', 'AbortError')), async () => new Response('[]'))
    await expect(makeRetryFetch(s.f, noSleep)(B + '/rest/finds', { signal: ctl.signal })).rejects.toThrow()
    expect(s.calls.length).toBe(1)
  })
  it('asks a read again after 503, a write only when the gateway says it did not commit', async () => {
    const s = script(async () => new Response('', { status: 503 }), async () => new Response('[]', { status: 200 }))
    expect((await makeRetryFetch(s.f, noSleep)(B + '/rest/finds')).status).toBe(200)
    const w = script(async () => new Response('', { status: 503 }))
    expect((await makeRetryFetch(w.f, noSleep)(B + '/rest/finds', { method: 'POST' })).status).toBe(503)
    expect(w.calls.length).toBe(1)
  })
})

describe('network failures are recognised, whatever their shape', () => {
  it('thrown errors, auth errors and data results', () => {
    expect(isNetworkFailure(new TypeError('Failed to fetch'))).toBe(true)
    expect(isNetworkFailure({ error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 })).toBe(true)
    expect(isNetworkFailure({ message: 'NetworkError when attempting to fetch resource.' })).toBe(true)
    expect(isNetworkFailure({ status: 0, message: '' })).toBe(true)
    expect(isNetworkFailure({ error: { message: 'new row violates row-level security policy', code: '42501' }, status: 403 })).toBe(false)
    expect(NETWORK_MSG).toBe("Network problem: couldn't reach the server.")
  })
})
