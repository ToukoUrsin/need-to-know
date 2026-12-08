import N from '../numbers.json'
import { Evidence } from '../ui/Evidence'

export function EvidencePage() {
  const h = (N as any).heldout, d = (N as any).dev, s = (N as any).sponsorFeature, w = (N as any).wild, fw = (N as any).filmWall
  return (
    <>
      {w && (
        <section class="wrap sect" id="wild" style={{ borderTop: 0 }}>
          <div class="cols">
            <div>
              <h2>How often old notes give the spot away</h2>
              <p>We drew a random sample of research-grade (community-identified) iNaturalist observations of plants whose location iNaturalist hides, in the United States ({w.populationTotal.toLocaleString('en-US')} such observations on {w.collectedAt.slice(0, 10)}). {w.withNotesPct}% carry notes. A separate rater read {w.checked} of those notes, from {w.observers} observers, without seeing any output of the tool, and marked the ones that name a place smaller than the hidden square: a trail, a road, a pond, a preserve, a town.</p>
              <p><b>{w.leaks} of {w.checked} ({w.leakPct}%, 95% interval {w.leakCi95[0]}–{w.leakCi95[1]}%) do.</b> Scaled up, that is about {(Math.round(w.estimatePosts / 1000) * 1000).toLocaleString('en-US')} public posts in the United States alone whose notes undo the hiding.</p>
              <p>On the same notes, Need to Know flags {w.checker.caught} of the {w.leaks} ({w.checker.recallPct}%, {w.checker.recallCi95[0]}–{w.checker.recallCi95[1]}%), and {w.checker.precisionPct}% of the notes it flags are ones the rater marked. A plain pattern match for place words, the first thing anyone would try, scores {w.baseline.recallPct}% and {w.baseline.precisionPct}%. On notes that do not leak, Need to Know raises a flag on {w.checker.falseAlarmPct}% and the pattern match on {w.baseline.falseAlarmPct}%.</p>
              {fw && <p>We also ran the real account check, as a stranger sees it (counts only), on {fw.accounts} public iNaturalist accounts picked at random from US accounts whose hidden-location plant observations carry notes, newest 40 notes each, on {fw.runDate}: <b>{fw.notesNamingTheSpot} of {fw.notesChecked} notes ({fw.namingPct}%) name the spot, in {fw.accountsWithANoteNamingTheSpot} of the {fw.accounts} accounts.</b> These are the numbers in the video.</p>}
              <p class="fine">The labels were written and their hash recorded before the tool ran on these notes. The per-note files stay private: a list of posts that name the spot of a hidden plant is what a digger wants. The method and the collector are in eval/wild in the source; {w.bootstrap}.</p>
              <p><a class="btn primary" href="/posted">Check your own observations</a></p>
            </div>
            <figure style={{ margin: 0 }}>
              <figcaption class="label">Notes on hidden plants that name a smaller place</figcaption>
              <div class="dots"><div class="line"><span class="name">Random sample of {w.checked}</span><span class="cells many" aria-hidden="true">{Array.from({ length: w.checked }, (_, i) => <i key={i} class={i < w.leaks ? 'leak' : ''} />)}</span><span class="count">{w.leaks}/{w.checked}</span></div></div>
            </figure>
          </div>
        </section>
      )}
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
