import { NETWORK_MSG } from '../netError'

// The one message a network failure gets, with a Retry button that sends the same request again.
export function NetRetry(p: { msg?: string; onRetry: () => void; busy?: boolean }) {
  return (
    <div class="net-retry" role="alert">
      <p class="err">{p.msg ?? NETWORK_MSG}</p>
      <button type="button" class="btn plain" disabled={p.busy} onClick={p.onRetry}>{p.busy ? 'Trying again…' : 'Retry'}</button>
    </div>
  )
}
