// Post it your way: the share card in three styles and three sizes, drawn from the public half only, as a PNG that holds the
// picture and nothing else. Download it, copy it, or hand it to the phone's share sheet.
import { useEffect, useRef, useState } from 'preact/hooks'
import { CARD_SIZES, CARD_STYLES, cardFileName, cardPng, saveBlob, type CardInput, type CardSize, type CardStyle } from '../shareCard'
import * as I from './icons'

export function CardStudio(p: { card: CardInput; heading?: string; startStyle?: CardStyle }) {
  const [style, setStyle] = useState<CardStyle>(p.startStyle ?? 'journal')
  const [size, setSize] = useState<CardSize>('chat')
  const [url, setUrl] = useState(''); const [blob, setBlob] = useState<Blob | null>(null)
  const [err, setErr] = useState(''); const [note, setNote] = useState('')
  const key = JSON.stringify([p.card.image.length, p.card.image.slice(-64), p.card.caption, p.card.species, p.card.common, p.card.credit, p.card.cell.id, p.card.journal, p.card.entry, style, size])
  const last = useRef('')
  useEffect(() => {
    let live = true
    last.current = key; setErr(''); setNote('')
    cardPng(p.card, style, size).then(b => {
      if (!live) return
      setBlob(b); setUrl(old => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b) })
    }, () => { if (live) setErr('The card could not be drawn in this browser. Try another style or browser.') })
    return () => { live = false }
  }, [key])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [])
  const name = cardFileName(p.card, style, size)
  const file = blob ? new File([blob], name, { type: 'image/png' }) : null
  const canShare = !!file && typeof navigator !== 'undefined' && 'canShare' in navigator && navigator.canShare({ files: [file] })
  const canCopy = typeof window !== 'undefined' && 'ClipboardItem' in window && !!navigator.clipboard?.write
  const sz = CARD_SIZES.find(s => s.id === size)!
  return (
    <section class="studio" aria-label="Your share card">
      <div class="studio-card">
        <div class={'studio-frame ' + size} style={{ aspectRatio: sz.w + ' / ' + sz.h }}>
          {url ? <img src={url} alt={`Share card, ${CARD_STYLES.find(s => s.id === style)!.name} style, ${sz.w} × ${sz.h}: ${p.card.common ?? p.card.species}. ${p.card.caption}`} /> : <span class="hint" role="status">Drawing the card…</span>}
        </div>
      </div>
      <div class="studio-side">
        <h2 class="studio-h">{p.heading ?? 'Post it your way'}</h2>
        <fieldset class="chips">
          <legend class="label">Style</legend>
          {CARD_STYLES.map(s => <label key={s.id} class={'chip' + (style === s.id ? ' on' : '')}><input type="radio" name="card-style" class="vh" checked={style === s.id} onChange={() => setStyle(s.id)} />{s.name}</label>)}
        </fieldset>
        <p class="hint studio-what">{CARD_STYLES.find(s => s.id === style)!.what}</p>
        <fieldset class="chips">
          <legend class="label">Size</legend>
          {CARD_SIZES.map(s => <label key={s.id} class={'chip' + (size === s.id ? ' on' : '')}><input type="radio" name="card-size" class="vh" checked={size === s.id} onChange={() => setSize(s.id)} />{s.name} <span class="num">{s.w}×{s.h}</span></label>)}
        </fieldset>
        <p class="hint">{sz.name}: for {sz.for}.</p>
        <div class="row-btns">
          <button type="button" class="btn plain" disabled={!blob} onClick={() => blob && saveBlob(blob, name)}><I.Down />Download PNG</button>
          {canShare && <button type="button" class="btn ghost" onClick={() => navigator.share({ files: [file!], title: p.card.common ?? p.card.species }).catch(() => {})}>Share…</button>}
          {canCopy && <button type="button" class="btn ghost" disabled={!blob} onClick={async () => {
            try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob! })]); setNote('Copied: paste it into the chat or post.') } catch { setNote('This browser did not let the page copy an image. Use Download.') }
          }}>Copy image</button>}
        </div>
        {note && <p class="hint" role="status">{note}</p>}
        {err && <p class="err" role="alert">{err}</p>}
        <p class="fine">The card is drawn in your browser from what everyone sees: the photo, the clean caption and the 0.2° square. The PNG holds the picture only, with no location or camera data.</p>
      </div>
    </section>
  )
}
