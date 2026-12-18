#!/usr/bin/env node
// The 30-account study: the real /posted check run on many real public iNaturalist accounts, one after another, stranger view.
//
//   node scripts/wall-run.mjs pick   --out DIR [--seed 20261208] [--n 30] [--spare 8]
//   node scripts/wall-run.mjs run    --out DIR [--from 0] [--to 38] [--url https://preview-rgpj--need-to-know.amplify.app]
//   node scripts/wall-run.mjs totals --out DIR --numbers src/numbers.json [--numbers other/numbers.json ...] [--film-speed 16]
//
// pick   Seeded random accounts: random observation ids in the range of US plant observations whose taxon iNaturalist hides;
//        the first page after each id, one seeded pick among the observations there that carry notes, its observer. Names are
//        never looked at, sorted on or filtered on. Public API, at most one request a second.
// run    Opens /posted once per account in one headless Chromium (2x device scale), types the account, presses the button and
//        records the stage as a frame sequence until the tally is final. The account name is masked inside the page before
//        anything renders (text replaced, input text transparent); every frame is checked (page text, title, URL, input style)
//        and the count of frames where the name could show is recorded. Needs: npm i --no-save playwright && npx playwright install chromium
// totals Writes aggregates only to the numbers files under "filmWall". The account list, per-account results and frames stay in
//        DIR, which must be outside this repository: they name real people.
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'

const argv = process.argv.slice(2)
const mode = argv[0]
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i > 0 ? argv[i + 1] : d }
const opts = k => argv.flatMap((a, i) => a === '--' + k ? [argv[i + 1]] : [])
const OUT = resolve(opt('out', ''))
if (!opt('out')) throw new Error('--out DIR is required')
if (existsSync(join(process.cwd(), '.git')) && OUT.startsWith(process.cwd() + '/')) throw new Error('--out must be outside the repository')
mkdirSync(OUT, { recursive: true })
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const sleep = ms => new Promise(r => setTimeout(r, ms))

// mulberry32
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

const API = 'https://api.inaturalist.org/v2/observations?iconic_taxa=Plantae&taxon_geoprivacy=obscured&place_id=1&per_page=200&fields=id,description,user.id,user.login'
let lastAt = 0
async function api(url) {
  for (let k = 0; k < 4; k++) {
    const wait = lastAt + 1100 - Date.now(); if (wait > 0) await sleep(wait); lastAt = Date.now()
    const r = await fetch(url, { headers: { 'User-Agent': 'need-to-know-film-wall/1.0' } }).catch(() => null)
    if (r && r.ok) return r.json()
    log('api retry', r?.status); await sleep(5000 * (k + 1))
  }
  throw new Error('iNaturalist API did not answer')
}

async function pick() {
  const seed = +opt('seed', 20261208), n = +opt('n', 30), spare = +opt('spare', 8)
  const R = rng(seed)
  const hi = (await api(API.replace('per_page=200', 'per_page=1') + '&order_by=id&order=desc')).results[0].id
  const lo = (await api(API.replace('per_page=200', 'per_page=1') + '&order_by=id&order=asc')).results[0].id
  const seen = new Set(), picked = []
  let draws = 0
  while (picked.length < n + spare && draws < 400) {
    draws++
    const x = Math.floor(lo + R() * (hi - lo))
    const j = await api(API + '&order_by=id&order=asc&id_above=' + x)
    const withNotes = (j.results ?? []).filter(o => (o.description ?? '').trim().length >= 3)
    const r = R()
    if (!withNotes.length) continue
    const o = withNotes[Math.floor(r * withNotes.length)]
    if (seen.has(o.user.id)) continue
    seen.add(o.user.id)
    picked.push({ order: picked.length, userId: o.user.id, login: o.user.login, drawnAtId: x })
  }
  writeFileSync(join(OUT, 'accounts.json'), JSON.stringify({ seed, n, spare, idRange: [lo, hi], draws, pickedAt: new Date().toISOString(), accounts: picked }, null, 1))
  log('picked', picked.length, 'accounts in', draws, 'draws')
}

function maskScript(login) {
  const esc = login.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(esc, 'gi')
  const fix = n => { if (n && n.nodeValue && re.test(n.nodeValue)) { re.lastIndex = 0; n.nodeValue = n.nodeValue.replace(re, '••••••••') } re.lastIndex = 0 }
  // /posted keeps the username in the URL (?u=...): strip it, so no address bar, title or link a frame could show carries it
  for (const k of ['replaceState', 'pushState']) { const f = history[k].bind(history); history[k] = (s, t, u) => f(s, t, typeof u === 'string' && re.test(u) ? (re.lastIndex = 0, u.replace(re, 'hidden')) : (re.lastIndex = 0, u)) }
  const all = root => { if (!root) return; if (root.nodeType === 3) return fix(root); const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) fix(n) }
  new MutationObserver(ms => { for (const m of ms) { if (m.type === 'characterData') fix(m.target); else m.addedNodes.forEach(all) } })
    .observe(document, { subtree: true, childList: true, characterData: true })
  const st = () => { const s = document.createElement('style'); s.textContent = '#who{color:transparent !important;-webkit-text-security:disc !important;caret-color:transparent !important;text-shadow:none !important}'; document.head.appendChild(s); all(document.body) }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', st); else st()
}

async function run() {
  const { chromium } = await import('playwright')
  const U = opt('url', 'https://preview-rgpj--need-to-know.amplify.app')
  const acc = JSON.parse(readFileSync(join(OUT, 'accounts.json'), 'utf8')).accounts
  const from = +opt('from', 0), to = Math.min(+opt('to', acc.length), acc.length)
  mkdirSync(join(OUT, 'results'), { recursive: true }); mkdirSync(join(OUT, 'frames'), { recursive: true })
  const b = await chromium.launch()
  for (let i = from; i < to; i++) {
    const a = acc[i], tag = String(a.order).padStart(2, '0')
    const resFile = join(OUT, 'results', tag + '.json')
    if (existsSync(resFile) && JSON.parse(readFileSync(resFile, 'utf8')).ok) { log(tag, 'already done'); continue }
    let res
    for (let attempt = 0; attempt < 2; attempt++) {
      res = await runOne(b, U, a, tag, attempt)
      log(tag, 'attempt', attempt, res.ok ? 'ok' : 'not ok', res.error ?? '', 'frames', res.frames, 'unmasked', res.unmaskedFrames)
      if (res.ok) break
      await sleep(20000)
    }
    writeFileSync(resFile, JSON.stringify(res, null, 1))
  }
  await b.close()
}

async function runOne(b, U, a, tag, attempt) {
  const dir = join(OUT, 'frames', tag); mkdirSync(dir, { recursive: true })
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })   // a retry starts a clean sequence
  const ctx = await b.newContext({ viewport: { width: 1000, height: 1080 }, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' })
  await ctx.addInitScript(maskScript, a.login)
  const p = await ctx.newPage()
  const L = a.login.toLowerCase()
  const unmasked = () => p.evaluate(l => {
    const has = s => (s || '').toLowerCase().includes(l)
    const w = document.querySelector('#who')
    const cs = w ? getComputedStyle(w) : null
    const inputHidden = !w || !w.value || (cs.color === 'rgba(0, 0, 0, 0)')
    return has(document.body.innerText) || has(document.title) || has(location.href) || !inputHidden
  }, L).catch(() => true)
  const frames = []; let bad = 0
  const res = { order: a.order, userId: a.userId, attempt, startedAt: new Date().toISOString() }
  try {
    await p.goto(U + '/posted', { waitUntil: 'networkidle', timeout: 60000 }); await p.waitForTimeout(800)
    await p.locator('#who').fill(a.login)
    // the stage: the form, the status rows, the tally and the verdict beside it
    const clip = { x: 0, y: 410, width: 1000, height: 670 }
    const shot = async () => { const t = Date.now() - t0; await p.screenshot({ path: join(dir, 'f' + String(frames.length).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 88, clip }); if (await unmasked()) bad++; frames.push(t) }
    let t0 = Date.now()
    await shot()
    await p.getByRole('button', { name: 'Check my observations' }).click()
    t0 = Date.now() - frames[0]
    let doneAt = 0
    while (Date.now() - t0 < 180000) {
      await shot()
      // keep the stage in view as the tally grows
      const done = await p.evaluate(() => !!document.querySelector('.err') || [...document.querySelectorAll('.tally .fine')].some(e => e.textContent.includes('Checked in')) || [...document.querySelectorAll('.verdict')].some(e => /Nothing found|Not fully checked/.test(e.textContent))).catch(() => false)
      if (done && !doneAt) doneAt = Date.now()
      if (doneAt && Date.now() - doneAt > 1500) break
      await p.waitForTimeout(120)
    }
    const nums = await p.evaluate(() => {
      const t = s => (document.querySelector(s)?.textContent ?? '').trim()
      const rows = [...document.querySelectorAll('.status .row')].map(r => r.textContent.replace(/\s+/g, ' ').trim())
      const big = [...document.querySelectorAll('.tally .big .num')].map(e => +e.textContent.replace(/[^\d]/g, ''))
      return { rows, big, fine: t('.tally .fine'), err: t('.err'), verdict: [...document.querySelectorAll('.verdict b')].map(e => e.textContent) }
    })
    const hid = nums.rows.find(r => r.startsWith('Observations with a hidden location'))
    const m = hid?.match(/location\s*([\d,]+)/)
    const notesRow = nums.rows.find(r => /^\d+ of (?:the newest|them)/.test(r))
    const cells = nums.rows.find(r => r.startsWith('Place names'))?.match(/(\d+)\/(\d+)/)
    Object.assign(res, {
      hidden: m ? +m[1].replace(/,/g, '') : null,
      withNotes: notesRow ? +notesRow.match(/^(\d+)/)[1] : 0,
      notesChecked: nums.big[1] ?? 0,
      namingSpot: nums.big[0] ?? 0,
      squares: cells ? [+cells[1], +cells[2]] : null,
      checkedInS: +(nums.fine.match(/Checked in ([\d.]+) s/)?.[1] ?? NaN),
      lookupIncomplete: /A place lookup failed/.test(nums.fine) || nums.verdict.includes('Not fully checked'),
      error: nums.err || undefined,
      timedOut: !doneAt,
    })
    res.ok = !nums.err && !!doneAt && res.hidden !== null
  } catch (e) { res.ok = false; res.error = String(e.message).slice(0, 200) }
  res.frames = frames.length; res.frameTimesMs = frames; res.unmaskedFrames = bad
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ frames, unmaskedFrames: bad }, null, 0))
  await ctx.close()
  return res
}

function totals() {
  const meta = JSON.parse(readFileSync(join(OUT, 'accounts.json'), 'utf8'))
  const n = meta.n
  const all = readdirSync(join(OUT, 'results')).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(join(OUT, 'results', f), 'utf8'))).sort((a, b) => a.order - b.order)
  // the first n accounts in seeded order whose run finished; a run that failed twice (iNaturalist did not answer) is replaced by the next spare
  const used = all.filter(r => r.ok).slice(0, n)
  const sum = k => used.reduce((s, r) => s + (r[k] ?? 0), 0)
  const secs = used.map(r => r.checkedInS).filter(Number.isFinite)
  const wall = {
    what: 'The real /posted check, stranger view (counts only), run on the live preview for real public iNaturalist accounts picked at random (seeded) from US accounts with hidden-location plant observations that carry notes; newest 40 notes per account. Aggregates only.',
    script: 'scripts/wall-run.mjs',
    seed: meta.seed,
    runDate: used.length ? used[used.length - 1].startedAt.slice(0, 10) : null,
    firstRunAt: used[0]?.startedAt, lastRunAt: used[used.length - 1]?.startedAt,
    accounts: used.length,
    hiddenObservations: sum('hidden'),
    notesChecked: sum('notesChecked'),
    notesNamingTheSpot: sum('namingSpot'),
    namingPct: +(100 * sum('namingSpot') / Math.max(1, sum('notesChecked'))).toFixed(1),
    accountsWithANoteNamingTheSpot: used.filter(r => r.namingSpot > 0).length,
    lookupsIncomplete: used.filter(r => r.lookupIncomplete).length,
    runsReplaced: all.filter(r => !r.ok && r.order < (used[used.length - 1]?.order ?? 0)).length,
    checkSecondsMin: secs.length ? Math.min(...secs) : null,
    checkSecondsMax: secs.length ? Math.max(...secs) : null,
    notesPerAccountMax: 40,
    ...(opt('film-speed') ? { filmSpeed: +opt('film-speed') } : {}),
    unmaskedFrames: used.reduce((s, r) => s + r.unmaskedFrames, 0),
    framesChecked: used.reduce((s, r) => s + r.frames, 0),
  }
  writeFileSync(join(OUT, 'used.json'), JSON.stringify(used.map(r => r.order)))
  for (const f of opts('numbers')) {
    const j = JSON.parse(readFileSync(f, 'utf8')); j.filmWall = { ...(j.filmWall ?? {}), ...wall }
    writeFileSync(f, JSON.stringify(j, null, 1) + '\n')
  }
  console.log(JSON.stringify(wall, null, 1))
}

if (mode === 'pick') await pick()
else if (mode === 'run') await run()
else if (mode === 'totals') totals()
else { console.error('usage: wall-run.mjs pick|run|totals --out DIR'); process.exit(2) }
