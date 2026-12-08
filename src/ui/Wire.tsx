// Hangs the picked tag on its tape: a thin wire from the flagged word to the tag's hole.
import { useLayoutEffect, useState } from 'preact/hooks'

export function Wire(p: { picked: number | null; stage: { current: HTMLElement | null }; deps: unknown }) {
  const [d, setD] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const st = p.stage.current
      if (!st || p.picked === null) { setD(null); return }
      const mark = st.querySelector<HTMLElement>('.paint [data-flag="' + p.picked + '"]')
      const tag = st.querySelector<HTMLElement>('.tag[data-tag="' + p.picked + '"]')
      if (!mark || !tag) { setD(null); return }
      const s = st.getBoundingClientRect(), m = mark.getClientRects()[0], t = tag.getBoundingClientRect()
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      setD({ x1: m.left + m.width / 2 - s.left, y1: m.bottom - s.top + 3, x2: t.left + 1.16 * rem - s.left, y2: t.top + 1.04 * rem - s.top })
    }
    measure()
    window.addEventListener('resize', measure)
    const id = setTimeout(measure, 450)
    return () => { window.removeEventListener('resize', measure); clearTimeout(id) }
  }, [p.picked, p.deps])
  if (!d) return null
  const dy = Math.max(30, (d.y2 - d.y1) * 0.5)
  return (
    <svg class="wire" aria-hidden="true">
      <path d={`M ${d.x1} ${d.y1} C ${d.x1} ${d.y1 + dy}, ${d.x2} ${d.y2 - dy}, ${d.x2} ${d.y2}`} />
      <circle cx={d.x1} cy={d.y1} r="2.2" />
    </svg>
  )
}
