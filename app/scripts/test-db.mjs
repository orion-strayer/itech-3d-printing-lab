// Applies supabase/migrations to an in-memory Postgres (PGlite) with minimal Supabase stubs,
// then checks the row-level security rules as anon, a lab user and a manager.
// Run from app/: npm run test:db
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const migrationsDir = process.argv[2] ?? fileURLToPath(new URL('../../supabase/migrations', import.meta.url))
const db = new PGlite()

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated;
  grant all on storage.objects, storage.buckets to anon, authenticated;
  create publication supabase_realtime;
`)

for (const file of fs.readdirSync(migrationsDir).sort()) {
  await db.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
  console.log('applied', file)
}

const M = '11111111-1111-1111-1111-111111111111'
const U = '22222222-2222-2222-2222-222222222222'
await db.exec(`
  insert into auth.users values ('${M}', 'm@example.com', '{"full_name":"Manager Person"}');
  insert into auth.users values ('${U}', 'u@example.com', '{"name":"Lab User"}');
  update public.profiles set role = 'manager' where id = '${M}';
`)

let failures = 0
async function as(role, uid, sql, expect) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role};`)
  let outcome
  try {
    const r = await db.query(sql)
    outcome = { ok: true, rows: r.rows, affected: r.affectedRows }
  } catch (e) {
    outcome = { ok: false, error: e.message }
  }
  await db.exec('reset role;')
  const pass = expect(outcome)
  if (!pass) failures++
  console.log(pass ? 'PASS' : 'FAIL', `[${role}${uid === M ? ':manager' : uid === U ? ':user' : ''}]`, sql.slice(0, 80), pass ? '' : JSON.stringify(outcome))
  return outcome
}
const ok = (o) => o.ok
const denied = (o) => !o.ok
const rows = (n) => (o) => o.ok && o.rows.length === n

// Profiles created by trigger
const p = await db.query('select name, email, role from public.profiles order by email')
console.log('profiles:', JSON.stringify(p.rows))

// Manager writes
const pr = await as('authenticated', M, `insert into public.printers (name, model) values ('TEST printer', 'Ender 3 V3 SE') returning id`, ok)
const printerId = pr.rows[0].id
const is = await as('authenticated', M, `insert into public.issues (printer_id, title) values ('${printerId}', 'Loud buzzing') returning id, created_by, updated_at`, ok)
const issueId = is.rows[0].id
console.log('issue created_by is manager:', is.rows[0].created_by === M)
await new Promise((r) => setTimeout(r, 20))
await as('authenticated', M, `insert into public.entries (issue_id, kind, body) values ('${issueId}', 'tried', 'Cleaned the hotend fan') returning id`, ok)
const touched = await db.query(`select updated_at > '${is.rows[0].updated_at.toISOString()}'::timestamptz as bumped from public.issues where id = '${issueId}'`)
console.log(touched.rows[0].bumped ? 'PASS' : 'FAIL', 'entry insert bumps issue.updated_at')
if (!touched.rows[0].bumped) failures++
await as('authenticated', M, `select * from public.search_issues('hotend')`, rows(1))
await as('authenticated', M, `select * from public.search_issues('BUZZ')`, rows(1))
await as('authenticated', M, `select * from public.list_users()`, rows(2))
await as('authenticated', M, `update public.printers set status = 'down' where id = '${printerId}' returning id`, rows(1))

// Assistant: help links and the limits (SAIA's: 1 a second, 400 an hour, 800 a day)
await as('authenticated', M, `insert into public.help_links (model, tags, url, title) values ('Ender 3 V3 SE', '{extruder,clicking}', 'https://example.com/fix', 'Extruder clicking') returning id`, ok)
await as('authenticated', M, `insert into public.help_links (url) values ('javascript:alert(1)')`, denied)
await as('authenticated', U, `insert into public.help_links (url) values ('https://example.com')`, denied)
await as('anon', null, `select * from public.help_links`, rows(1))
await as('authenticated', M, `select public.assistant_take_quota('${issueId}') as left`, (o) => o.ok && o.rows[0].left === 799)
await as('authenticated', U, `select public.assistant_take_quota('${issueId}')`, denied)
await as('anon', null, `select public.assistant_take_quota('${issueId}')`, denied)
await as('authenticated', M, `select * from public.assistant_requests`, denied)
await as('authenticated', M, `insert into public.assistant_requests (user_id) values ('${M}')`, denied)
// A second request within the second waits instead of failing.
await as('authenticated', M, `select public.assistant_take_quota('${issueId}') as left`, (o) => o.ok && o.rows[0].left === 798)
await db.exec(`insert into public.assistant_requests (user_id, created_at) select '${M}', now() - interval '10 minutes' from generate_series(1, 398)`)
await as('authenticated', M, `select public.assistant_take_quota('${issueId}')`, (o) => !o.ok && /Hourly assistant limit reached/.test(o.error))
await db.exec(`insert into public.assistant_requests (user_id, created_at) select '${M}', now() - interval '3 hours' from generate_series(1, 400)`)
await as('authenticated', M, `select public.assistant_take_quota('${issueId}')`, (o) => !o.ok && /Daily assistant limit reached/.test(o.error))

// Troubleshooter: case graph and answers per issue
await as('authenticated', M, `insert into public.diagnoses (issue_id, graph) values ('${issueId}', '{"hypotheses":[]}') returning updated_by`, (o) => o.ok && o.rows[0].updated_by === M)
await as('authenticated', M, `insert into public.diagnoses (issue_id, graph) values ('${issueId}', '[]')`, denied)
await as('authenticated', M, `update public.diagnoses set answers = '[{"action":"t","outcome":"x"}]' where issue_id = '${issueId}' returning issue_id`, rows(1))
await as('authenticated', M, `update public.diagnoses set answers = '{}' where issue_id = '${issueId}'`, denied)
await as('authenticated', U, `update public.diagnoses set answers = '[]' returning issue_id`, rows(0))
await as('authenticated', U, `insert into public.diagnoses (issue_id, graph) values ('${issueId}', '{}')`, denied)
await as('authenticated', U, `select * from public.diagnoses`, rows(1))

// Anonymous visitor
await as('anon', null, `select * from public.printers`, rows(1))
await as('anon', null, `select * from public.entries`, rows(1))
await as('anon', null, `select e.id, p.name from public.entries e left join public.profiles p on p.id = e.created_by`, (o) => o.ok && o.rows[0].name === null)
await as('anon', null, `select email from public.profiles`, denied)
await as('anon', null, `insert into public.printers (name) values ('hack')`, denied)
await as('anon', null, `update public.printers set name = 'hack' returning id`, rows(0))
await as('anon', null, `insert into public.reports (printer_id, description, reporter_name) values ('${printerId}', 'Nozzle clicking', 'Sam')`, ok)
await as('anon', null, `insert into public.reports (printer_id, description, status) values ('${printerId}', 'x', 'accepted')`, denied)
await as('anon', null, `insert into public.reports (printer_id, description, created_by) values ('${printerId}', 'x', '${M}')`, denied)
await as('anon', null, `select * from public.reports`, rows(1))
await as('anon', null, `update public.reports set status = 'dismissed' returning id`, rows(0))
await as('anon', null, `delete from public.reports returning id`, rows(0))
await as('anon', null, `insert into public.feedback (message, page_url) values ('Love it', '/printers')`, ok)
await as('anon', null, `select * from public.feedback`, rows(0))
await as('anon', null, `select * from public.search_issues('buzz')`, rows(1))
await as('anon', null, `select public.list_users()`, denied)
await as('anon', null, `select * from public.diagnoses`, rows(1))
await as('anon', null, `delete from public.diagnoses returning issue_id`, rows(0))
await as('anon', null, `insert into storage.objects (bucket_id, name) values ('report-photos', 'r/1.jpg')`, ok)
await as('anon', null, `insert into storage.objects (bucket_id, name) values ('media', 'x.jpg')`, denied)

// Signed-in lab user
await as('authenticated', U, `select name, role from public.profiles`, rows(2))
await as('authenticated', U, `select email from public.profiles`, denied)
await as('authenticated', U, `update public.profiles set name = 'Lab User 2' where id = '${U}' returning id`, rows(1))
await as('authenticated', U, `update public.profiles set name = 'pwned' where id = '${M}' returning id`, rows(0))
await as('authenticated', U, `update public.profiles set role = 'manager' where id = '${U}'`, denied)
await as('authenticated', U, `select public.set_user_role('${U}', 'manager')`, denied)
await as('authenticated', U, `insert into public.issues (printer_id, title) values ('${printerId}', 'x')`, denied)
await as('authenticated', U, `delete from public.entries returning id`, rows(0))
await as('authenticated', U, `select * from public.reports`, rows(1))
await as('authenticated', U, `update public.reports set status = 'dismissed' returning id`, rows(0))
await as('authenticated', U, `insert into storage.objects (bucket_id, name) values ('media', 'x.jpg')`, denied)
await as('anon', null, `select * from storage.objects`, rows(0))
await as('authenticated', U, `select * from storage.objects`, rows(0))
await as('authenticated', U, `delete from storage.objects returning id`, rows(0))

// Manager handles reports, feedback and roles
await as('authenticated', M, `select * from public.reports`, rows(1))
await as('authenticated', M, `update public.reports set status = 'accepted', issue_id = '${issueId}' returning id`, rows(1))
await as('authenticated', M, `select * from public.feedback`, rows(1))
await as('authenticated', M, `select public.set_user_role('${M}', 'user')`, denied)
await as('authenticated', M, `select public.set_user_role('${U}', 'manager')`, ok)
await as('authenticated', M, `insert into storage.objects (bucket_id, name) values ('media', 'x.jpg')`, ok)
await as('authenticated', M, `select * from storage.objects where bucket_id = 'media'`, rows(1))
await as('authenticated', M, `delete from storage.objects where bucket_id = 'media' returning id`, rows(1))
await as('authenticated', M, `delete from storage.objects where bucket_id = 'report-photos' returning id`, rows(1))
await as('authenticated', M, `delete from public.printers where id = '${printerId}'`, denied) // has issues: restrict

// Reports on an open issue (anyone), not on a resolved one or another printer's
const pr2 = await as('authenticated', M, `insert into public.printers (name) values ('Other printer') returning id`, ok)
const otherIssue = await as('authenticated', M, `insert into public.issues (printer_id, title) values ('${pr2.rows[0].id}', 'Other') returning id`, ok)
const doneIssue = await as('authenticated', M, `insert into public.issues (printer_id, title, status) values ('${printerId}', 'Old', 'resolved') returning id`, ok)
await as('anon', null, `insert into public.reports (printer_id, issue_id, description) values ('${printerId}', '${issueId}', 'Saw it too')`, ok)
await as('authenticated', U, `insert into public.reports (printer_id, issue_id, description) values ('${printerId}', '${issueId}', 'Me too')`, ok)
await as('anon', null, `insert into public.reports (printer_id, issue_id, description) values ('${printerId}', '${doneIssue.rows[0].id}', 'x')`, denied)
await as('anon', null, `insert into public.reports (printer_id, issue_id, description) values ('${printerId}', '${otherIssue.rows[0].id}', 'x')`, denied)
await as('anon', null, `insert into public.reports (printer_id, issue_id, description, status) values ('${printerId}', '${issueId}', 'x', 'accepted')`, denied)
const bucket = await db.query(`select allowed_mime_types, file_size_limit from storage.buckets where id = 'report-photos'`)
const videosOk = bucket.rows[0].allowed_mime_types.includes('video/*') && Number(bucket.rows[0].file_size_limit) === 52428800
console.log(videosOk ? 'PASS' : 'FAIL', 'report-photos takes videos up to 50 MB')
if (!videosOk) failures++

console.log(failures === 0 ? '\nALL PASSED' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
