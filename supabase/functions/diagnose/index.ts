// Diagnosis assistant: reads an issue's log, searches the web, asks an OpenAI-compatible model.
// POST { issue_id } with the signed-in manager's token → { result, remaining, provider }.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   SAIA_API_KEY (required), TAVILY_API_KEY (optional: no web search without it),
//   BLABLADOR_API_KEY (optional backup provider).
// Config (optional secrets, defaults below): SAIA_BASE_URL, SAIA_MODEL, BLABLADOR_BASE_URL, BLABLADOR_MODEL.
// SAIA_MODEL may list several models, comma-separated: each is tried in turn until one answers.
//
// Access: the limits RPC (1 a second, 400 an hour, 800 a day) runs with the caller's token, so only managers get past it.
// Deployed with --no-verify-jwt because the RPC itself checks the token.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type Provider = { name: string; baseUrl: string; key: string; model: string }

function providers(): Provider[] {
  const list: Provider[] = []
  const saia = Deno.env.get('SAIA_API_KEY')
  if (saia) {
    // Models this key could use on 2026-12-09 (from SAIA's /models), best first.
    const models = (Deno.env.get('SAIA_MODEL') ?? 'qwen3.5-397b-a17b,mistral-large-4-1t-a52b,meta-llama-3.1-8b-instruct')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)
    for (const model of models) {
      list.push({
        name: 'SAIA',
        baseUrl: Deno.env.get('SAIA_BASE_URL') ?? 'https://chat-ai.academiccloud.de/v1',
        key: saia,
        model,
      })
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

type SearchHit = { title: string; url: string; content: string }

async function webSearch(query: string): Promise<SearchHit[]> {
  const key = Deno.env.get('TAVILY_API_KEY')
  if (!key) return []
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, max_results: 6, search_depth: 'basic' }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) return []
    const data = await res.json()
    return (data.results ?? []).map((r: SearchHit) => ({
      title: String(r.title ?? ''),
      url: String(r.url ?? ''),
      content: String(r.content ?? '').slice(0, 600),
    }))
  } catch {
    return []
  }
}

/** True if the page answers (any status below 400) within a few seconds. */
async function linkLoads(url: string) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(6_000) })
      await res.body?.cancel()
      if (res.status < 400) return true
      if (method === 'GET' || ![403, 405, 501].includes(res.status)) return false
    } catch {
      if (method === 'GET') return false
    }
  }
  return false
}

class ProviderError extends Error {
  constructor(message: string, readonly busy: boolean) {
    super(message)
  }
}

type ProviderLimit = { remaining: number; limit: number | null } | null

/** First of these headers that holds a number. */
function headerNumber(headers: Headers, names: string[]): number | null {
  for (const name of names) {
    const value = headers.get(name)
    if (value !== null && value.trim() !== '' && !Number.isNaN(Number(value))) return Number(value)
  }
  return null
}

/**
 * SAIA's daily request budget from its rate-limit headers. Our key gets
 * x-ratelimit-*-requests-day (checked 2026-12-10); the docs (docs.ai.gwdg.de → API basics) show
 * x-ratelimit-*-day, so both are read.
 */
function dailyLimit(headers: Headers): ProviderLimit {
  const remaining = headerNumber(headers, ['x-ratelimit-remaining-requests-day', 'x-ratelimit-remaining-day'])
  if (remaining === null) return null
  return { remaining, limit: headerNumber(headers, ['x-ratelimit-limit-requests-day', 'x-ratelimit-limit-day']) }
}

async function chat(p: Provider, system: string, user: string): Promise<{ text: string; providerLimit: ProviderLimit }> {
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
    signal: AbortSignal.timeout(90_000),
  })
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300)
    let hint = ''
    if (res.status === 404 || /model/i.test(text)) {
      // Name the models this key can use, so SAIA_MODEL is easy to fix.
      try {
        const models = await fetch(`${p.baseUrl}/models`, { headers: { Authorization: `Bearer ${p.key}` } }).then((r) => r.json())
        hint = ` Available models: ${(models.data ?? []).map((m: { id: string }) => m.id).join(', ')}`
      } catch {
        // no hint
      }
    }
    throw new ProviderError(`${p.name} answered ${res.status}: ${text}${hint}`, res.status === 429 || res.status >= 500)
  }
  const data = await res.json()
  return { text: String(data.choices?.[0]?.message?.content ?? ''), providerLimit: dailyLimit(res.headers) }
}

type Result = {
  summary: string
  causes: { cause: string; evidence: string; likelihood: 'high' | 'medium' | 'low' }[]
  checks: string[]
  fixes: string[]
  links: { title: string; url: string; why: string }[]
}

/** Pulls the JSON object out of the model's answer (models sometimes wrap it in prose or ``` fences). */
function parseResult(answer: string): Result | null {
  // Reasoning models may think aloud first, in <think> tags.
  const text = answer.replace(/<think>[\s\S]*?<\/think>/g, '')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const raw = JSON.parse(text.slice(start, end + 1))
    const strings = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 10) : [])
    return {
      summary: String(raw.summary ?? ''),
      causes: (Array.isArray(raw.causes) ? raw.causes : []).slice(0, 6).map((c: Record<string, unknown>) => ({
        cause: String(c.cause ?? ''),
        evidence: String(c.evidence ?? ''),
        likelihood: ['high', 'medium', 'low'].includes(String(c.likelihood)) ? c.likelihood : 'medium',
      })),
      checks: strings(raw.checks),
      fixes: strings(raw.fixes),
      links: (Array.isArray(raw.links) ? raw.links : []).slice(0, 8).map((l: Record<string, unknown>) => ({
        title: String(l.title ?? ''),
        url: String(l.url ?? ''),
        why: String(l.why ?? ''),
      })),
    }
  } catch {
    return null
  }
}

const SYSTEM = `You help students troubleshoot 3D printers in a university lab.
You get one printer's open issue, its full log (observations, things tried, results, fixes),
past resolved issues, and web search results.
Base every likely cause on evidence from the log; say which entries support or rule it out.
Prefer cheap, safe checks first. Never invent facts about the log. Be concise and concrete.
Only cite links from the "Sources" list you are given; never make up URLs.
Answer with ONLY a JSON object, no other text:
{"summary": "one or two sentences",
 "causes": [{"cause": "...", "evidence": "...", "likelihood": "high|medium|low"}],
 "checks": ["check to do next, in order"],
 "fixes": ["fix to try if a check confirms a cause"],
 "links": [{"title": "...", "url": "...", "why": "what it helps with"}]}`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  const authorization = req.headers.get('Authorization') ?? ''
  const apikey = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const db = createClient(Deno.env.get('SUPABASE_URL')!, apikey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })

  let issueId: string
  try {
    issueId = String((await req.json()).issue_id ?? '')
  } catch {
    return json({ error: 'Send JSON: { "issue_id": "..." }.' }, 400)
  }
  if (!/^[0-9a-f-]{36}$/i.test(issueId)) return json({ error: 'Missing or invalid issue_id.' }, 400)

  // Managers only, and the assistant's limits. Checked before any call to the model.
  const quota = await db.rpc('assistant_take_quota', { issue: issueId })
  if (quota.error) {
    if (quota.error.code === 'P0429') return json({ error: 'busy', message: `The assistant has reached its ${/Hourly/.test(quota.error.message) ? 'hourly limit (400 an hour). Try again within the hour' : 'daily limit (800 a day). Try again tomorrow'}.` }, 429)
    return json({ error: 'Only signed-in managers can ask the assistant.' }, 403)
  }

  const { data: issue, error: issueError } = await db
    .from('issues')
    .select('id, title, description, status, created_at, printer:printers(id, name, model, notes)')
    .eq('id', issueId)
    .maybeSingle()
  if (issueError || !issue) return json({ error: 'Issue not found.' }, 404)
  const printer = issue.printer as unknown as { id: string; name: string; model: string; notes: string }

  const [{ data: entries }, { data: pastSame }, { data: links }] = await Promise.all([
    db.from('entries').select('kind, body, created_at').eq('issue_id', issueId).order('created_at'),
    db
      .from('issues')
      .select('title, resolution, printer:printers!inner(name, model)')
      .eq('status', 'resolved')
      .neq('id', issueId)
      .order('resolved_at', { ascending: false })
      .limit(40),
    db.from('help_links').select('model, tags, url, title, notes'),
  ])

  const model = (printer.model ?? '').toLowerCase()
  type Past = { title: string; resolution: string; printer: { name: string; model: string } }
  const past = ((pastSame ?? []) as unknown as Past[])
    .filter((p) => p.printer.name === printer.name || (model && p.printer.model.toLowerCase() === model))
    .slice(0, 15)
  const helpLinks = (links ?? []).filter((l) => !l.model || (model && model.includes(l.model.toLowerCase())))

  const query = `${printer.model || '3D printer'} ${issue.title} troubleshooting`
  const hits = await webSearch(query)

  const sources = [
    ...helpLinks.map((l) => ({ title: l.title || l.url, url: l.url, content: `${l.notes} [tags: ${l.tags.join(', ')}] (curated by lab managers)` })),
    ...hits,
  ]
  const log = (entries ?? [])
    .map((e) => `- [${e.created_at.slice(0, 16).replace('T', ' ')}] ${e.kind.toUpperCase()}: ${e.body}`)
    .join('\n')

  const prompt = `Printer: ${printer.name} (model: ${printer.model || 'unknown'})
Printer notes: ${printer.notes || '(none)'}

Issue: ${issue.title}
Description: ${issue.description || '(none)'}

Log, oldest first:
${log || '(no entries yet)'}

Resolved issues on this printer or the same model:
${past.map((p) => `- ${p.printer.name}: ${p.title} → fixed by: ${p.resolution}`).join('\n') || '(none)'}

Sources:
${sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.content}`).join('\n\n') || '(no web results)'}`

  let text = ''
  let providerLimit: ProviderLimit = null
  let used = ''
  let lastError = ''
  for (const p of providers()) {
    try {
      ;({ text, providerLimit } = await chat(p, SYSTEM, prompt))
      used = `${p.name} (${p.model})`
      break
    } catch (e) {
      lastError = (e as Error).message
      console.error(lastError)
      // A busy or failing provider falls through to the next one.
    }
  }
  if (!used) {
    if (!providers().length) return json({ error: 'No AI provider is set up (SAIA_API_KEY is missing).' }, 500)
    const busy = /answered (429|5\d\d)/.test(lastError)
    return json(
      busy
        ? { error: 'busy', message: 'The AI service is busy right now. Try again in a few minutes.' }
        : { error: `The AI service failed: ${lastError}` },
      busy ? 503 : 502,
    )
  }

  const result = parseResult(text)
  if (!result) return json({ error: 'The AI answer couldn’t be read. Try again.', raw: text.slice(0, 2000) }, 502)

  // Keep only links we gave it, and only those that load.
  const allowed = new Set(sources.map((s) => s.url))
  const candidates = result.links.filter((l) => allowed.has(l.url))
  const loads = await Promise.all(candidates.map((l) => linkLoads(l.url)))
  result.links = candidates.filter((_, i) => loads[i])

  return json({ result, remaining: quota.data, provider: used, providerLimit, searched: hits.length > 0 })
})
