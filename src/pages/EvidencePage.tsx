import { useEffect, useState } from 'preact/hooks'
import N from '../numbers.json'
import LC from '../../eval/live-checks.json'
import BUDGET from '../../eval/budget.json'
import { backend } from '../backend'
import { Evidence } from '../ui/Evidence'

// The source of every claim on this page, on the public branch the app is built from
const GH = 'https://github.com/ToukoUrsin/need-to-know'
const src = (path: string) => `${GH}/tree/share/${path}`
const commit = (sha: string) => <a href={`${GH}/commit/${sha}`} class="mono">{sha}</a>

interface LogRow { n: number; who: string; what: string; expect: 'allowed' | 'refused'; status: number | null; code: string | null; rows: number | null; got: boolean; pass: boolean }
/** What the backend answered, as the log has it: "401 42501", "200 · 0 rows", "no answer" */
function answer(r: LogRow): string {
  if (r.status == null) return r.code ? 'error ' + r.code : 'no answer'
  return r.status + (r.code ? ' ' + r.code : '') + (r.rows != null && !r.code ? ` · ${r.rows} row${r.rows === 1 ? '' : 's'}` : '')
}
const utc = (iso: string) => iso.slice(0, 16).replace('T', ' ') + ' UTC'

function Log(p: { rows: LogRow[]; rlsOff?: boolean; label: string }) {
  return (
    <div class="logbox" tabIndex={0} role="region" aria-label={p.label}>
      <table class="log">
        <thead><tr><th>Who · request</th><th>Expected</th><th>Got</th><th><span class="sr-only">Result</span></th></tr></thead>
        <tbody>{p.rows.map(r => {
          const leaked = r.expect === 'refused' && r.got
          return (
            <tr key={r.n} class={leaked ? 'leaked' : ''}>
              <td class="req"><b>{r.who}</b> · {r.what}</td>
              <td class="exp">{r.expect}</td>
              <td class="got mono">{answer(r)}</td>
              <td class="ok">{leaked ? 'leaked' : r.pass ? '✓' : '✗'}</td>
            </tr>
          )
        })}</tbody>
      </table>
    </div>
  )
}

/** The count of stored place names, read from the database now (place_stats, counted at deploy and after each seed load) */
function PlaceCount() {
  const [s, setS] = useState<{ place_names: number; squares: number; counted_at: string } | null | 'error'>(null)
  useEffect(() => {
    backend.from('place_stats').select('place_names, squares, counted_at').maybeSingle()
      .then((r: any) => setS(r.error || !r.data ? 'error' : r.data), () => setS('error'))
  }, [])
  if (s === null) return <p class="stat"><span class="stat-n num">…</span> <span class="stat-l">reading the count from the database</span></p>
  if (s === 'error') return <p class="stat"><span class="stat-l">The database did not answer just now; reload to read the count.</span></p>
  return (
    <p class="stat"><span class="stat-n num">{Number(s.place_names).toLocaleString('en-US')}</span> <span class="stat-l">place names stored, for {Number(s.squares).toLocaleString('en-US')} seeded squares. Read live from the database's <code>place_stats</code> row, counted {utc(new Date(s.counted_at).toISOString())}.</span></p>
  )
}

/** The size of the whole database, read now: pg_database_size through the db_stats view */
function DbSize() {
  const [s, setS] = useState<{ db_bytes: number; read_at: string } | null | 'error'>(null)
  useEffect(() => {
    backend.from('db_stats').select('db_bytes, read_at').maybeSingle()
      .then((r: any) => setS(r.error || !r.data ? 'error' : r.data), () => setS('error'))
  }, [])
  if (s === null) return <p class="stat"><span class="stat-n num">…</span> <span class="stat-l">reading the database size</span></p>
  if (s === 'error') return <p class="stat"><span class="stat-l">The database did not answer just now; reload to read its size.</span></p>
  const b = Number(s.db_bytes)
  return (
    <p class="stat"><span class="stat-n num">{Math.round(b / 1e6).toLocaleString('en-US')} MB</span> <span class="stat-l">the whole database, place names included ({b.toLocaleString('en-US')} bytes). Read live from the database's <code>db_stats</code> view (<code>pg_database_size</code>) at {utc(new Date(s.read_at).toISOString())}.</span></p>
  )
}

/** The AWS budget reading saved in eval/budget.json: fetched by API, dated */
function Budget() {
  const B = BUDGET as any, bu = B.budget.response, ce = B.costExplorer
  const usd = (x: string, d = 2) => '$' + Number(x).toFixed(d)
  const month = new Date(B.fetchedAt).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const lastDay = new Date(Date.parse(ce.endExclusive) - 864e5).getUTCDate()
  return (
    <>
      <p class="stat"><span class="stat-n num">{usd(bu.CalculatedSpend.ActualSpend.Amount)}</span> <span class="stat-l">actual and {usd(bu.CalculatedSpend.ForecastedSpend.Amount)} forecast for {month}, on the AWS Budgets alarm <code>{bu.BudgetName}</code> ({usd(bu.BudgetLimit.Amount)} a month on the {bu.CostFilters.Service.join(', ')} service, credits counted). Fetched by API on {utc(B.fetchedAt)}; AWS last updated it at {utc(new Date(bu.LastUpdatedTime).toISOString())}.</span></p>
      <p class="fine">Before credits, Cost Explorer shows {usd(ce.usageUsd, 4)} of Amplify usage for 1–{lastDay} {month}, and {usd(String(Math.abs(Number(ce.creditUsd))), 4)} in credits against it. Both readings cover every Amplify app on the account, this one included. As AWS returned them: <a href={src('eval/budget.json')}>eval/budget.json</a>.</p>
    </>
  )
}

export function EvidencePage() {
  const h = (N as any).heldout, d = (N as any).dev, w = (N as any).wild, fw = (N as any).filmWall
  const sr = w?.secondRater, hr = h?.secondRater, sa = (N as any).searchAttack, ts = (N as any).inatScale, af = (N as any).afterFreeze
  const pv = (LC as any).production, off = (LC as any).rlsOff, offJ = (LC as any).rlsOffJournal
  const offJRefusals: LogRow[] = offJ ? offJ.rows.filter((r: LogRow) => r.expect === 'refused') : []
  const offJSorted = [...offJRefusals.filter(r => r.got), ...offJRefusals.filter(r => !r.got)]
  const offRefusals: LogRow[] = off.rows.filter((r: LogRow) => r.expect === 'refused')
  const offSorted = [...offRefusals.filter(r => r.got), ...offRefusals.filter(r => !r.got)]
  return (
    <>
      <section class="wrap sect ev-top" id="search-attack" style={{ borderTop: 0 }}>
        <p class="label">A digger with a search box · no AI in this test</p>
        <h1 class="ev-big num" aria-label={`${sa.within1km.strip} photos found before, ${sa.within1km.rewrite} after`}>{sa.within1km.strip}<span class="arrow" aria-hidden="true"> → </span><span class="after">{sa.within1km.rewrite}</span></h1>
        <p class="ev-sub">of {sa.n} public photos of hidden species: a search box finds the plant within 1 km once the GPS is removed → after Need to Know's rewrite. About {Math.round(sa.chanceLevel1km.rewrite)} by luck.</p>
        <div class="cols">
          <div>
            <dl class="facts">
              <dt>Method</dt>
              <dd>Each caption (title and description from Wikimedia Commons, GPS removed; then as Need to Know publishes it) is cut into its capitalised phrases by fixed rules that share no code with the checker. Every phrase goes to OpenStreetMap's Nominatim and Photon, searched inside the public 0.2° square. A photo counts when any top-5 answer lies within 1 km of the photo's own Commons coordinates.</dd>
              <dt>Counts</dt>
              <dd>Within 500 m: {sa.within500m.strip} → {sa.within500m.rewrite}. <b>Within 1 km: {sa.within1km.strip} → {sa.within1km.rewrite}</b> (95% intervals {sa.within1km.stripCi95[0]}–{sa.within1km.stripCi95[1]}% and {sa.within1km.rewriteCi95[0]}–{sa.within1km.rewriteCi95[1]}%). Within 2 km: {sa.within2km.strip} → {sa.within2km.rewrite}. The rewrite stopped {sa.within1km.stoppedByRewrite} and made {sa.within1km.newAfterRewrite} new.</dd>
              <dt>Run</dt>
              <dd>{sa.date}, rules at {commit(sa.rulesCommit)} (caption.ts sha1 <span class="mono">{sa.captionSha1}</span>), on the geocoder answers saved on {sa.geocoderAnswersDate}.</dd>
              <dt>Source</dt>
              <dd><a href={src('eval/search')}>eval/search</a> on GitHub: the method, the script and the result per photo (its Commons page, the phrases sent, the distance band found; no coordinates).</dd>
              <dt>Rerun</dt>
              <dd><code class="cmd">{sa.rerun}</code></dd>
            </dl>
            <p>{sa.residual.viaStateOrCountryName} of the {sa.within1km.rewrite} still found come through a state or country name the photographer wrote, which finds places named after the state, like the Minnesota State Capitol; the other {sa.residual.other} through names the rules keep, such as "Smithsonian".</p>
          </div>
          <Evidence link={false} wild={false} />
        </div>
      </section>

      {w && (
        <section class="wrap sect" id="wild">
          <div class="cols">
            <div>
              <h2>How often old notes give the spot away</h2>
              <p class="ai-tag">Labels by Claude, an AI rater, not a botanist</p>
              <p>We drew a random sample of research-grade (community-identified) iNaturalist observations of plants whose location iNaturalist hides, in the United States ({w.populationTotal.toLocaleString('en-US')} such observations on {w.collectedAt.slice(0, 10)}). {w.withNotesPct}% carry notes. {w.checked} of those notes, from {w.observers} observers, were labelled by Claude, an AI rater: one Claude agent with a written rule, which never saw any output of the tool, marked the ones that name a place smaller than the hidden square (a trail, a road, a pond, a preserve, a town).{sr && <> A second Claude agent with the same rule, blind to the first labels, labelled a random {sr.n} of the notes and agreed on {sr.agree} of {sr.n} (Cohen's kappa {sr.kappa}).</>}</p>
              <p><b>{w.leaks} of {w.checked} ({w.leakPct}%, 95% interval {w.leakCi95[0]}–{w.leakCi95[1]}%) do.</b> Scaled up, that is roughly {(Math.round(w.estimatePosts / 1000) * 1000).toLocaleString('en-US')} public posts in the United States alone whose notes undo the hiding.</p>
              <p>On the same notes, Need to Know flags {w.checker.caught} of the {w.leaks} ({w.checker.recallPct}%, {w.checker.recallCi95[0]}–{w.checker.recallCi95[1]}%), and {w.checker.precisionPct}% of the notes it flags are ones the AI rater marked (checker at {commit(w.checker.commit)}). A plain pattern match for place words scores {w.baseline.recallPct}% and {w.baseline.precisionPct}%. On notes that do not leak, Need to Know raises a flag on {w.checker.falseAlarmPct}% and the pattern match on {w.baseline.falseAlarmPct}%.</p>
              {fw && <p>We also ran the real account check, as a stranger sees it (counts only), on {fw.accounts} public iNaturalist accounts picked at random from US accounts whose hidden-location plant observations carry notes, newest 40 notes each, on {fw.runDate}: <b>{fw.notesNamingTheSpot} of {fw.notesChecked} notes ({fw.namingPct}%) name the spot, in {fw.accountsWithANoteNamingTheSpot} of the {fw.accounts} accounts.</b> The run, on {fw.runDate} with the app at {commit(fw.runCommit)}, is <a href={src('scripts/wall-run.mjs')}>scripts/wall-run.mjs</a>: it picks the accounts from the public iNaturalist API with a fixed seed ({fw.seed}), opens /posted for each in a headless browser and keeps only the totals. The account list stays private, because it names real people. Rerun: <code class="cmd">node scripts/wall-run.mjs pick --out DIR</code>, then <code class="cmd">run</code> and <code class="cmd">totals</code> with the same <code>--out</code>.</p>}
              {ts && <p>On {ts.date.slice(0, 10)} iNaturalist showed {ts.taxonHidden.toLocaleString('en-US')} observations hidden because of the species ({ts.taxonHiddenPlants.toLocaleString('en-US')} plants), and in a random sample {ts.withNote.allTaxonHidden.sharePct}% of them carry a note: about {(Math.round(ts.withNote.allTaxonHidden.estimate / 1000) * 1000).toLocaleString('en-US')} notes for a digger to read (<a href={src('eval/scale')}>eval/scale</a>).</p>}
              <p class="fine">The labels were written and their hash recorded before the tool ran on these notes. The per-note files stay private: a list of posts that name the spot of a hidden plant is what a digger wants. Method and collector: <a href={src('eval/wild')}>eval/wild</a>; {w.bootstrap}.</p>
              <p><a class="btn primary" href="/posted">Check your own observations</a></p>
            </div>
            <figure style={{ margin: 0 }}>
              <figcaption class="label">Notes on hidden plants that name a smaller place · AI-rater labels</figcaption>
              <div class="dots"><div class="line"><span class="name">Random sample of {w.checked}</span><span class="cells many" aria-hidden="true">{Array.from({ length: w.checked }, (_, i) => <i key={i} class={i < w.leaks ? 'leak' : ''} />)}</span><span class="count">{w.leaks}/{w.checked}</span></div></div>
            </figure>
          </div>
        </section>
      )}

      <section class="wrap sect" id="access">
        <h2>Who can read the exact spot</h2>
        <p>The exact point lives in its own table, and row level security in the Amplify database decides who reads it. A script (<a href={src('scripts/live-checks.ts')}>scripts/live-checks.ts</a>) signs up an owner, an invited friend, a stranger and two more accounts, and sends {pv.checks} requests to the production app through the public Data API: as each of them, signed out, and as the two shared demo accounts.</p>
        <p class="stat"><span class="stat-n num">{pv.passed}/{pv.checks}</span> <span class="stat-l">as expected on production, {utc(pv.at)} (app at {commit(pv.commit)}): {pv.refusedAsExpected} of {pv.refusals} refusals held, {pv.allowedWorked} of {pv.allowedChecks} allowed requests worked.</span></p>
        <Log rows={pv.rows} label={`All ${pv.checks} requests of the production run on ${utc(pv.at)}`} />
        <p class="fine">The whole log, as the script wrote it: <a href={src('eval/live-checks.json')}>eval/live-checks.json</a> (<code>production</code>; the run on the cloud preview before it, {(LC as any).preview.passed}/{(LC as any).preview.checks}, is under <code>preview</code>).</p>

        <h3 class="h3">Row level security off: {off.leaked} of {off.refusals} refusals leaked</h3>
        <p>The same script with row level security turned off on the same five tables (grants, constraints and functions unchanged), on {utc(off.at)}. That run used the Amplify local stack, because the AWS account does not allow a second cloud environment, and the stack was deleted right after. The {off.leaked} leaks are listed first.</p>
        <Log rows={offSorted} rlsOff label={`The ${off.refusals} refusals with row level security off`} />
        <p class="fine">Log: <a href={src('eval/live-checks.json')}>eval/live-checks.json</a> (<code>rlsOff</code>).</p>

        {pv.journal && <>
          <h3 class="h3">Field journals: one invite opens every point of one journal</h3>
          <p>A journal lists every find of one account, and their squares together are a list of places to search, so a journal is private until its keeper makes it unlisted (anyone with the link to its id) or public. The database enforces that, not the page: the row policy on <code>journals</code>, <code>open_journal</code> and <code>journal_find_ids</code>, and <code>finds.journal_id</code> is no longer readable, so public finds cannot be tied together by it. A journal invite makes the account that opens it a member of the whole journal: row level security then gives it the exact point of every find in that journal, also of finds added later, and nothing outside it. The same script signs up a keeper, two members, a stranger and two more accounts and asks {pv.journal.checks} more requests of production: members read every point, a stranger and a signed-out client read none, a member cannot pass the journal on, rename it or see who else is in it, a removed member loses the points at once, one invite opened by two accounts at the same moment lets exactly one in, and the shared demo member reads the sample journal and nothing else.</p>
          <p class="stat"><span class="stat-n num">{pv.journal.passed}/{pv.journal.checks}</span> <span class="stat-l">as expected on production, {utc(pv.at)} (app at {commit(pv.commit)}): {pv.journal.refusedAsExpected} of {pv.journal.refusals} refusals held, {pv.journal.allowedWorked} of {pv.journal.allowedChecks} allowed requests worked.</span></p>
          <Log rows={pv.journal.rows} label={`All ${pv.journal.checks} journal requests of the production run on ${utc(pv.at)}`} />
          {offJ ? <>
            <h4 class="h3">Journals with row level security off: {offJ.leaked} of {offJ.refusals} refusals leaked</h4>
            <p>The same script on the Amplify local stack, {utc(offJ.at)}: first as deployed ({offJ.withRls.journal.passed}/{offJ.withRls.journal.checks} journal requests as expected, {offJ.withRls.journal.leaked} leaked), then with row level security off on the eight tables (the five above and <code>journals</code>, <code>journal_members</code>, <code>journal_invites</code>; grants, constraints and functions unchanged). Without the policies a stranger reads a journal's points, lists its members and invites, renames it or makes it public, a member passes it on, and private and unlisted journals can be listed. The {offJ.refusedAsExpected} refusals that held come from grants (signed-out clients have none on these tables, and nobody can read <code>finds.journal_id</code>), from constraints, and from the functions that open a journal, which check the keeper, the members and the setting themselves. With the policies gone, later checks found what earlier leaks left: a stranger had removed members and a member had deleted a point. The leaks are listed first. There is no sample journal on a local stack, so the demo-member checks ran only in the cloud.</p>
            <Log rows={offJSorted} rlsOff label={`The ${offJ.refusals} journal refusals with row level security off`} />
            <p class="fine">Log: <a href={src('eval/live-checks.json')}>eval/live-checks.json</a> (<code>rlsOffJournal</code>); the run script: <a href={src('ops/rls-off/run.sh')}>ops/rls-off/run.sh</a>.</p>
          </> : <p class="fine">The run with row level security off, above, did not include these journal checks.</p>}
        </>}
      </section>

      <section class="wrap sect" id="checkable">
        <h2>More to check</h2>
        <h3 class="h3">Stored place names</h3>
        <PlaceCount />
        <DbSize />
        <p class="fine">So a US check reads its square's names from Postgres instead of waiting on the volunteer map servers. How they were built: <a href={src('ops/seed')}>ops/seed</a>.</p>
        <h3 class="h3">Running cost</h3>
        <Budget />
        <h3 class="h3">Built with the AWS Agent Toolkit</h3>
        <p>Claude Code built the app with the Agent Toolkit's <code>aws-amplify</code> skill installed: the install log (2026-12-08), its screenshot and the skill's version record are in <a href={src('docs/agent-toolkit')}>docs/agent-toolkit</a>. They prove the install, not each use: the build sessions are not published. The folder lists the skill's reference files for the parts of Amplify the app uses, and where the app does what they describe.</p>
      </section>

      <section class="wrap sect" id="heldout">
        <div class="cols">
          <div>
            <h2>The same photos, by an AI rater's labels</h2>
            <p class="ai-tag">Labels by Claude, an AI rater, not a botanist</p>
            <p>The {h.n} photos of the search test, labelled by word: a photo "leads to the spot" when its title, description or file names a place smaller than the 0.2° square, by the AI rater's reading. All {h.n} lead to the spot as posted, because the page carries coordinates. Removing the GPS still leaves {h.afterStrip} ({h.afterStripPct}%) whose words give the place away. With the caption flagged and rewritten by the rules frozen before these photos were collected, {h.afterNtk} ({h.afterNtkPct}%) still do (95% interval {h.ci95.afterNtkPct[0]}–{h.ci95.afterNtkPct[1]}%); by today's rules, {af.leakAfterNtk}.</p>
            <p>The labels are by Claude: one Claude agent, which never saw the tool's output, marked which words lead to the spot.{hr && <> A second Claude agent, blind to the first labels and to the tool, labelled all {hr.n} photos and agreed with the first on {hr.agree} of {hr.n} on whether a photo leads to the spot (Cohen's kappa {hr.kappa}).</>} The frozen rules flag {h.phraseRecallPct}% of the marked words, and {h.flagPrecisionPct}% of their flags are words the AI rater marked (today's rules: {af.recall}% and {af.precision}%). {h.cleanCaptionsWithAFlag} of the {h.cleanCaptions} captions that do not leak got at least one flag (today: {af.harmlessFlagged.replace('/', ' of ')}).</p>
            <p>What it misses: names that are not on the map as places, like a research station, a museum or a state capitol. On the {d.n} photos the rules were tuned on, {d.afterStrip} leaked after GPS removal and {d.afterNtk} after Need to Know; we lead with the harder set.</p>
            <p class="fine">Labels and cases: <a href={src('eval/heldout')}>eval/heldout</a>. Rerun: <code>npm run eval</code>.</p>
          </div>
          <figure style={{ margin: 0 }}>
            <figcaption class="label">Photos that still lead to the spot · AI-rater labels, frozen rules</figcaption>
            <div class="dots" role="img" aria-label={`Of ${h.n} photos, by the AI rater's labels: ${h.asPublished} lead to the place as posted, ${h.afterStrip} after the GPS is removed, ${h.afterNtk} after Need to Know.`}>
              {[['As posted', h.asPublished], ['GPS removed', h.afterStrip], ['After Need to Know', h.afterNtk]].map(([name, k]) => (
                <div class="line" key={name}><span class="name">{name}</span><span class="cells many" aria-hidden="true">{Array.from({ length: h.n }, (_, i) => <i key={i} class={i < (k as number) ? 'leak' : ''} />)}</span><span class="count">{k}/{h.n}</span></div>
              ))}
            </div>
          </figure>
        </div>
      </section>
    </>
  )
}
