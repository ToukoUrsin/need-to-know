import N from '../numbers.json'
import { Evidence } from '../ui/Evidence'

export function EvidencePage() {
  const h = (N as any).heldout, d = (N as any).dev, s = (N as any).sponsorFeature
  return (
    <>
      <section class="wrap sect" style={{ borderTop: 0 }}>
        <div class="cols">
          <div>
            <h2>How well it works, measured on public photos</h2>
            <p>We collected {h.n} photos from Wikimedia Commons of species that iNaturalist hides. Each file page gives the place where the photo was taken. A photo "leads to the spot" when its title, description or file names a place smaller than the 0.2° square. That can be coordinates, or a name a stranger can look up.</p>
            <p>All {h.n} lead to the spot as posted, because the page carries coordinates. Removing the GPS, which camera apps and photo sites already offer, still leaves {h.afterStrip} ({h.afterStripPct}%) whose words give the place away. With the caption flagged and rewritten, {h.afterNtk} ({h.afterNtkPct}%) still do. The 95% interval is {h.ci95.afterNtkPct[0]}–{h.ci95.afterNtkPct[1]}%.</p>
            <p>These photos were collected after the rules were frozen. A separate rater, who never saw the tool's output, marked which words lead to the spot. The tool flags {h.phraseRecallPct}% of those words. {h.flagPrecisionPct}% of its flags are words the rater marked. Most of the rest are place names the rater let pass, like a park or a township. Some are photographers' names, and some are plain words like "yellow" that happen to name a place. {h.cleanCaptionsWithAFlag} of the {h.cleanCaptions} captions that do not leak get at least one flag.</p>
            <p>What it misses: names that are not on the map as places, like a research station, a museum, a state capitol or a river with no name tag in the square. On the {d.n} photos the rules were tuned on, {d.afterStrip} leaked after GPS removal and {d.afterNtk} after Need to Know. That number is better than the one above, and we lead with the harder one.</p>
          </div>
          <Evidence link={false} />
        </div>
      </section>
      <section class="wrap sect">
        <div class="cols">
          <div>
            <h2>Who can read the exact spot</h2>
            <p>The exact point lives in its own table, and row level security in the Amplify database decides who reads it. We signed up an owner, an invited viewer and a stranger, saved a find, and tried {s.attempts} ways to get the point or an invite without being invited.</p>
            <p>With the policies on, {s.withRls.leaked} of {s.attempts} attempts got anything. The owner and the viewer read the point. The same tables and grants with row level security off leaked {s.withoutRls.leaked} of {s.attempts}.</p>
            <p class="fine">Run it yourself: scripts/access-probe.ts in the source.</p>
          </div>
          <table class="probe">
            <thead><tr><th>Attempt</th><th>Policies on</th><th>Policies off</th></tr></thead>
            <tbody>{s.rows.map((r: any) => <tr key={r.attempt}><td>{r.attempt}</td><td class="mono">{r.withRls}</td><td class={'mono' + (r.withoutRls === 'leaked' ? ' bad' : '')}>{r.withoutRls}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </>
  )
}
