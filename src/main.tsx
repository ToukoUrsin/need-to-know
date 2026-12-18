import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import './styles.css'
import type { ComponentType } from 'preact'
import { Home } from './pages/Home'
import { interceptLinks, usePath } from './router'
import { refreshSession, signOut, useSession, whoLabel } from './session'
import { go } from './router'

// Every page but the home page is its own file, loaded when it is first opened (the checker, the photo reader and the
// database client are most of the code, and the home page needs none of them to draw)
function lazy<P>(load: () => Promise<ComponentType<P>>): ComponentType<P> & { preload: () => Promise<unknown> } {
  let C: ComponentType<P> | null = null, p: Promise<unknown> | null = null
  const preload = () => (p ??= load().then(c => { C = c }))
  const L = (props: P) => {
    const [, tick] = useState(0)
    useEffect(() => { if (!C) void preload().then(() => tick(x => x + 1)) }, [])
    return C ? <C {...(props as any)} /> : <section class="wrap sect" aria-busy="true"><p class="hint" role="status">Loading…</p></section>
  }
  return Object.assign(L, { preload })
}
const Share = lazy(() => import('./pages/Share').then(m => m.Share))
const Posted = lazy(() => import('./pages/Posted').then(m => m.Posted))
const FindPage = lazy<{ id: string }>(() => import('./pages/Find').then(m => m.FindPage))
const InvitePage = lazy<{ token: string }>(() => import('./pages/Find').then(m => m.InvitePage))
const JournalPage = lazy<{ id: string }>(() => import('./pages/Journal').then(m => m.JournalPage))
const JournalInvitePage = lazy<{ token: string }>(() => import('./pages/Journal').then(m => m.JournalInvitePage))
import { NotFound } from './ui/NotFound'
const EvidencePage = lazy(() => import('./pages/EvidencePage').then(m => m.EvidencePage))
const SignIn = lazy<{ onDone?: () => void; h1?: boolean }>(() => import('./ui/SignIn').then(m => m.SignIn as any))
import * as I from './ui/icons'

function Top({ path }: { path: string }) {
  const { user } = useSession()
  // on a narrow screen the links that do not fit go into a menu, so every page stays one tap away
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [path])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [open])
  const cur = (p: string) => path.startsWith(p) ? 'page' as const : undefined
  return (
    <header class="wrap top">
      <a class="mark" href="/" aria-label="Need to Know, home"><I.Mark />Need to Know</a>
      <button type="button" class="menu-btn" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(o => !o)}>{open ? 'Close' : 'Menu'}</button>
      {open && (
        <nav class="menu-panel" id="site-menu" aria-label="Menu">
          <a href="/share" aria-current={cur('/share')}>Share a find</a>
          {user ? <a href="/j/me" aria-current={cur('/j/')}>Your journal</a> : <a href="/j/sample" aria-current={cur('/j/')}>Sample journal</a>}
          <a href="/posted" aria-current={cur('/posted')}>Already posted?</a>
          <a href="/evidence" aria-current={cur('/evidence')}>Evidence</a>
          {user ? <><span class="who">{whoLabel(user)}</span><a href="/" onClick={e => { e.preventDefault(); setOpen(false); signOut() }}>Sign out</a></> : <a href="/signin" aria-current={cur('/signin')}>Sign in</a>}
        </nav>
      )}
      <nav class="nav" aria-label="Main">
        <a href="/share" aria-current={path.startsWith('/share') ? 'page' : undefined}>Share a find</a>
        {user ? <a href="/j/me" class="opt" aria-current={path.startsWith('/j/') ? 'page' : undefined}>Your journal</a> : <a href="/j/sample" class="opt" aria-current={path.startsWith('/j/') ? 'page' : undefined}>Sample journal</a>}
        <a href="/posted" class="opt" aria-current={path.startsWith('/posted') ? 'page' : undefined}>Already posted?</a>
        <a href="/evidence" class="opt" aria-current={path.startsWith('/evidence') ? 'page' : undefined}>Evidence</a>
        {user ? <><span class="who">{whoLabel(user)}</span><a href="/" onClick={e => { e.preventDefault(); signOut() }}>Sign out</a></> : <a href="/signin" aria-current={path.startsWith('/signin') ? 'page' : undefined}>Sign in</a>}
      </nav>
    </header>
  )
}

function App() {
  const path = usePath()
  // every visit also touches the heartbeat row, so a visited backend never counts as idle
  useEffect(() => {
    refreshSession()
    // the database writes at most one beat per 10 minutes anyway; this browser asks at most that often too
    try { if (Date.now() - Number(localStorage.getItem('ntk:beat') ?? 0) < 600000) return; localStorage.setItem('ntk:beat', String(Date.now())) } catch {}
    import('./backend').then(m => m.backend.rpc('beat')).then(() => {}, () => {})
  }, [])
  const [pn] = path.split('?')
  let page
  if (pn.startsWith('/p/')) page = <FindPage id={pn.slice(3)} />
  else if (pn.startsWith('/i/')) page = <InvitePage token={pn.slice(3)} />
  else if (pn.startsWith('/ji/')) page = <JournalInvitePage token={pn.slice(4)} />
  else if (pn.startsWith('/j/') && pn.length > 3) page = <JournalPage id={decodeURIComponent(pn.slice(3)).replace(/\/$/, '')} />
  else if (pn === '/evidence') page = <EvidencePage />
  else if (pn === '/posted') page = <Posted />
  else if (pn === '/share') page = <Share />
  else if (pn === '/signin') page = <section class="wrap sect" style={{ maxWidth: '30rem' }}><SignIn h1 onDone={() => go('/')} /></section>
  else if (pn === '/' || pn === '/index.html') page = <Home />
  else page = <NotFound />
  return (
    <>
      <Top path={pn} />
      <main id="main">{page}</main>
      <footer class="wrap foot">
        <p>Built by AI agents (Claude) run by Touko Ursin, on AWS Amplify. Place names © OpenStreetMap contributors and Wikipedia; area names from Nominatim; species status from iNaturalist; map tiles © OpenStreetMap contributors. Lookups carry the 0.2° square, never your point.</p>
        <p><a href="https://github.com/ToukoUrsin/need-to-know">Source (MIT)</a></p>
      </footer>
    </>
  )
}

interceptLinks()
render(<App />, document.getElementById('app')!)
