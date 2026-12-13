import { useState } from 'preact/hooks'
import { startSandbox } from '../session'
import { NETWORK_MSG } from '../netError'
import { NetRetry } from './NetRetry'

// A no-e-mail demo account: everything it saves is deleted after 24 hours.
export function DemoStart(p: { title: string; button: string; why: string }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const start = async () => { setBusy(true); setErr(''); const e = await startSandbox(); setBusy(false); if (e) setErr(e) }
  return (
    <div class="sheet demo-start">
      <h2>{p.title}</h2>
      <p class="fine" style={{ margin: 0 }}>{p.why}</p>
      <button type="button" class="btn primary wide" disabled={busy} onClick={start}>{busy ? 'Starting the demo…' : p.button}</button>
      {err === NETWORK_MSG ? <NetRetry onRetry={start} busy={busy} /> : err && <p class="err" role="alert">{err}</p>}
    </div>
  )
}
