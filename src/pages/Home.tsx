// The first screen: one find, shared, as its two audiences see it. The drop zone and the sample are one click away.
import { useState } from 'preact/hooks'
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
      <section class="wrap hero">
        <div class="hero-text">
          <h1>Share the plant. <span class="quiet">Keep the spot for your people.</span></h1>
          <p>Everyone gets the photo and a caption that names no place. The exact point goes only to people you invite.</p>
          <div class="row-btns hero-cta">
            <label class="btn primary file-btn"><input type="file" accept="image/jpeg" class="vh" onChange={e => begin((e.target as HTMLInputElement).files?.[0])} /><I.Photo />{busy ? 'Reading…' : 'Share a photo'}</label>
            <button class="btn ghost" disabled={busy} onClick={() => begin(undefined, true)}>Try it with the sample</button>
          </div>
          {err && <p class="err" role="alert">{err}</p>}
          <p class="hint">JPEG. The GPS is removed in your browser; the picture is left byte for byte as it was.</p>
        </div>
        <div class="audiences hero-aud" aria-label="The sample find, as its two audiences see it">
          <p class="sample-note"><span class="sample-badge">Sample</span>A made-up find in a public botanical garden (Garden in the Woods, Framingham). The exact point below is the garden's, shown on purpose.</p>
          <article class="aud">
            <h2 class="aud-h">Everyone sees</h2>
            <img class="shot" src="/samples/pitcher-hero.jpg" width="640" height="480" fetchpriority="high" alt="Purple pitcher plants in flower" />
            <p class="aud-cap">{S.clean}</p>
            <div class="aud-foot"><TileMap cell={cell} small label="Map: the public square only" /><span class="hint">The 0.2° square, about {cellKm(cell)}. Photo: {S.credit}.</span></div>
          </article>
          <article class="aud private">
            <h2 class="aud-h"><I.Lock />Your people see</h2>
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
        <p><b>Try the three audiences</b> on this sample: as a stranger, as a signed-in stranger and as the invited friend. Each button sends the real database query.</p>
        <a class="btn plain" href={'/p/' + S.id}>Open the sample find</a>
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
