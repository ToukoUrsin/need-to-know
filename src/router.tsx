import { useEffect, useState } from 'preact/hooks'

export function go(to: string) { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo({ top: 0 }) }
export function usePath(): string {
  const [p, set] = useState(location.pathname + location.search)
  useEffect(() => { const h = () => set(location.pathname + location.search); addEventListener('popstate', h); return () => removeEventListener('popstate', h) }, [])
  return p
}
/** Same-origin links navigate without a reload. */
export function interceptLinks() {
  document.addEventListener('click', e => {
    const a = (e.target as Element).closest?.('a') as HTMLAnchorElement | null
    if (e.defaultPrevented || !a || a.target || a.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    const u = new URL(a.href, location.href)
    if (u.origin !== location.origin || u.hash && u.pathname === location.pathname) return
    e.preventDefault(); go(u.pathname + u.search)
  })
}
