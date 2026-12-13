import { useState } from 'preact/hooks'
import { backend } from '../backend'
import { refreshSession } from '../session'
import { isNetworkFailure, serverMsg } from '../netError'
import { NetRetry } from './NetRetry'

const MSG: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match an account.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'An account with this email exists. Sign in instead.',
  PASSWORD_TOO_SHORT: 'Use at least 10 characters for the password.',
}

export function SignIn(p: { why?: string; onDone?: () => void; h1?: boolean }) {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState('')
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [net, setNet] = useState(false)
  // a failed answer in plain words; the server's own text only for the codes above
  const say = (error: any) => isNetworkFailure(error) ? (setNet(true), '') : MSG[error?.code] ?? (error?.status === 401 ? MSG.INVALID_EMAIL_OR_PASSWORD : 'Sign-in failed. ' + serverMsg(error, error?.status))
  async function submit(e?: Event) {
    e?.preventDefault(); setBusy(true); setErr(''); setNet(false)
    try {
      const signIn = () => backend.auth.signIn.email({ email, password: pw }) as Promise<any>
      let r: any = mode === 'in' ? await signIn() : await backend.auth.signUp.email({ email, password: pw, name: name || email.split('@')[0] })
      // a sign-up resent after a dropped answer finds its own account: the same password signs it in
      if (mode === 'up' && r.error?.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') { const s = await signIn(); if (!s.error) r = s }
      if (r.error) { setErr(say(r.error)); return }
      if (mode === 'up' && !r.data?.session) { const s: any = await signIn(); if (s.error) { setErr(say(s.error)); return } }
      await refreshSession(); p.onDone?.()
    } catch (x) { setErr(say(x)) } finally { setBusy(false) }
  }
  return (
    <form class="sheet" onSubmit={submit}>
      {p.h1 ? <h1 class="h2">{mode === 'in' ? 'Sign in' : 'Create an account'}</h1> : <h2>{mode === 'in' ? 'Sign in' : 'Create an account'}</h2>}
      {p.why && <p class="fine" style={{ margin: 0 }}>{p.why}</p>}
      {mode === 'up' && <label class="field"><span class="label">Name shown to people you invite</span><input value={name} onInput={e => setName((e.target as HTMLInputElement).value)} autocomplete="name" /></label>}
      <label class="field"><span class="label">Email</span><input type="email" required value={email} onInput={e => setEmail((e.target as HTMLInputElement).value)} autocomplete="email" /></label>
      <label class="field"><span class="label">Password</span><input type="password" required minLength={10} value={pw} onInput={e => setPw((e.target as HTMLInputElement).value)} autocomplete={mode === 'in' ? 'current-password' : 'new-password'} />
        {mode === 'up' && <span class="hint">At least 10 characters.</span>}</label>
      {err && <p class="err" role="alert">{err}</p>}
      {net && <NetRetry onRetry={() => submit()} busy={busy} />}
      <button class="btn plain wide" disabled={busy}>{busy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
      <button type="button" class="btn ghost wide" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setErr('') }}>{mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}</button>
    </form>
  )
}
