import { useState } from 'preact/hooks'
import * as I from './icons'

/** A link with Copy and, where the browser has one, its Share sheet. */
export function LinkRow(p: { label: string; hint: string; url: string; title: string }) {
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator
  return (
    <div class="linkrow">
      <span class="label">{p.label}</span>
      <div class="linkbox"><input readOnly value={p.url} aria-label={p.label} onFocus={e => (e.target as HTMLInputElement).select()} />
        <button class="btn plain" onClick={async () => { try { await navigator.clipboard.writeText(p.url); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch {} }}>{copied ? <><I.Check />Copied</> : 'Copy'}</button>
        {canShare && <button class="btn ghost" onClick={() => navigator.share({ title: p.title, url: p.url }).catch(() => {})}>Share…</button>}
      </div>
      <span class="hint">{p.hint}</span>
    </div>
  )
}
