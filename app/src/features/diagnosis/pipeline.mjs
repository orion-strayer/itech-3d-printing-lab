// The graph-building pipeline, shared by the command line (prototypes/diagnosis-engine/build-graph.mjs)
// and the app's "Regenerate graph" button. Plain JS without Node or browser APIs: everything that
// talks to the outside world comes in through `io`:
//
//   io.chat(system, user, { images }) → { json, model } | null   (null: dry run)
//   io.search(query)                  → [{ title, url, content }]
//   io.pageText(url)                  → the page's plain text (throws if it won't load)
//   io.linkLoads(url)                 → true if the page answers
//   io.log(message)                   → progress line
//   io.step(n, total, label)          → a new stage started (optional)
import { CHANCE, FACTOR, PRIOR, RESOLVES, RISK_MINUTES, SCOPES, compile } from './engine.mjs'
import { MAX_QUOTE_WORDS, allCites, quoteIn, wordCount } from './sources.mjs'

// ---- Titles ------------------------------------------------------------------------------------------
/** Older issues got the first 120 characters of the description as their title, often cut
 *  mid-word. Same rule as the app's suggestTitle: first sentence, or whole words with "…". */
const NOT_ERRORS = new Set(['ERR', 'ERROR', 'PLA', 'PETG', 'TPU', 'ABS', 'ASA', 'USB', 'LCD', 'OK'])
/** Same rule as the app's symptomTitle: the quoted error messages, codes first; else a tidy first sentence. */
export function symptomTitle(text = '', max = 80) {
  const quoted = [...text.matchAll(/["“„«]([^"”“»]{3,120})["”“»]/g)].map((m) => m[1].trim().replace(/[.!]+$/, '')).filter((q) => !NOT_ERRORS.has(q.toUpperCase()))
  const codes = [], messages = []
  for (const q of quoted) {
    const code = q.match(/\b[A-Z][A-Z0-9]{2,}(?:[ _-][A-Z0-9]{2,})*\b/g)?.filter((c) => !NOT_ERRORS.has(c)).join(' ')
    if (code) codes.push(code.replace(/^ERR\s+/, ''))
    else messages.push(q.split(/,\s*/).pop() ?? q)
  }
  const parts = [...new Set([...codes, ...messages])].slice(0, 3)
  if (!parts.length) return tidyTitle(text.split(/(?<=[.!?])\s/)[0].replace(/[.]$/, ''), text, max)
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
  return joined.length <= max ? joined : tidyTitle(joined, joined, max)
}

export function tidyTitle(title = '', description = '', max = 80) {
  const cutCopy = title.length >= 100 && description.startsWith(title) && description.length > title.length
  if (!cutCopy && title.length <= max) return title
  const line = (cutCopy ? description : title).trim().split('\n')[0].trim()
  const sentence = line.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? line
  if (sentence.length <= max) return sentence.replace(/[.]$/, '')
  const cut = sentence.slice(0, max)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : max).replace(/[\s,;:.-]+$/, '')}…`
}


// ---- 0. The case, from the database -------------------------------------------------------------
/**
 * Everything the pipeline reads about an issue. `get(path)` answers a PostgREST path (e.g.
 * "issues?id=eq.…") with the parsed JSON, using whatever key or sign-in the caller has.
 */
export async function loadCase(get, issueId, supabaseUrl = '') {
  const [issue] = await get(`issues?id=eq.${issueId}&select=*`)
  if (!issue) throw new Error(`No issue ${issueId}`)
  const [printer] = await get(`printers?id=eq.${issue.printer_id}&select=id,name,model,notes,status`)
  const entries = await get(`entries?issue_id=eq.${issueId}&select=kind,body,created_at,attachments&order=created_at`)
  const otherIssues = await get(`issues?printer_id=eq.${printer.id}&id=neq.${issueId}&select=title,description,status,resolution,created_at&order=created_at.desc&limit=20`)
  const sameModel = await get(`printers?model=eq.${encodeURIComponent(printer.model)}&id=neq.${printer.id}&select=id,name`)
  const fleet = sameModel.length
    ? await get(`issues?printer_id=in.(${sameModel.map((p) => p.id).join(',')})&select=printer_id,title,status,resolution,created_at&order=created_at.desc&limit=30`)
    : []
  const allPrinters = await get('printers?select=name,model,status&archived=eq.false')
  const [first] = await get('issues?select=created_at&order=created_at&limit=1')
  const helpLinks = (await get('help_links?select=title,url,notes,model,tags'))
    .filter((l) => !l.model || l.model.toLowerCase() === String(printer.model).toLowerCase())
  const images = entries.flatMap((e) => (e.attachments ?? []).filter((a) => /^image\//.test(a.type)).map((a) => ({
    url: `${supabaseUrl}/storage/v1/object/public/${a.bucket}/${a.path.split('/').map(encodeURIComponent).join('/')}`,
    when: e.created_at.slice(0, 16).replace('T', ' '),
  })))
  return {
    id: `${printer.name}-${issue.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50),
    issue_id: issue.id,
    printer: printer.name,
    printer_status: printer.status,
    model: printer.model,
    printer_notes: printer.notes,
    title: tidyTitle(issue.title, issue.description),
    description: issue.description,
    entries: entries.map((e) => ({ kind: e.kind, when: e.created_at.slice(0, 16).replace('T', ' '), body: e.body })).filter((e) => e.kind !== 'ai'),
    images,
    history: otherIssues.map((i) => ({ when: i.created_at.slice(0, 10), title: i.title, status: i.status, resolution: i.resolution })),
    fleet: fleet.map((i) => ({ printer: sameModel.find((p) => p.id === i.printer_id)?.name, when: i.created_at.slice(0, 10), title: i.title, status: i.status, resolution: i.resolution })),
    lab: allPrinters,
    help_links: helpLinks,
    log_start: first?.created_at?.slice(0, 10),
  }
}

// ---- Sources: built by code, so ids and texts can be trusted -------------------------------------
// Text sources (log, issues, lab) keep their text: it is the lab's own data. Web sources keep only
// title and url; their search snippet is used for the prompt and the check, then dropped.
export function buildSources(kase, hits) {
  const sources = []
  const snippets = new Map()
  sources.push({ id: 'I0', type: 'log', title: `Issue: ${kase.title}`, text: kase.description?.startsWith(kase.title) ? kase.description : [kase.title, kase.description].filter(Boolean).join('. ') })
  ;(kase.entries ?? []).filter((e) => e.body?.trim()).forEach((e, i) => sources.push({ id: `L${i + 1}`, type: 'log', title: `${e.kind}, ${e.when}`, text: e.body ?? '' }))
  ;(kase.history ?? []).forEach((h, i) => sources.push({ id: `H${i + 1}`, type: 'issue', title: `${kase.printer}: ${h.title} (${h.when}, ${h.status})`, text: [h.title, h.resolution].filter(Boolean).join('. ') }))
  ;(kase.fleet ?? []).forEach((f, i) => sources.push({ id: `F${i + 1}`, type: 'issue', title: `${f.printer}: ${f.title} (${f.when}, ${f.status})`, text: [f.title, f.resolution].filter(Boolean).join('. ') }))
  if (kase.lab?.length) {
    sources.push({ id: 'LAB1', type: 'lab', title: `Lab printers, ${new Date().toISOString().slice(0, 10)} (from the app's database)`,
      text: kase.lab.map((p) => `${p.name}, ${p.model}, ${p.status}.`).join(' ') })
  }
  const seen = new Set()
  ;(kase.help_links ?? []).forEach((l, i) => {
    seen.add(l.url)
    sources.push({ id: `K${i + 1}`, type: 'web', title: l.title || l.url, url: l.url })
    snippets.set(`K${i + 1}`, l.notes ?? '')
  })
  hits.filter((h) => !seen.has(h.url)).forEach((h, i) => {
    sources.push({ id: `W${i + 1}`, type: 'web', title: h.title || h.url, url: h.url })
    snippets.set(`W${i + 1}`, h.content ?? '')
  })
  return { sources, snippets }
}

export function sourcesForPrompt({ sources, snippets }) {
  return sources.map((s) => `[${s.id}] ${s.type}: ${s.title}${s.url ? ` <${s.url}>` : ''}\n${s.text ?? snippets.get(s.id) ?? ''}`).join('\n\n')
}

/**
 * Keep only citations we can stand behind. Unknown ids, long quotes and quotes not in the source go
 * to item.rejected_cites with the reason. Web quotes are checked on the live page, then in the search
 * snippet (the search engine's copy of the page); a page that won't load keeps its quote as unchecked.
 */
/** `trusted`: cites already confirmed by a search snippet (snippets aren't saved, so a re-check can't redo that). */
export async function checkCites(spec, snippets, io, trusted = new Map()) {
  const byId = new Map(spec.sources.map((s) => [s.id, s]))
  const reject = (item, cite, reason) => { (item.rejected_cites ??= []).push({ ...cite, reason }); item.cites = item.cites.filter((c) => c !== cite) }
  // Models sometimes copy the list's brackets ("[L1]") or add spaces: keep the id itself.
  for (const { cite } of allCites(spec)) cite.source = String(cite.source ?? '').replace(/[[\]\s]/g, '')
  for (const { item, cite } of allCites(spec)) {
    const src = byId.get(cite.source)
    if (!src) reject(item, cite, 'unknown source')
    else if (!cite.quote || wordCount(cite.quote) > MAX_QUOTE_WORDS) reject(item, cite, `quote must be 1–${MAX_QUOTE_WORDS} words`)
    else if (src.type !== 'web' && !quoteIn(cite.quote, src.text)) reject(item, cite, 'quote not in the source text')
  }
  const counts = await checkSpec(spec, io)
  const at = new Date().toISOString().slice(0, 10)
  let viaSnippet = 0
  for (const { item, cite } of allCites(spec)) {
    if (trusted.has(cite)) { cite.check = trusted.get(cite); continue }
    if (byId.get(cite.source)?.type !== 'web' || cite.check?.status === 'found') continue
    if (quoteIn(cite.quote, snippets.get(cite.source))) { cite.check = { status: 'found', at, via: 'search result' }; viaSnippet++ }
    else if (cite.check?.status === 'not_found') reject(item, cite, 'quote not found on the page')
  }
  return { ...counts, viaSnippet }
}


/** Checks all web citations of a spec in place (fetches each page once). Returns counts.
 *  Page text is never saved: only "found / not found / page did not load" and the date. */
export async function checkSpec(spec, io, log = () => {}) {
  const sources = new Map((spec.sources ?? []).map((s) => [s.id, s]))
  const texts = new Map()
  const at = new Date().toISOString().slice(0, 10)
  const counts = { found: 0, not_found: 0, unreachable: 0 }
  for (const { where, cite } of allCites(spec)) {
    const src = sources.get(cite.source)
    if (!src || src.type !== 'web') continue
    if (!texts.has(src.url)) {
      try { texts.set(src.url, await io.pageText(src.url)); src.check = { status: 'loads', at } } catch (e) { texts.set(src.url, null); src.check = { status: 'unreachable', at, error: e.message } }
    }
    const text = texts.get(src.url)
    const status = text === null ? 'unreachable' : quoteIn(cite.quote, text) ? 'found' : 'not_found'
    cite.check = { status, at }
    counts[status]++
    if (status !== 'found') log(`  ${status}: ${where} cites ${cite.source} "${cite.quote}"`)
  }
  return counts
}

/** The JSON object in a model's answer (reasoning models think aloud in <think> first; some fence it). */
export function parseJson(text) {
  const clean = String(text).replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1)
  return JSON.parse(body)
}

// ---- Prompts (shared fragment + one per step, like LearnHarness's prompt segments) ---------------------
const SHARED = `You help troubleshoot 3D printers in a university lab. Answer with one JSON object only, no prose.
Kinds of context, kept apart on purpose:
- "case": what was observed or tried in THIS issue. Evidence.
- "printer_history": earlier issues of THIS printer. Changes how likely causes are to begin with.
- "model": what is known about this printer model in general (manuals, forums, known faults).
- "lab": facts about this lab (other printers, shared filament, environment).
Only use facts that are in the material given. Never invent observations.
Absence of evidence is not evidence of absence: the lab's log started recently, so "no earlier issues", "nothing similar logged" or
"other printers have no such problem logged" says nothing. Leave such facts out. A printer's status (down, degraded, ok) only reflects its logged issues: leave it out too.`

const SHORT_RULE = `"short" is the item in 1–3 words for a zoomed-out map, e.g. "PTFE tube", "Idler tension", "Z height", "Cold pulls".`

const CITE_RULES = `Sources: you get a numbered list of sources ([I0] the issue, [L1]… log entries, [H1]… this printer's earlier issues,
[F1]… issues of same-model printers, [LAB1] the lab's printers, [K1]… pages the lab saved, [W1]… web search results).
Every symptom, cause and step needs "cites": [{ "source": "<id>", "quote": "<words copied exactly from that source, at most 20>" }].
Copy quotes character for character; a program checks every quote and throws away any it can't find.
If no source supports an item, give "cites": [] and the lab will review it. Never make up a quote or a source id.`

const READER = `${SHARED}
Step: read the case. Return:
{ "title": "the most problematic symptoms, error messages verbatim and first, in at most 8 words (e.g. "MINTEMP BED and Z-leveling enforced")",
  "presenting": "the main symptom in one line",
  "symptoms": [{ "id": "s_short_name", "scope": "case|printer_history|lab", "text": "one observation", "short": "1–3 words", "cites": [{ "source": "<source id>", "quote": "<exact words>" }] }],
  "tried": [{ "what": "action someone took", "result": "what happened", "cites": [{ "source": "<source id>", "quote": "<exact words>" }] }],
  "photos": ["what each photo shows that matters, if any photos"],
  "search_queries": ["2 or 3 web searches for this symptom on this printer model"] }
Split combined log lines into separate observations. Keep the people's own wording short.
${SHORT_RULE}
${CITE_RULES}`

const vocab = (o) => Object.keys(o).map((k) => `"${k}"`).join(', ')
const DIAGNOSTICIAN = `${SHARED}
Step: build the diagnostic graph. Probabilities are WORDS from fixed lists; code turns them into numbers.
- hypotheses: 5 to 10 possible causes, mutually exclusive, each with "short", "why" (one sentence) and "cites". Always include { "id": "other", "label": "Unknown cause", "prior": "occasional" } (no cites needed).
  prior = how common this cause is for the presenting symptom on this printer model: ${vocab(PRIOR)}.
  factors (optional) = background context that changes that: [{ "symptom": "<id of a printer_history, model or lab symptom>", "effect": ${vocab(FACTOR)}, "why": "..." }].
  Case observations must NOT be factors: they are evidence (below).
  Hypotheses are UNDERLYING causes. If several of them act through the same immediate cause (e.g. a clog, a loose
  connection), list it once in "mechanisms": [{ "id": "m_...", "label", "short", "why", "cites" }] and give each such
  hypothesis "via": "<mechanism id>". A one-off immediate cause (e.g. a clog from debris, with nothing behind it)
  is itself a hypothesis with "via".
- actions: tests (produce evidence) and fixes (solve the problem). 6 to 14 not yet done, plus one for every observation and try in the case.
  Every action: { "id", "kind": "test"|"fix", "label" (imperative, short), "short", "howto" (one or two sentences; the reader is the lab owner, who knows the printers but not this fault), "who": "anyone"|"manager",
    "minutes": number, "parts": [{ "name" (the part to buy, e.g. "Bed thermistor"), "euros", "days" (delivery days, or null if unknown) }] (only parts that must be bought; leave out for steps needing none), "risk": ${vocab(RISK_MINUTES)}, "links": [{ "title", "url" }] (ONLY urls of K or W sources), "cites": [...] }.
  A test also has "outcomes": 2 to 4 [{ "id", "label" }], and "expect": { "default": { "<outcome id>": <chance> }, "<hypothesis id>": { ... } }
    = how often each outcome happens if that hypothesis is the cause. chance: ${vocab(CHANCE)}. Give "default" for causes the test says nothing about.
    Cheap questions ("Does it happen only on the first layer?") are tests too.
  A fix has "resolves": { "<hypothesis id>": ${vocab(RESOLVES)} }: how likely it REMOVES that cause for good.
    If it can also get the printer working while the cause stays (a stopgap, e.g. a cold pull clears a clog that a
    loose PTFE tube will cause again), add "for_now": { "<hypothesis id>": ${vocab(RESOLVES)} }: how likely the printer
    works again for now under that cause. Leave "for_now" out for fixes that only cure.
  A test that still makes sense once a stopgap got the printer working (it inspects a cause directly, e.g. "inspect the
    PTFE tube", not one that watches the symptom) has "after_stopgap": true.
- symptoms: copy the symptoms you were given (ids, scopes, texts, cites). Add "model" symptoms for known faults of this model found in K or W sources.
- evidence: map every case observation and try onto an action and outcome: [{ "action": "<id>", "outcome": "<outcome id, or 'not_fixed' / 'fixed' for fixes>", "symptom": "<case symptom id>", "source": "<L id>" }].
Return { "mechanisms": [...], "hypotheses": [...], "actions": [...], "symptoms": [...], "evidence": [...] }.
${SHORT_RULE}
${CITE_RULES}`

/** Facts that say nothing (see the prompt) are dropped, with any factor that uses them. */
export function dropEmptyFacts(graph, log = () => {}) {
  // Only lab and printer-history facts come from our own young log; model facts come from the web.
  const saysNothing = (s) => s.absence || s.status || (['lab', 'printer_history'].includes(s.scope) &&
    /\b(lists?|listed|status)\b|\b(no|nothing|none)\b[^.]*\b(logged|log|issues?|reports?)\b/i.test(s.text ?? ''))
  const empty = new Set((graph.symptoms ?? []).filter(saysNothing).map((s) => s.id))
  if (empty.size) {
    graph.symptoms = graph.symptoms.filter((s) => !empty.has(s.id))
    for (const h of graph.hypotheses ?? []) if (h.factors) h.factors = h.factors.filter((f) => !empty.has(f.symptom))
    // A "test" whose result is such a fact (e.g. "check the lab status → degraded") goes too.
    const fake = new Set((graph.evidence ?? []).filter((e) => empty.has(e.symptom)).map((e) => e.action))
    graph.evidence = (graph.evidence ?? []).filter((e) => !fake.has(e.action))
    graph.actions = (graph.actions ?? []).filter((a) => !fake.has(a.id))
    log(`Dropped ${empty.size} fact(s) that say nothing (absence of evidence or a printer's status)`)
  }
}


// ---- Pipeline -------------------------------------------------------------------------------------
export const STEPS = 4

/**
 * Builds the graph for a case (from loadCase or a case file). Returns the spec, or null on a dry run.
 * Model calls: 2 (3 if the first graph needs a repair round).
 */
export async function buildGraph(kase, io, { images = [], tool = 'build-graph' } = {}) {
  const log = io.log ?? (() => {})
  const step = io.step ?? (() => {})
  const models = new Set()
  const ask = async (system, user, opts) => {
    const r = await io.chat(system, user, opts)
    if (!r) return null
    models.add(r.model)
    return r.json
  }

  // 1. Case reader
  step(1, STEPS, 'Reading the log')
  const caseSources = buildSources(kase, [])
  const logNote = kase.log_start ? `\nThe lab's log started on ${kase.log_start}.` : ''
  const caseText = `Printer: ${kase.printer} (${kase.model})${kase.printer_notes ? `. Notes: ${kase.printer_notes}` : ''}${logNote}\n\nSOURCES\n${sourcesForPrompt(caseSources)}`
  const read = (await ask(READER, caseText, { images })) ?? { presenting: kase.title, symptoms: [], tried: [], search_queries: [`${kase.model} ${kase.title}`] }

  // 2. Web search
  step(2, STEPS, 'Searching the web')
  const hits = []
  for (const q of (read.search_queries ?? []).slice(0, 3)) for (const h of await io.search(q)) if (!hits.some((x) => x.url === h.url)) hits.push(h)
  log(`${hits.length} search results`)

  // 3. Diagnostician (+ one repair round)
  step(3, STEPS, 'Building the graph')
  const built = buildSources(kase, hits)
  const input = `${JSON.stringify({ printer: kase.printer, model: kase.model, log_started: kase.log_start, presenting: read.presenting, symptoms: read.symptoms, tried: read.tried, photos: read.photos }, null, 1)}\n\nSOURCES\n${sourcesForPrompt(built)}`
  let graph = await ask(DIAGNOSTICIAN, input)
  if (!graph) return null
  graph.sources = built.sources
  step(4, STEPS, 'Checking quotes and links')
  for (let round = 0; ; round++) {
    try { await checkCites(graph, built.snippets, io); compile(graph); break } catch (e) {
      if (round >= 1) throw e
      log(`The graph had problems, asking for a fix: ${e.message}`)
      step(3, STEPS, 'Fixing the graph')
      const { sources: _drop, ...previous } = graph
      graph = await ask(DIAGNOSTICIAN, `${input}\n\nYour previous graph:\n${JSON.stringify(previous)}\n\nFix these problems and return the whole graph again:\n${e.message}`)
      graph.sources = built.sources
      step(4, STEPS, 'Checking quotes and links')
    }
  }

  // 4. Links: only from the search, and only if they load.
  const allowed = new Set(built.sources.filter((s) => s.type === 'web').map((s) => s.url))
  for (const a of graph.actions ?? []) {
    const kept = []
    for (const l of a.links ?? []) if (allowed.has(l.url) && (await io.linkLoads(l.url))) kept.push(l)
    a.links = kept
  }
  for (const s of graph.symptoms ?? []) if (!SCOPES.includes(s.scope)) s.scope = 'case'
  dropEmptyFacts(graph, log)
  for (const h of graph.hypotheses ?? []) if (h.id === 'other') Object.assign(h, { label: 'Unknown cause', short: 'Unknown cause' })

  const out = {
    version: 1,
    author: `Built by ${tool} on ${new Date().toISOString().slice(0, 16)} with ${[...models].join(', ')}.`,
    case: { id: kase.id, printer_status: kase.printer_status, title: read.title?.trim() || symptomTitle(kase.description || kase.title), issue_title: kase.title, printer: kase.printer, model: kase.model, issue_id: kase.issue_id, summary: read.presenting },
    ...graph,
  }
  const m = compile(out)
  const kept = allCites({ symptoms: out.symptoms, hypotheses: out.hypotheses, actions: out.actions }).length
  const thrown = [...(out.symptoms ?? []), ...(out.hypotheses ?? []), ...(out.actions ?? [])].reduce((n, x) => n + (x.rejected_cites?.length ?? 0), 0)
  log(`Sources: ${kept} quotes kept, ${thrown} thrown away; ${m.review.length} item(s) still need a source`)
  return out
}
