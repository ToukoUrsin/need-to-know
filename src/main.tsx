import { render } from 'preact'
import { useEffect } from 'preact/hooks'
import './styles.css'
import { Home } from './pages/Home'
import { FindPage, InvitePage } from './pages/Find'
import { EvidencePage } from './pages/EvidencePage'
import { Posted } from './pages/Posted'
import { Share } from './pages/Share'
import { interceptLinks, usePath } from './router'
import { refreshSession, signOut, useSession } from './session'
import { SignIn } from './ui/SignIn'
import { backend } from './backend'
import { go } from './router'
import * as I from './ui/icons'

function Top({ path }: { path: string }) {
  const { user } = useSession()
  return (
    <header class="wrap top">
      <a class="mark" href="/" aria-label="Need to Know, home"><I.Mark />Need to Know</a>
      <nav class="nav" aria-label="Main">
        <a href="/share" aria-current={path.startsWith('/share') ? 'page' : undefined}>Share a find</a>
        <a href="/posted" class="opt" aria-current={path.startsWith('/posted') ? 'page' : undefined}>Already posted?</a>
        <a href="/evidence" class="opt" aria-current={path.startsWith('/evidence') ? 'page' : undefined}>Evidence</a>
        {user ? <><span class="who">{user.email}</span><a href="/" onClick={e => { e.preventDefault(); signOut() }}>Sign out</a></> : <a href="/signin" aria-current={path.startsWith('/signin') ? 'page' : undefined}>Sign in</a>}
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
    backend.rpc('beat').then(() => {}, () => {})
  }, [])
  const [pn] = path.split('?')
  let page
  if (pn.startsWith('/p/')) page = <FindPage id={pn.slice(3)} />
  else if (pn.startsWith('/i/')) page = <InvitePage token={pn.slice(3)} />
  else if (pn === '/evidence') page = <EvidencePage />
  else if (pn === '/posted') page = <Posted />
  else if (pn === '/share') page = <Share />
  else if (pn === '/signin') page = <section class="wrap sect" style={{ maxWidth: '30rem' }}><SignIn onDone={() => go('/')} /></section>
  else if (pn === '/' || pn === '/index.html') page = <Home />
  else page = <section class="wrap sect" style={{ maxWidth: '40rem' }}><h2>Nothing here</h2><p>This address is not a page of Need to Know. <a href="/share">Share a find</a> or read <a href="/evidence">the evidence</a>.</p></section>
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
