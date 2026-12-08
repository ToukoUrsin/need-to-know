import N from '../numbers.json'

function Row(p: { name: string; leaks: number; n: number }) {
  return (
    <div class="line">
      <span class="name">{p.name}</span>
      <span class="cells" aria-hidden="true">{Array.from({ length: p.n }, (_, i) => <i key={i} class={i < p.leaks ? 'leak' : ''} />)}</span>
      <span class="count">{p.leaks}/{p.n}</span>
    </div>
  )
}

export function Evidence() {
  const n = (N as any)
  return (
    <figure style={{ margin: 0 }}>
      <figcaption class="label">Public photos of sensitive plants that still lead to the spot</figcaption>
      <div class="dots" role="img" aria-label={`Of ${n.n} public photos: ${n.asPublished} lead to the place as posted, ${n.afterStrip} after the GPS is removed, ${n.afterNtk} after Need to Know.`}>
        <Row name="As posted" leaks={n.asPublished} n={n.n} />
        <Row name="GPS removed" leaks={n.afterStrip} n={n.n} />
        <Row name="GPS removed and caption flagged" leaks={n.afterNtk} n={n.n} />
      </div>
      <p class="fine" style={{ marginTop: '1rem' }}>{n.set === 'dev' ? 'Development set of 37 Wikimedia Commons photos of species iNaturalist hides. The test on photos the rules never saw is on the evidence page.' : n.summary}</p>
    </figure>
  )
}
