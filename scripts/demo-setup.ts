// Sets up the sample find and the two shared demo accounts on one environment of the app, so the find page can show all
// three audiences without anyone signing up. Re-runnable.
//  - shared-stranger@example.com: signed in, invited nowhere (password public on purpose, in src/demo.ts)
//  - demo-invited-friend@example.com: invited to the sample find only (password public on purpose, in src/demo.ts)
//  - the sample find: the CC0 photo of purple pitcher plants, set at a public botanical garden. It belongs to no account
//    (owner_id 'demo-sample-owner'), so nobody can change or delete it through the API.
// The migrations make both demo accounts read-only (they cannot save finds, accept invites or add names).
// Usage: npx tsx scripts/demo-setup.ts <env>      (needs AWS credentials for the app and Docker for the seed)
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEMO, SAMPLE_FIND_ID, SAMPLE_POINT, SAMPLE_CAPTION, SAMPLE_CREDIT } from '../src/demo'
import { cellOf } from '../src/core/geo'
import { scanCaption, rewrite } from '../src/core/caption'

const envName = process.argv[2] ?? 'preview'
const AWS = process.env.AWS_BIN ?? 'aws'
const aws = (a: string[], input?: string) => execFileSync(AWS, ['amplifygen3', ...a, '--app', 'need-to-know'],
  { encoding: 'utf8', input: input ?? '', stdio: ['pipe', 'pipe', 'pipe'] })

// 1. the two demo accounts, with the passwords in the code (the admin API sets them even if the account already exists)
for (const a of [DEMO.stranger, DEMO.friend]) {
  let exists = true
  try { aws(['backend', 'user', 'get', '--env', envName, '--email', a.email, '--output', 'json']) } catch { exists = false }
  // the password goes in on standard input, as the CLI asks
  if (!exists) aws(['backend', 'user', 'create', '--env', envName, '--email', a.email, '--name', a.name, '--email-verified', '--output', 'json'], a.password + '\n')
  else aws(['backend', 'user', 'edit', '--env', envName, '--email', a.email, '--password', '--email-verified', '--output', 'json'], a.password + '\n')
  console.log('account', a.email, exists ? 'password reset to the public one' : 'created')
}

// 2. the public photo: the sample JPEG with every metadata block cut out (only the image data and its tables stay)
function noMetadata(b: Buffer): Buffer {
  const out: Buffer[] = [b.subarray(0, 2)]
  let i = 2
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('not a marker at ' + i)
    const m = b[i + 1]
    if (m === 0xda) { let end = b.length; while (end > i + 2 && !(b[end - 2] === 0xff && b[end - 1] === 0xd9)) end--; out.push(b.subarray(i, end)); break }
    const len = (b[i + 2] << 8) | b[i + 3]
    const keep = !((m >= 0xe1 && m <= 0xef) || m === 0xfe)   // drop APP1..APP15 and comments; APP0 (JFIF) stays
    if (keep) out.push(b.subarray(i, i + 2 + len))
    i += 2 + len
  }
  return Buffer.concat(out)
}
const jpeg = noMetadata(readFileSync('public/samples/pitcher-gps.jpg'))
const b64 = Buffer.from(jpeg).toString('base64')
if (b64.length > 700000) throw new Error('photo too large: ' + b64.length)

// 3. the public caption is the app's own rewrite of the sample caption, with the stored names of the garden's square
const gaz = JSON.parse(readFileSync('src/samples/garden.gaz.json', 'utf8'))
const [lat, lon] = SAMPLE_POINT
const flags = scanCaption({ text: SAMPLE_CAPTION, lat, lon, places: gaz.places, admin: gaz.admin, species: ['Sarracenia purpurea', 'purple pitcher plant'] })
const clean = rewrite(SAMPLE_CAPTION, flags, gaz.admin, cellOf(lat, lon).id)
const c = cellOf(lat, lon)
const q = (s: string) => "'" + s.replace(/'/g, "''") + "'"
const sql = `
insert into public.finds (id, owner_id, taxon_id, species, common_name, cell_id, cell_south, cell_west, cell_north, cell_east, caption, credit, license,
  image_mime, image_b64, sensitive, sensitivity_basis, demo)
values (${q(SAMPLE_FIND_ID)}, 'demo-sample-owner', 52651, 'Sarracenia purpurea', 'purple pitcher plant', ${q(c.id)}, ${c.south}, ${c.west}, ${c.north}, ${c.east},
  ${q(clean)}, ${q(SAMPLE_CREDIT)}, 'CC0 1.0', 'image/jpeg', ${q(b64)}, true, 'inaturalist', true)
on conflict (id) do update set caption = excluded.caption, credit = excluded.credit, license = excluded.license, image_mime = excluded.image_mime,
  image_b64 = excluded.image_b64, demo = true;
insert into public.find_secrets (find_id, owner_id, lat, lon, original_caption, taken_at)
values (${q(SAMPLE_FIND_ID)}, 'demo-sample-owner', ${lat}, ${lon}, ${q(SAMPLE_CAPTION)}, '2026-06-07T10:00:00Z')
on conflict (find_id) do update set lat = excluded.lat, lon = excluded.lon, original_caption = excluded.original_caption;
-- the invited friend is a viewer of the sample find only
delete from public.find_viewers v using auth."user" u where u.id = v.viewer_id and lower(u.email) = ${q(DEMO.friend.email)} and v.find_id <> ${q(SAMPLE_FIND_ID)};
insert into public.find_viewers (find_id, viewer_id, owner_id)
  select ${q(SAMPLE_FIND_ID)}, u.id, 'demo-sample-owner' from auth."user" u where lower(u.email) = ${q(DEMO.friend.email)}
on conflict do nothing;
`
const dir = mkdtempSync(join(tmpdir(), 'ntk-demo-'))
writeFileSync(join(dir, 'seed.sql'), sql)
console.log(aws(['backend', 'seed', '--env', envName, '--file', join(dir, 'seed.sql')]).trim().split('\n').slice(-3).join('\n'))
console.log(JSON.stringify({ env: envName, sampleFind: SAMPLE_FIND_ID, publicCaption: clean, photoBytes: jpeg.length }))
