// One step of building a troubleshooting graph, for the app's "Regenerate graph" button.
// The pipeline (app/src/features/diagnosis/pipeline.mjs) runs in the manager's browser, which calls
// this function for everything that needs a key or would be blocked by CORS. Each call is short, so
// the whole build fits the free plan's 150-second limit per call.
//
// POST, signed-in managers only:
//   { op: 'chat', issue_id, system, user, from? } → { text, model, next, remaining }
//       one model call; counts against the assistant's limits (SAIA's: 1 a second, 400 an hour, 800 a day). Models are tried in order
//       from index `from`; if time runs out, `next` says where the browser should carry on.
//   { op: 'search', query }  → { hits: [{ title, url, content }] }     (Tavily)
//   { op: 'page', url }      → { ok, status, html }                    (for quote checks)
//   { op: 'loads', url }     → { loads }                               (for help links)
//
// Secrets: the same as the diagnose function (SAIA_API_KEY, SAIA_MODEL, TAVILY_API_KEY, BLABLADOR_*).
// Deployed with --no-verify-jwt: the manager check below runs with the caller's token.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// The free plan stops a call after 150 s; leave room to answer.
const BUDGET_MS = 140_000
const UA = 'Mozilla/5.0 (compatible; itech-3d-printing-lab/1.0)'

type Provider = { name: string; baseUrl: string; key: string; model: string }

/** Same list as the diagnose function: SAIA models in order, then Blablador as a backup. */
function providers(): Provider[] {
  const list: Provider[] = []
  const saia = Deno.env.get('SAIA_API_KEY')
  if (saia) {
    const models = (Deno.env.get('SAIA_MODEL') ?? 'qwen3.5-397b-a17b,mistral-large-4-1t-a52b,meta-llama-3.1-8b-instruct')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)
    for (const model of models) {
      list.push({ name: 'SAIA', baseUrl: Deno.env.get('SAIA_BASE_URL') ?? 'https://chat-ai.academiccloud.de/v1', key: saia, model })
    }
  }
  const blablador = Deno.env.get('BLABLADOR_API_KEY')
  if (blablador) {
    list.push({
      name: 'Blablador',
      baseUrl: Deno.env.get('BLABLADOR_BASE_URL') ?? 'https://api.helmholtz-blablador.fz-juelich.de/v1',
      key: blablador,
      model: Deno.env.get('BLABLADOR_MODEL') ?? 'alias-large',
    })
  }
  return list
}

/** SAIA's daily requests left. Our key gets x-ratelimit-remaining-requests-day (checked 2026-12-10);
 *  the docs show x-ratelimit-remaining-day, so both are read. */
function dailyLeft(headers: Headers): number | null {
  const value = headers.get('x-ratelimit-remaining-requests-day') ?? headers.get('x-ratelimit-remaining-day')
  return value !== null && value.trim() !== '' && !Number.isNaN(Number(value)) ? Number(value) : null
}

/** Only public web pages: no local or private addresses. */
function publicUrl(raw: unknown): URL | null {
  try {
    const url = new URL(String(raw))
    if (!['http:', 'https:'].includes(url.protocol)) return null
    const host = url.hostname.toLowerCase()
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.includes(':')) return null
    if (/^(0|10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168)\./.test(host)) return null
    return url
  } catch {
    return null
  }
}

async function chat(body: Record<string, unknown>, t0: number) {
  const system = String(body.system ?? '')
  const user = String(body.user ?? '')
  if (!system || !user || system.length + user.length > 300_000) return json({ error: 'Send a system and a user prompt (at most 300,000 characters).' }, 400)
  const list = providers()
  if (!list.length) return json({ error: 'No AI provider is set up (SAIA_API_KEY is missing).' }, 500)
  const from = Math.max(0, Math.min(list.length, Number(body.from) || 0))
  const errors: string[] = []
  for (let i = from; i < list.length; i++) {
    const p = list[i]
    const left = BUDGET_MS - (Date.now() - t0)
    if (left < 20_000) return json({ error: 'timeout', next: i, errors }, 504)
    try {
      const res = await fetch(`${p.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.key}` },
        body: JSON.stringify({
          model: p.model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(left - 5_000),
      })
      if (!res.ok) throw new Error(`answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
      const data = await res.json()
      const text = String(data.choices?.[0]?.message?.content ?? '')
      if (!text.trim()) throw new Error('answered with nothing')
      return json({ text, model: `${p.name} ${p.model}`, next: i + 1, providerLeft: dailyLeft(res.headers) })
    } catch (e) {
      errors.push(`${p.name} ${p.model}: ${(e as Error).message}`)
      console.error(errors.at(-1))
    }
  }
  return json({ error: 'No model answered.', errors, next: list.length }, 502)
}

async function search(body: Record<string, unknown>) {
  const key = Deno.env.get('TAVILY_API_KEY')
  const query = String(body.query ?? '').slice(0, 300)
  if (!key || !query) return json({ hits: [] })
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, max_results: 5, search_depth: 'basic' }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!res.ok) return json({ hits: [] })
    const data = await res.json()
    const hits = (data.results ?? []).map((r: Record<string, unknown>) => ({
      title: String(r.title ?? ''),
      url: String(r.url ?? ''),
      content: String(r.content ?? '').slice(0, 700),
    }))
    return json({ hits })
  } catch {
    return json({ hits: [] })
  }
}

async function page(body: Record<string, unknown>) {
  const url = publicUrl(body.url)
  if (!url) return json({ error: 'Only public http(s) pages.' }, 400)
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, signal: AbortSignal.timeout(20_000) })
    if (!res.ok) {
      await res.body?.cancel()
      return json({ ok: false, status: res.status })
    }
    const html = (await res.text()).slice(0, 3_000_000)
    return json({ ok: true, status: res.status, html })
  } catch (e) {
    return json({ ok: false, status: 0, error: (e as Error).message })
  }
}

async function loads(body: Record<string, unknown>) {
  const url = publicUrl(body.url)
  if (!url) return json({ loads: false })
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method, redirect: 'follow', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8_000) })
      await res.body?.cancel()
      if (res.status < 400) return json({ loads: true })
      if (method === 'GET' || ![403, 405, 501].includes(res.status)) return json({ loads: false })
    } catch {
      if (method === 'GET') return json({ loads: false })
    }
  }
  return json({ loads: false })
}

Deno.serve(async (req) => {
  const t0 = Date.now()
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Send JSON.' }, 400)
  }

  if (body.op === 'chat') {
    // Managers only, and the assistant's limits (one request per model call).
    const issueId = String(body.issue_id ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(issueId)) return json({ error: 'Missing or invalid issue_id.' }, 400)
    const quota = await db.rpc('assistant_take_quota', { issue: issueId })
    if (quota.error) {
      if (quota.error.code === 'P0429') return json({ error: 'busy', message: `The assistant has reached its ${/Hourly/.test(quota.error.message) ? 'hourly limit (400 an hour). Try again within the hour' : 'daily limit (800 a day). Try again tomorrow'}.` }, 429)
      return json({ error: 'Only signed-in managers can build graphs.' }, 403)
    }
    const res = await chat(body, t0)
    // Pass the quota along without reading the body twice.
    const data = await res.json()
    return json({ ...data, remaining: quota.data }, res.status)
  }

  const manager = await db.rpc('is_manager')
  if (manager.error || manager.data !== true) return json({ error: 'Only signed-in managers can build graphs.' }, 403)
  if (body.op === 'search') return search(body)
  if (body.op === 'page') return page(body)
  if (body.op === 'loads') return loads(body)
  return json({ error: 'Unknown op: use chat, search, page or loads.' }, 400)
})
