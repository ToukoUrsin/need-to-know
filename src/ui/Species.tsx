import { useEffect, useRef, useState } from 'preact/hooks'
import { searchTaxa, type Taxon, type Verdict } from '../core/sensitivity'
import { lookupFetch } from '../net'

export function Species(p: { taxon: Taxon | null; onPick: (t: Taxon) => void }) {
  const [q, setQ] = useState(''); const [list, setList] = useState<Taxon[]>([]); const [open, setOpen] = useState(false)
  const t = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (q.trim().length < 3) { setList([]); return }
    clearTimeout(t.current); t.current = setTimeout(() => searchTaxa(q, lookupFetch).then(setList).catch(() => setList([])), 250) as any
  }, [q])
  return (
    <div class="field">
      <label class="label" for="sp">What is it? <span class="quiet">(needed: iNaturalist hides some species only)</span></label>
      {p.taxon && <p class="picked-sp">{p.taxon.commonName ? <>{p.taxon.commonName} · </> : null}<i>{p.taxon.name}</i></p>}
      <input id="sp" autocomplete="off" placeholder={p.taxon ? 'Change the species' : 'Start typing a name, e.g. pitcher plant'} value={q}
        onInput={e => { setQ((e.target as HTMLInputElement).value); setOpen(true) }} onFocus={() => setOpen(true)} />
      {open && list.length > 0 && (
        <ul class="suggest" role="listbox">
          {list.slice(0, 8).map(x => <li key={x.id}><button type="button" onClick={() => { p.onPick(x); setQ(''); setOpen(false) }}>{x.commonName ? x.commonName + ' · ' : ''}<i>{x.name}</i></button></li>)}
        </ul>
      )}
    </div>
  )
}

export function SensitivityNote(p: { verdict: Verdict | null; taxon: Taxon }) {
  const v = p.verdict
  if (!v) return <div class="verdict"><b>Checking {p.taxon.commonName ?? p.taxon.name}…</b>Asking iNaturalist whether it hides this species here.</div>
  if (v.basis === 'lookup-failed') return <div class="verdict hot"><b>Treated as sensitive</b>iNaturalist did not answer, so the check assumes the worst.</div>
  if (v.sensitive) return <div class="verdict hot"><b>Sensitive here</b>{v.reasons[0]}</div>
  return <div class="verdict"><b>Not on a hidden list here</b>Neither iNaturalist nor the watchlist hides {p.taxon.name} in this area. The caption check still runs: a named spot is a named spot.</div>
}
