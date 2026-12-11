import N from '../numbers.json'
import { Evidence } from '../ui/Evidence'

export function EvidencePage() {
  const h = (N as any).heldout, d = (N as any).dev, w = (N as any).wild, fw = (N as any).filmWall, lc = (N as any).liveChecks
  const sr = w?.secondRater, hr = h?.secondRater, sa = (N as any).searchAttack, ts = (N as any).inatScale
  return (
    <>
      <h1 class="sr-only">The evidence</h1>
      {w && (
        <section class="wrap sect" id="wild" style={{ borderTop: 0 }}>
          <div class="cols">
            <div>
              <h2>How often old notes give the spot away</h2>
              <p>We drew a random sample of research-grade (community-identified) iNaturalist observations of plants whose location iNaturalist hides, in the United States ({w.populationTotal.toLocaleString('en-US')} such observations on {w.collectedAt.slice(0, 10)}). {w.withNotesPct}% carry notes. {w.checked} of those notes, from {w.observers} observers, were labelled by Claude, an AI rater: one Claude agent with a written rule, which never saw any output of the tool, marked the ones that name a place smaller than the hidden square (a trail, a road, a pond, a preserve, a town). No botanist checked the labels.{sr && <> A second Claude agent with the same rule, blind to the first labels, labelled a random {sr.n} of the notes and agreed on {sr.agree} of {sr.n} (Cohen's kappa {sr.kappa}).</>}</p>
              <p><b>{w.leaks} of {w.checked} ({w.leakPct}%, 95% interval {w.leakCi95[0]}–{w.leakCi95[1]}%) do.</b> Scaled up, that is roughly {(Math.round(w.estimatePosts / 1000) * 1000).toLocaleString('en-US')} public posts in the United States alone whose notes undo the hiding.</p>
              <p>On the same notes, Need to Know flags {w.checker.caught} of the {w.leaks} ({w.checker.recallPct}%, {w.checker.recallCi95[0]}–{w.checker.recallCi95[1]}%), and {w.checker.precisionPct}% of the notes it flags are ones the AI rater marked. A plain pattern match for place words, the first thing anyone would try, scores {w.baseline.recallPct}% and {w.baseline.precisionPct}%. On notes that do not leak, Need to Know raises a flag on {w.checker.falseAlarmPct}% and the pattern match on {w.baseline.falseAlarmPct}%.</p>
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
            <p>These photos were collected after the rules were frozen. The labels are by Claude, an AI rater: one Claude agent, which never saw the tool's output, marked which words lead to the spot.{hr && <> A second Claude agent, blind to the first labels and to the tool, labelled all {hr.n} photos and agreed with the first on {hr.agree} of {hr.n} on whether a photo leads to the spot (Cohen's kappa {hr.kappa}).</>} The tool flags {h.phraseRecallPct}% of the marked words. {h.flagPrecisionPct}% of its flags are words the AI rater marked. Most of the rest are place names the rater let pass, like a park or a township. Some are photographers' names, and some are plain words like "yellow" that happen to name a place. {h.cleanCaptionsWithAFlag} of the {h.cleanCaptions} captions that do not leak get at least one flag.</p>
            <p>What it misses: names that are not on the map as places, like a research station, a museum, a state capitol or a river with no name tag in the square. On the {d.n} photos the rules were tuned on, {d.afterStrip} leaked after GPS removal and {d.afterNtk} after Need to Know. That number is better than the one above, and we lead with the harder one.</p>
          </div>
          <Evidence link={false} />
        </div>
      </section>
      {sa && ts && (
        <section class="wrap sect" id="search-attack">
          <div class="cols">
            <div>
              <h2>A digger with a search box</h2>
              <p>No AI in this test: each caption's capitalised phrases go into OpenStreetMap's Nominatim and Photon, searched inside the public square, and <b>a top-5 result lands within 1 km of the plant for {sa.within1km.strip} of the {sa.n} photos once the GPS is removed ({sa.within1km.stripCi95[0].toFixed(1)}–{sa.within1km.stripCi95[1].toFixed(1)}%) and {sa.within1km.rewrite} after Need to Know's rewrite ({sa.within1km.rewriteCi95[0].toFixed(1)}–{sa.within1km.rewriteCi95[1].toFixed(1)}%)</b>, against about {Math.round(sa.chanceLevel1km.rewrite)} by luck. {sa.residual.viaStateOrCountryName} of those {sa.within1km.rewrite} come through a state name the photographer wrote, which finds places named after the state, like the Minnesota State Capitol.</p>
              {sa.history?.c5134a1 && <p>The same test showed that a state the rewrite added on its own was a search word too: "Georgia" finds "Georgia's Living Wetlands" at the nature centre the caption named. The rewrite now adds back only the area names the caption had, which took the count after the rewrite from {sa.history.c5134a1.within1km.rewrite} to {sa.history['721e13f']?.within1km.rewrite ?? sa.within1km.rewrite}.{sa.history['721e13f'] && <> Plant and animal names now stay in the caption, but one that a mapped place within 2 km carries is cut: "Pitcher Plant", with the Pitcher Plant Trail 220 m from the photo. That took it to {sa.within1km.rewrite}.</>}</p>}
              <p>On {ts.date.slice(0, 10)} iNaturalist showed {ts.taxonHidden.toLocaleString('en-US')} observations hidden because of the species ({ts.taxonHiddenPlants.toLocaleString('en-US')} plants), and in a random sample {ts.withNote.allTaxonHidden.sharePct}% of them carry a note: about {(Math.round(ts.withNote.allTaxonHidden.estimate / 1000) * 1000).toLocaleString('en-US')} notes for a digger to read.</p>
              <p class="fine">Method, the script and the per-photo results (no coordinates): eval/search and eval/scale in the source.</p>
            </div>
          </div>
        </section>
      )}
      <section class="wrap sect">
        <div class="cols">
          <div>
            <h2>Who can read the exact spot</h2>
            <p>The exact point lives in its own table, and row level security in the Amplify database decides who reads it. A script signs up an owner, an invited friend, a stranger and two more accounts, and sends {lc.checks} requests to the cloud preview through the public Data API: as each of them, signed out, and as the two shared demo accounts.</p>
            <p><b>{lc.refusals} requests should be refused, and {lc.refusals - lc.leaked} were. The {lc.allowed} that should work did.</b> In {lc.races} rounds two accounts accepted one invite link at the same moment, and each time exactly one got in.</p>
            <p>The same checks with row level security off on the same tables leaked {lc.rlsOffLeaked} of {lc.rlsOffRefusals}. They are listed here. That run used the Amplify local stack, because the AWS account does not allow a second cloud environment, and the stack was deleted afterwards.</p>
            <p class="fine">Run it yourself: scripts/live-checks.ts in the source. Every answer is in eval/live-checks.json.</p>
          </div>
          <table class="probe">
            <thead><tr><th>Request</th><th>Policies on</th><th>Policies off</th></tr></thead>
            <tbody>{lc.leakRows.map((r: any) => <tr key={r.attempt}><td>{r.attempt}</td><td class="mono">{r.withRls}</td><td class="mono bad">{r.withoutRls}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </>
  )
}
