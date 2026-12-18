import { useEffect, useRef, useState } from 'preact/hooks'
import { searchTaxa, type Taxon, type Verdict } from '../core/sensitivity'
import { lookupFetch } from '../net'

/** A find the owner names in their own words ("osprey nest", "fossil bed", "unidentified orchid"), or "not identified":
 *  no iNaturalist taxon, so no species check, and the find counts as sensitive. */
export const NOT_IDENTIFIED = 'not identified'
export const isNamed = (t?: Taxon | null): boolean => !!t && t.rank === 'named'
export const namedTaxon = (name: string): Taxon => ({ id: 0, name: name.trim().replace(/\s+/g, ' ').slice(0, 80), rank: 'named' })

export function Species(p: { taxon: Taxon | null; onPick: (t: Taxon) => void; startQuery?: string }) {
  const [q, setQ] = useState(p.startQuery ?? ''); const [list, setList] = useState<Taxon[]>([]); const [open, setOpen] = useState(!!p.startQuery)
  const [own, setOwn] = useState(false); const [ownName, setOwnName] = useState('')
  const t = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (q.trim().length < 3) { setList([]); return }
    clearTimeout(t.current); t.current = setTimeout(() => searchTaxa(q, lookupFetch).then(setList).catch(() => setList([])), 250) as any
  }, [q])
  const named = isNamed(p.taxon)
  function takeOwn(e: Event) {
    e.preventDefault()
    const n = ownName.trim()
    if (n.length < 2) return
    p.onPick(namedTaxon(n)); setOwn(false); setOwnName('')
  }
  return (
    <div class="field">
      <label class="label" for="sp">What is it? <span class="quiet">(a species, or your own words)</span></label>
      {p.taxon && (named
        ? <p class="picked-sp">{p.taxon.name[0].toUpperCase() + p.taxon.name.slice(1)} <span class="quiet">· your own name, no species</span></p>
        : <p class="picked-sp">{p.taxon.commonName ? <>{p.taxon.commonName} · </> : null}<i>{p.taxon.name}</i></p>)}
      <input id="sp" autocomplete="off" placeholder={p.taxon ? 'Change the species' : 'Start typing a name, e.g. pitcher plant'} value={q}
        onInput={e => { setQ((e.target as HTMLInputElement).value); setOpen(true) }} onFocus={() => setOpen(true)} />
      {open && list.length > 0 && (
        <ul class="suggest" role="listbox">
          {list.slice(0, 8).map(x => <li key={x.id}><button type="button" onClick={() => { p.onPick(x); setQ(''); setOpen(false) }}>{x.commonName ? x.commonName + ' · ' : ''}<i>{x.name}</i></button></li>)}
        </ul>
      )}
      {!own ? (
        <button type="button" class="link-btn own-open" onClick={() => setOwn(true)}>No species to pick? Name it yourself</button>
      ) : (
        <form class="own-name" onSubmit={takeOwn}>
          <label class="label" for="own">Your name for the find</label>
          <div class="coord" style={{ gridTemplateColumns: '1fr auto' }}>
            <input id="own" maxLength={80} autocomplete="off" placeholder="e.g. osprey nest, fossil bed, unidentified orchid" value={ownName} onInput={e => setOwnName((e.target as HTMLInputElement).value)} />
            <button class="btn ghost" disabled={ownName.trim().length < 2}>Use this name</button>
          </div>
          <button type="button" class="link-btn" onClick={() => { p.onPick(namedTaxon(NOT_IDENTIFIED)); setOwn(false); setOwnName('') }}>Not identified</button>
          <span class="hint">The public page shows this name where a species would be. A place in it is checked like the caption.</span>
        </form>
      )}
    </div>
  )
}

export function SensitivityNote(p: { verdict: Verdict | null; taxon: Taxon }) {
  const v = p.verdict
  if (isNamed(p.taxon)) return <div class="verdict hot"><b>Treated as sensitive</b>No species to ask iNaturalist about, so the spot stays private like a hidden species'. The caption check runs the same.</div>
  if (!v) return <div class="verdict"><b>Checking {p.taxon.commonName ?? p.taxon.name}…</b>Asking iNaturalist whether it hides this species here.</div>
  if (v.basis === 'lookup-failed') return <div class="verdict hot"><b>Treated as sensitive</b>iNaturalist did not answer, so the check assumes the worst.</div>
  if (v.sensitive) return <div class="verdict hot"><b>Sensitive here</b>{v.reasons[0]}</div>
  return <div class="verdict"><b>Not on a hidden list here</b>Neither iNaturalist nor the watchlist hides {p.taxon.name} in this area. The caption check still runs: a named spot is a named spot.</div>
}
