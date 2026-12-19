// The first screen: one find, shared, as its two audiences see it. The drop zone and the sample are one click away.
import { useEffect, useState } from 'preact/hooks'
import { cellOf } from '../core/geo'
import { go } from '../router'
import { TileMap, cellKm } from '../ui/TileMap'
import { Evidence } from '../ui/Evidence'
import * as I from '../ui/icons'
import S from '../samples/sample-find.json'
import N from '../numbers.json'

function Marked(p: { text: string; flags: { start: number; end: number; severity: string }[] }) {
  const out: preact.ComponentChildren[] = []; let at = 0
  for (const f of p.flags) { if (f.start < at) continue; out.push(p.text.slice(at, f.start)); out.push(<mark class={'tape ' + f.severity}>{p.text.slice(f.start, f.end)}</mark>); at = f.end }
  out.push(p.text.slice(at))
  return <>{out}</>
}

export function Home() {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const cell = cellOf(S.point[0], S.point[1])
  async function begin(file?: File, sample = false) {
    if (!file && !sample) return
    setBusy(true); setErr('')
    // the share flow (photo reader, checker) is loaded only when a photo is given
    const { startWithFile, startWithSample } = await import('./Share')
    const e = sample ? await startWithSample() : await startWithFile(file!)
    setBusy(false)
    if (e) setErr(e); else go('/share')
  }
  const w = (N as any).wild, sa = (N as any).searchAttack
  return (
    <>
      <section class="wrap hero post-hero">
        <div class="hero-text">
          <h1>Post your find. <span class="quiet">Choose who sees how much.</span></h1>
          <p>Turn a photo of a plant, a nest or a mushroom patch into a card worth posting, and keep every find in your own field journal. Everyone gets the picture and a caption that names no place. The exact spot goes only to the people you invite.</p>
          <div class="row-btns hero-cta">
            <label class="btn primary file-btn"><input type="file" accept="image/jpeg" class="vh" onChange={e => begin((e.target as HTMLInputElement).files?.[0])} /><I.Photo />{busy ? 'Reading…' : 'Share a photo'}</label>
            <button class="btn ghost" disabled={busy} onClick={() => begin(undefined, true)}>Try it with the sample</button>
          </div>
          {err && <p class="err" role="alert">{err}</p>}
          <p class="hint">No sign-up needed to try: "Try sharing as a demo" makes a throwaway account and journal, deleted after 24 hours.</p>
          <JournalStrip />
        </div>
        <HeroCard />
      </section>

      <section class="wrap safe" aria-labelledby="safe-h">
        <h2 id="safe-h">What makes it safe to post</h2>
        <p class="safe-lede">Before a card or a page goes out, the GPS comes out of the file in your browser, and every caption word that names a place smaller than the public 0.2° square is marked and cut. The exact point sits in its own table that only you and the people you invite can read.</p>
        <div class="audiences hero-aud" aria-label="The sample find, as its two audiences see it">
          <p class="sample-note"><span class="sample-badge">Sample</span>A made-up find in a public botanical garden (Garden in the Woods, Framingham). The exact point below is the garden's, shown on purpose.</p>
          <article class="aud">
            <h3 class="aud-h">Everyone sees</h3>
            <img class="shot" src="/samples/pitcher-hero.jpg" width="640" height="480" loading="lazy" alt="Purple pitcher plants in flower" />
            <p class="aud-cap">{S.clean}</p>
            <div class="aud-foot"><TileMap cell={cell} small label="Map: the public square only" /><span class="hint">The 0.2° square, about {cellKm(cell)}. Photo: {S.credit}.</span></div>
          </article>
          <article class="aud private">
            <h3 class="aud-h"><I.Lock />Your people see</h3>
            <TileMap cell={cell} point={{ lat: S.point[0], lon: S.point[1] }} aspect={4 / 3} label="Map: the exact point inside the square" />
            <p class="stamp num">{S.point[0].toFixed(4)}, {S.point[1].toFixed(4)} <span class="sample-tag">sample: a public botanical garden</span></p>
            <p class="aud-cap"><Marked text={S.original} flags={S.flags} /></p>
          </article>
        </div>
      </section>

      <section class="wrap witness" aria-label="A nature photographer on how photos give a spot away">
        <blockquote cite="https://greatlakesecho.org/2017/01/18/in-pursuit-of-plants-poaching-orchids/">
          <p>“When you post photographs on the internet, people can track the area you’re in by seeing the flora and plants in the habitat around the orchid — it’s like CSI orchid edition.”</p>
        </blockquote>
        <p class="witness-who">Mark Carlson, nature photographer, Laingsburg, Michigan. He never posts exact locations; people found his lady's-slipper bog anyway. Source: <a href="https://greatlakesecho.org/2017/01/18/in-pursuit-of-plants-poaching-orchids/">Great Lakes Echo, 18 Jan 2017</a>.</p>
      </section>

      <section class="wrap demo-strip">
        <p><b>Try the three audiences</b> on the sample: as a stranger, as a signed-in stranger and as the invited friend or journal member. Each button sends the real database query.</p>
        <div class="row-btns"><a class="btn plain" href={'/p/' + S.id}>Open the sample find</a><a class="btn ghost" href="/j/sample">Open the sample journal</a></div>
      </section>

      <section class="wrap sect" id="how">
        <div class="cols">
          <div>
            <h2>Removing the GPS is not enough</h2>
            {sa && <p class="lead-num"><b>A search box finds the plant within 1 km for {sa.within1km.strip} of {sa.n} public photos once the GPS is removed, and for {sa.within1km.rewrite} after Need to Know's rewrite.</b> No AI in that test: only the caption's words and OpenStreetMap's search.</p>}
            <p>iNaturalist hides the exact spot of species that poachers want. Camera apps can remove GPS from a file. Neither reads the words. "Pitcher plants on the boardwalk at the north end of the cranberry bog" finds the plant as well as coordinates do.</p>
            <p>Need to Know looks up every named place inside the 0.2° square the public map shows, from OpenStreetMap and Wikipedia, and marks caption words that name something smaller: a bog, a trail, a creek, a hamlet. County and state names stay. The lookups carry only the square, never your point.</p>
            {w && <p class="already"><a href="/posted"><b>Already posted?</b> {w.leakPct}% of {w.checked} random notes on hidden plants on iNaturalist name the spot (labels by Claude, an AI rater). Check your old observations <span aria-hidden="true">→</span></a></p>}
          </div>
          <Evidence wild={false} />
        </div>
      </section>
    </>
  )
}

// The finished card, drawn by the app itself from the sample find, in each of its three styles
const HERO_STYLES = [{ id: 'journal', name: 'Field journal' }, { id: 'fog', name: 'Fog map' }, { id: 'photo', name: 'Photo' }] as const
function HeroCard() {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [on, setOn] = useState<'journal' | 'fog' | 'photo'>('journal')
  useEffect(() => {
    let live = true
    const cell = cellOf(S.point[0], S.point[1])
    import('../shareCard').then(async m => {
      for (const s of HERO_STYLES) {
        try {
          const b = await m.cardPng({ image: '/samples/pitcher-hero.jpg', species: S.species, common: S.common, caption: S.clean, credit: S.credit, cell, journal: 'Sample field journal', entry: 1, date: '2026-12-14T03:37:00Z' }, s.id, 'chat')
          if (live) setUrls(u => ({ ...u, [s.id]: URL.createObjectURL(b) }))
        } catch {}
      }
    })
    return () => { live = false }
  }, [])
  const url = urls[on]
  return (
    <figure class="hero-card">
      <div class="hero-card-frame">
        {url ? <img src={url} width={1080} height={1350} alt={'The sample find as a share card, ' + HERO_STYLES.find(s => s.id === on)!.name + ' style: purple pitcher plants, "' + S.clean + '", and its 0.2° square.'} />
          : <img src="/samples/pitcher-hero.jpg" width={640} height={480} fetchpriority="high" alt="Purple pitcher plants in flower" class="hero-card-wait" />}
      </div>
      <div class="hero-card-pick" role="group" aria-label="Card style">
        {HERO_STYLES.map(s => <button key={s.id} type="button" class={'chip' + (on === s.id ? ' on' : '')} aria-pressed={on === s.id} onClick={() => setOn(s.id)}>{s.name}</button>)}
      </div>
      <figcaption class="fine">A card the app drew from the sample find: sized for a group chat (1080 × 1350), also for a forum and a square feed. PNG, no location inside.</figcaption>
    </figure>
  )
}

// The sample journal at a glance: four finds, one page, one invite for all their points
const STRIP = [
  { src: '/samples/pitcher-hero.jpg', name: 'Purple pitcher plant' },
  { src: '/samples/thumb-trillium.jpg', name: 'Large white trillium' },
  { src: '/samples/thumb-slipper.jpg', name: "Pink lady's slipper" },
  { src: '/samples/thumb-flytrap.jpg', name: 'Venus flytrap' },
]
function JournalStrip() {
  return (
    <a class="journal-strip" href="/j/sample">
      <span class="js-thumbs" aria-hidden="true">{STRIP.map(s => <img key={s.src} src={s.src} alt="" loading="lazy" width={96} height={96} />)}</span>
      <span class="js-text"><b>Sample field journal</b><span>4 finds on one page (this one public; yours starts private). One journal invite opens every exact point.</span></span>
    </a>
  )
}
