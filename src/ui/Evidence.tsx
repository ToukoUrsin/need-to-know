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

export function Evidence(p: { link?: boolean } = {}) {
  const n = (N as any)
  return (
    <figure style={{ margin: 0 }}>
      <figcaption class="label">Public photos of hidden species that still lead to the spot</figcaption>
      <div class="dots" role="img" aria-label={`Of ${n.n} public photos: ${n.asPublished} lead to the place as posted, ${n.afterStrip} after the GPS is removed, ${n.afterNtk} after Need to Know.`}>
        <Row name="As posted" leaks={n.asPublished} n={n.n} />
        <Row name="GPS removed" leaks={n.afterStrip} n={n.n} />
        <Row name="GPS removed and caption flagged" leaks={n.afterNtk} n={n.n} />
      </div>
      <p class="fine" style={{ marginTop: '1rem' }}>{n.summary}{p.link !== false && <> <a href="/evidence">How it was measured</a>.</>}</p>
    </figure>
  )
}
