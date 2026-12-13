import N from '../numbers.json'

function Row(p: { name: string; leaks: number; n: number }) {
  const many = p.n > 60
  return (
    <div class="line">
      <span class="name">{p.name}</span>
      <span class={'cells' + (many ? ' many' : '')} aria-hidden="true">{Array.from({ length: p.n }, (_, i) => <i key={i} class={i < p.leaks ? 'leak' : ''} />)}</span>
      <span class="count">{p.leaks}/{p.n}</span>
    </div>
  )
}

/** The headline result, the same on every screen: the search-box test (no AI), then the 600 notes (AI-rater labels). */
export function Evidence(p: { link?: boolean; wild?: boolean } = {}) {
  const sa = (N as any).searchAttack, w = (N as any).wild
  return (
    <figure style={{ margin: 0 }}>
      <figcaption class="label">A search box finds the plant within 1 km · no AI in this test</figcaption>
      <div class="dots" role="img" aria-label={`Of ${sa.n} public photos of hidden species, a search box finds the plant within 1 km for ${sa.within1km.strip} once the GPS is removed, and for ${sa.within1km.rewrite} after Need to Know's rewrite.`}>
        <Row name="GPS removed" leaks={sa.within1km.strip} n={sa.n} />
        <Row name="After Need to Know" leaks={sa.within1km.rewrite} n={sa.n} />
      </div>
      <p class="fine" style={{ marginTop: '1rem' }}>{sa.n} Wikimedia Commons photos of species iNaturalist hides. Each caption's capitalised phrases go into OpenStreetMap's two search boxes (Nominatim, Photon), searched inside the public square; a photo counts when a top-5 answer lands within 1 km of where it was taken. About {Math.round(sa.chanceLevel1km.rewrite)} would by luck.</p>
      {p.wild === false && p.link !== false && <p class="fine"><a href="/evidence">How it was measured, with the logs</a>.</p>}
      {w && p.wild !== false && <p class="fine"><b>In the wild:</b> {w.leaks} of {w.checked} random notes on hidden plants on iNaturalist name the spot, by the labels of an AI rater (Claude), not a botanist; Need to Know flags {w.checker.caught} of the {w.leaks}.{p.link !== false && <> <a href="/evidence">How it was measured</a>.</>}</p>}
    </figure>
  )
}
