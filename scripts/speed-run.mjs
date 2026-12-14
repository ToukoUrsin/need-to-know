// Times the /posted account check on a running site, account by account, the way a judge would see it: a fresh browser
// page per account, /posted?u=<login>, until the page says "Checked in N s". Records the seconds (the page's own number and
// the wall clock), squares, failed squares, and the HTTP 429 / 5xx answers the page got, by host (console errors and network
// answers). Account names are private: results go only to the output file you name, never to stdout beyond counts.
// Usage: node scripts/speed-run.mjs <base-url> <logins-file, one per line> <out.json> [label]
// Needs Playwright (PLAYWRIGHT=/path/to/playwright/index.mjs, or the playwright package).
import { readFileSync, writeFileSync, chmodSync } from 'node:fs'

const [base, loginsFile, outFile, label = ''] = process.argv.slice(2)
if (!base || !loginsFile || !outFile) { console.error('usage: node scripts/speed-run.mjs <base-url> <logins-file> <out.json> [label]'); process.exit(2) }
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright')
const logins = readFileSync(loginsFile, 'utf8').split('\n').map(s => s.trim()).filter(Boolean)
const LIMIT = Number(process.env.SPEED_LIMIT_S ?? 240) * 1000

const browser = await chromium.launch()
const results = []
try {
  for (const login of logins) {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    const bad = {}, consoleBad = {}, failed = {}, asked = {}
    const host = u => { try { return new URL(u).host } catch { return '?' } }
    const inc = (m, k) => { m[k] = (m[k] ?? 0) + 1 }
    page.on('response', r => { const s = r.status(); if (s === 429 || s >= 500) inc(bad, host(r.url()) + ' ' + s) })
    page.on('requestfailed', r => inc(failed, host(r.url())))
    page.on('request', r => { const h = host(r.url()); if (/wikipedia|overpass|interpreter|nominatim/.test(h + r.url())) inc(asked, h) })
    page.on('console', m => {
      if (m.type() !== 'error') return
      const s = /status of (\d{3})/.exec(m.text())?.[1]
      if (s && (s === '429' || +s >= 500)) inc(consoleBad, (host(m.location()?.url ?? '') || '?') + ' ' + s)
    })
    const t0 = Date.now()
    let row = { at: new Date().toISOString(), login }
    try {
      await page.goto(base.replace(/\/$/, '') + '/posted?u=' + encodeURIComponent(login), { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => /Checked in [\d.]+ s\./.test(document.body.innerText) || !!document.querySelector('.err'), null, { timeout: LIMIT, polling: 250 })
      const text = await page.evaluate(() => document.body.innerText)
      const sq = /Place names looked up for each public square\s*(\d+)\/(\d+)\s*(?:; a source failed for\s*(\d+))?/.exec(text)
      row = { ...row, ok: /Checked in/.test(text), pageS: Number(/Checked in ([\d.]+) s\./.exec(text)?.[1] ?? NaN), wallS: (Date.now() - t0) / 1000,
        notes: Number(/with notes(?: \(newest 40 checked\))?\s*(\d+)/.exec(text)?.[1] ?? NaN),
        squares: sq ? +sq[2] : 0, failedSquares: sq?.[3] ? +sq[3] : 0, error: /Checked in/.test(text) ? undefined : (await page.locator('.err').first().innerText().catch(() => '')).slice(0, 200) }
    } catch (e) {
      row = { ...row, ok: false, wallS: (Date.now() - t0) / 1000, error: String(e.message).split('\n')[0].slice(0, 200) }
    }
    row.requests = asked; row.http429or5xx = bad; row.console429or5xx = consoleBad; row.requestFailed = failed
    row.wiki429 = Object.entries(bad).filter(([k]) => k.includes('wikipedia.org') && k.endsWith(' 429')).reduce((a, [, n]) => a + n, 0)
    row.console429 = Object.entries(consoleBad).filter(([k]) => k.endsWith(' 429')).reduce((a, [, n]) => a + n, 0)
    results.push(row)
    console.log(`account ${results.length}/${logins.length}: ${row.ok ? row.pageS + ' s' : 'not done'}, squares ${row.squares ?? '?'}, failed ${row.failedSquares ?? '?'}, 429 ${row.wiki429}/${row.console429}`)
    await ctx.close()
  }
} finally { await browser.close() }
const s = results.filter(r => r.ok).map(r => r.pageS).sort((a, b) => a - b)
const out = { label, base, at: new Date().toISOString(), accounts: results.length, done: s.length,
  seconds: s.length ? { min: s[0], median: s[Math.floor(s.length / 2)], max: s[s.length - 1] } : null,
  squares: results.reduce((a, r) => a + (r.squares ?? 0), 0), failedSquares: results.reduce((a, r) => a + (r.failedSquares ?? 0), 0), results }
writeFileSync(outFile, JSON.stringify(out, null, 1)); chmodSync(outFile, 0o600)
console.log(JSON.stringify({ accounts: out.accounts, done: out.done, seconds: out.seconds, squares: out.squares, failedSquares: out.failedSquares }))
