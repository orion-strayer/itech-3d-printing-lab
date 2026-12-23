// Build a case graph for one issue with the LLM pipeline, then save it for the prototype page.
// The pipeline itself is app/src/features/diagnosis/pipeline.mjs, shared with the app's
// "Regenerate graph" button; this file only supplies Node's way of calling SAIA, Tavily and the web.
//
//   node build-graph.mjs --issue <issue uuid>      read the issue from the lab's database (public read)
//   node build-graph.mjs --case <file.json>        or from a JSON file: { printer, model, issue, entries, history, fleet }
//   add --dry to print what would be sent, without calling any API.
//
// Steps (each one fixed prompt, one call, JSON out; the code checks every answer):
//   1. Case reader   : the log (and photos, with a vision model) → symptoms by scope, what was tried, search queries
//   2. Web search    : Tavily, if TAVILY_API_KEY is set
//   3. Diagnostician : symptoms + tries + search results → the graph, in words ("common", "usually", "likely")
//   4. Checks        : engine.compile() validates it; one repair call if it fails; links must be from the search and must load
//   5. Sources       : every symptom, cause and step cites sources by id with an exact quote. The code
//                      checks each quote against the log text, the search snippet or the live page, and
//                      moves quotes it can't find to "rejected_cites". Page text is never saved.
//
// Keys go in prototypes/diagnosis-engine/.env (git-ignored), never in the repo:
//   SAIA_API_KEY=...            required
//   SAIA_MODEL=qwen3.5-397b-a17b,mistral-large-4-1t-a52b   optional, tried in order
//   SAIA_VISION_MODEL=...       optional: a SAIA model that accepts images; photos are skipped without it
//   SAIA_BASE_URL=https://chat-ai.academiccloud.de/v1      optional
//   TAVILY_API_KEY=...          optional: no web search without it
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { compile } from './engine.mjs'
import { allCites } from './sources.mjs'
import { pageText } from './check-sources.mjs'
import { buildGraph, checkCites, dropEmptyFacts, loadCase, parseJson, tidyTitle } from '../../app/src/features/diagnosis/pipeline.mjs'

export { symptomTitle, tidyTitle, buildSources, checkCites } from '../../app/src/features/diagnosis/pipeline.mjs'

const here = (p) => new URL(p, import.meta.url)
if (existsSync(here('.env'))) process.loadEnvFile(here('.env'))
if (existsSync(here('../../app/.env.local'))) process.loadEnvFile(here('../../app/.env.local'))

const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? (args[i + 1] ?? true) : null }
const DRY = args.includes('--dry')

async function loadFromDatabase(issueId) {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Need app/.env.local with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY')
  const get = async (path) => {
    const res = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
    return res.json()
  }
  return loadCase(get, issueId, url)
}

// ---- Node's io for the pipeline ------------------------------------------------------------------
const BASE = process.env.SAIA_BASE_URL ?? 'https://chat-ai.academiccloud.de/v1'
const VISION_MODELS = (process.env.SAIA_VISION_MODEL ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const MODELS = (process.env.SAIA_MODEL ?? 'qwen3.5-397b-a17b,mistral-large-4-1t-a52b').split(',').map((s) => s.trim()).filter(Boolean)

async function chat(system, user, { images = [] } = {}) {
  const content = images.length
    ? [{ type: 'text', text: user }, ...images.map((d) => ({ type: 'image_url', image_url: { url: d } }))]
    : user
  const models = images.length && VISION_MODELS.length ? VISION_MODELS : MODELS
  if (DRY) {
    console.log(`\n===== would send to ${models[0]} =====\n--- system ---\n${system}\n--- user ---\n${user}${images.length ? `\n(+${images.length} images)` : ''}`)
    return null
  }
  let last
  // A model that errors, times out or returns something that isn't JSON hands over to the next one.
  for (const model of models) {
    const t0 = Date.now()
    try {
      const res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SAIA_API_KEY}` },
        body: JSON.stringify({ model, temperature: 0.2, messages: [{ role: 'system', content: system }, { role: 'user', content }] }),
        signal: AbortSignal.timeout(300_000),
      })
      // Our key gets x-ratelimit-remaining-requests-day (checked 2026-12-10); the docs show x-ratelimit-remaining-day.
      const left = res.headers.get('x-ratelimit-remaining-requests-day') ?? res.headers.get('x-ratelimit-remaining-day')
      if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`)
      const data = await res.json()
      const json = parseJson(String(data.choices?.[0]?.message?.content ?? ''))
      console.log(`  ${model} answered in ${Math.round((Date.now() - t0) / 1000)} s${left ? ` (SAIA requests left today: ${left})` : ''}`)
      return { json, model }
    } catch (e) {
      last = `${model}: ${e.message} after ${Math.round((Date.now() - t0) / 1000)} s`
      console.log(`  ${last}`)
    }
  }
  throw new Error(`No model answered. Last: ${last}`)
}

async function imageDataUrl(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) return null
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > 4_000_000) return null
  return `data:${res.headers.get('content-type') ?? 'image/jpeg'};base64,${buf.toString('base64')}`
}

async function search(query) {
  const key = process.env.TAVILY_API_KEY
  if (!key || DRY) return []
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, max_results: 5, search_depth: 'basic' }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) return []
  return ((await res.json()).results ?? []).map((r) => ({ title: r.title, url: r.url, content: String(r.content ?? '').slice(0, 700) }))
}

async function linkLoads(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(8_000) })
      await res.body?.cancel()
      if (res.status < 400) return true
      if (method === 'GET' || ![403, 405, 501].includes(res.status)) return false
    } catch { if (method === 'GET') return false }
  }
  return false
}

const io = {
  chat, search, pageText, linkLoads,
  log: (m) => console.log(`  ${m}`),
  step: (n, total, label) => console.log(`${n}/${total} ${label}…`),
}

/** Re-check a saved graph's quotes (after a checker fix) without calling SAIA. Search snippets are
 *  not saved, so web quotes are checked on the live page only. */
async function recheck(file) {
  const spec = JSON.parse(readFileSync(file, 'utf8'))
  dropEmptyFacts(spec, io.log)
  if (spec.case) spec.case.title = tidyTitle(spec.case.title, spec.sources?.find((x) => x.id === 'I0')?.text)
  for (const x of [...(spec.symptoms ?? []), ...(spec.hypotheses ?? []), ...(spec.actions ?? [])]) {
    x.cites = [...(x.cites ?? []), ...(x.rejected_cites ?? []).map(({ reason: _r, check: _c, ...c }) => c)]
    delete x.rejected_cites
  }
  const trusted = new Map(allCites(spec).filter(({ cite }) => cite.check?.via === 'search result').map(({ cite }) => [cite, cite.check]))
  const counts = await checkCites(spec, new Map(), io, trusted)
  const m = compile(spec)
  writeFileSync(file, `${JSON.stringify(spec, null, 2)}\n`)
  const kept = allCites(spec).length
  const thrown = [...spec.symptoms, ...spec.hypotheses, ...spec.actions].reduce((n, x) => n + (x.rejected_cites?.length ?? 0), 0)
  console.log(`Re-checked ${file}: ${kept} quotes kept, ${thrown} thrown away (web: ${counts.found} found, ${counts.not_found} not found, ${counts.unreachable} page did not load); ${m.review.length} item(s) still need a source`)
}

async function main() {
  if (flag('recheck')) return recheck(flag('recheck'))
  const issueId = flag('issue')
  const caseFile = flag('case')
  if (!issueId && !caseFile) throw new Error('Pass --issue <uuid> or --case <file.json>')
  if (!DRY && !process.env.SAIA_API_KEY) throw new Error('Put SAIA_API_KEY in prototypes/diagnosis-engine/.env (or run with --dry)')
  const kase = issueId ? await loadFromDatabase(issueId) : JSON.parse(readFileSync(caseFile, 'utf8'))
  console.log(`Case: ${kase.printer} (${kase.model}): ${kase.title}`)

  const images = []
  if (kase.images?.length && !process.env.SAIA_VISION_MODEL) console.log(`  ${kase.images.length} photo(s) skipped: set SAIA_VISION_MODEL to read them`)
  if (process.env.SAIA_VISION_MODEL && !DRY) {
    for (const im of (kase.images ?? []).slice(0, 4)) {
      const d = await imageDataUrl(im.url)
      if (d) images.push(d)
    }
  }
  const out = await buildGraph(kase, io, { images, tool: 'build-graph.mjs' })
  if (!out) return
  const file = `${kase.id}.llm.json`
  writeFileSync(here(`cases/${file}`), `${JSON.stringify(out, null, 2)}\n`)
  const index = JSON.parse(readFileSync(here('cases/index.json'), 'utf8')).filter((c) => c.file !== file)
  index.push({ file, title: `${kase.printer}: ${out.case.title} (LLM graph)` })
  writeFileSync(here('cases/index.json'), `${JSON.stringify(index, null, 2)}\n`)
  console.log(`Saved cases/${file}. Open the prototype page and pick it from the list.`)
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('build-graph.mjs')) main().catch((e) => { console.error(e.message); process.exit(1) })
