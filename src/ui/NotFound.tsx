import { useEffect } from 'preact/hooks'
/** An address that is not a page, a find or a journal: a real "not found" view, kept out of search results. */
export function NotFound(p: { what?: 'page' | 'find' | 'journal' }) {
  useEffect(() => {
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.appendChild(m)
    const t = document.title; document.title = 'Not found · Need to Know'
    return () => { m.remove(); document.title = t }
  }, [])
  const what = p.what ?? 'page'
  return (
    <section class="wrap sect notfound" style={{ maxWidth: '40rem' }}>
      <p class="stamp num">404</p>
      <h1 class="h2">{what === 'find' ? 'No find here' : what === 'journal' ? 'No journal here' : 'Nothing here'}</h1>
      <p>{what === 'find' ? 'This link points to a find that was deleted, that its owner made private, or that never existed.'
        : what === 'journal' ? 'No field journal has this name. Check the link, or open the sample journal.'
        : 'This address is not a page of Need to Know.'}</p>
      <div class="row-btns"><a class="btn plain" href="/share">Share a find</a><a class="btn ghost" href="/j/sample">The sample journal</a></div>
    </section>
  )
}
