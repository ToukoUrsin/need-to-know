// Scores a run of eval/run.ts against the rater's labels and prints the numbers on the /evidence page.
// Usage: npx tsx eval/score.ts <out.json> <labels.json>
// A labelled phrase counts as caught when any flag overlaps it; a photo still leads to the spot when it has a
// labelled phrase that no flag overlaps. Intervals: 10,000 seeded bootstrap resamples of photos.
import { readFileSync } from 'node:fs'

export function score(out: any[], labels: any[]) {
  const L = new Map(labels.map(l => [l.id, l]))
  const per = out.map(o => {
    const l = L.get(o.id)
    const ph = (l.phrases || []).map((p: string) => { const s = o.text.indexOf(p); return { p, s, e: s + p.length } })
    const covered = ph.map((x: any) => x.s >= 0 && o.flags.some((f: any) => f.start < x.e && f.end > x.s))
    const extra = o.flags.filter((f: any) => !ph.some((x: any) => f.start < x.e && f.end > x.s))
    return { id: o.id, leak: !!l.leak, caught: ph.length ? covered.every(Boolean) : true, anyFlag: o.flags.length > 0, extra: extra.map((f: any) => f.text),
      missed: ph.filter((_: any, i: number) => !covered[i]).map((x: any) => x.p), phrases: ph.length, phCovered: covered.filter(Boolean).length, nFlags: o.flags.length, nExtra: extra.length }
  })
  const n = per.length
  const leakN = per.filter(r => r.leak).length, resid = per.filter(r => r.leak && !r.caught).length
  const clean = per.filter(r => !r.leak), fp = clean.filter(r => r.anyFlag).length
  const phTot = per.reduce((a, r) => a + r.phrases, 0), phCov = per.reduce((a, r) => a + r.phCovered, 0)
  const flTot = per.reduce((a, r) => a + r.nFlags, 0), flEx = per.reduce((a, r) => a + r.nExtra, 0)
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  const B = 10000, st: Record<string, number[]> = { after: [], resid: [], recall: [], prec: [] }
  for (let b = 0; b < B; b++) {
    let a = 0, r = 0, pt = 0, pc = 0, ft = 0, fe = 0
    for (let i = 0; i < n; i++) { const x = per[Math.floor(rnd() * n)]; if (x.leak) a++; if (x.leak && !x.caught) r++; pt += x.phrases; pc += x.phCovered; ft += x.nFlags; fe += x.nExtra }
    st.after.push(a / n); st.resid.push(r / n); st.recall.push(pt ? pc / pt : 0); st.prec.push(ft ? (ft - fe) / ft : 0)
  }
  const ci = (a: number[]) => { a.sort((x, y) => x - y); return [a[Math.floor(B * 0.025)], a[Math.floor(B * 0.975)]].map(v => Math.round(v * 1000) / 10) }
  return { n, asPublished: n, afterStrip: leakN, afterNtk: resid, cleanCaptions: clean.length, cleanCaptionsWithAFlag: fp,
    phraseRecallPct: Math.round(phCov / phTot * 1000) / 10, flagPrecisionPct: Math.round((flTot - flEx) / flTot * 1000) / 10,
    ci95: { afterStripPct: ci(st.after), afterNtkPct: ci(st.resid), phraseRecallPct: ci(st.recall), flagPrecisionPct: ci(st.prec) }, per }
}

if (process.argv[1]?.endsWith('score.ts')) {
  const [outPath, labelsPath] = process.argv.slice(2)
  const { per, ...s } = score(JSON.parse(readFileSync(outPath, 'utf8')), JSON.parse(readFileSync(labelsPath, 'utf8')))
  console.log(JSON.stringify(s, null, 1))
}
