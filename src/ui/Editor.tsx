// The caption as the page's main matter: a transparent textarea over a painted copy whose leaking words carry flagging tape.
import { useLayoutEffect, useRef } from 'preact/hooks'
import type { Flag } from '../core/caption'

export function Editor(p: { value: string; onInput: (v: string) => void; flags: Flag[]; picked: number | null; wrapKey: number; label: string }) {
  const ta = useRef<HTMLTextAreaElement>(null)
  const paint = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (ta.current && paint.current) ta.current.style.height = paint.current.offsetHeight + 'px' })
  const parts: preact.ComponentChildren[] = []
  let at = 0
  p.flags.forEach((f, i) => {
    if (f.start < at) return
    parts.push(p.value.slice(at, f.start))
    parts.push(<mark key={i + ':' + f.start} class={'tape ' + f.severity + (p.picked === i ? ' picked' : '')} style={{ '--i': i } as any} data-flag={i}>{p.value.slice(f.start, f.end)}</mark>)
    at = f.end
  })
  parts.push(p.value.slice(at) + '\u200b')
  return (
    <div class="editor">
      <div key={p.wrapKey} ref={paint} class={'paint' + (p.picked !== null ? ' has-pick' : '') + (p.wrapKey ? ' wrapping' : '')} aria-hidden="true">{parts}</div>
      <textarea ref={ta} aria-label={p.label} spellcheck={false} value={p.value} onInput={e => p.onInput((e.target as HTMLTextAreaElement).value)} />
    </div>
  )
}
