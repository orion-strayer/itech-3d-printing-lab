// Decision-theoretic troubleshooting engine (Heckerman, Breese & Rommelse 1995), no dependencies.
//
// The LLM writes a case graph with words ("common", "usually", "likely"); this file turns the words
// into numbers and does all the maths: Bayes updates, expected cost to fix, which step to take next.
//
// Model, in short:
//  - Exactly one cause is behind the problem (single fault). One cause is always "Unknown cause".
//  - Starting probabilities (priors) come from how common each cause is for this symptom on this
//    printer model, adjusted by the printer's history and lab-wide facts. Case observations are
//    evidence, never priors.
//  - A test has 2–4 outcomes and, per cause, how likely each outcome is.
//  - A fix has, per cause, how likely it is to solve the problem. A failed fix is evidence too.
//  - One "final" step always ends the case (ask for outside help: the maker's support or a forum),
//    so the expected cost is finite. The tool is designed for the lab owner for now.
//  - Stopgaps and cures. A fix lists, per cause, how likely it is to remove the cause ("resolves")
//    and how likely it is to get the printer working for now while the cause stays ("for_now").
//    A case has two stages: (1) get it printing, stopgaps welcome; (2) if a stopgap is what worked,
//    the case stays open to find and remove the underlying cause, with only the tests that still
//    make sense once the printer works ("after_stopgap") and the cures. Stage 2 ends when a cure
//    is found, or by choosing to keep printing and watch for the problem coming back.
//  - Causes can name the immediate cause they act through ("via": a mechanism such as a clog),
//    which groups them; the maths stays single-fault over the underlying causes.
//  - Next step = the action with the lowest expected cost to get the printer working, looking a
//    few steps ahead; after the lookahead it assumes the best fixes are tried in order of
//    P(works) / cost, which is optimal when one fault and independent fixes are assumed.
//  - Background facts that only say something is missing from the log ("absence") or repeat a
//    printer's status are dropped: the log is too young for absence to mean anything, so they are
//    neither shown nor counted.
//  - Every symptom, cause and step cites sources (see sources.mjs); compile() works out which
//    citations are checked and lists everything that still lacks a checked source.
import { MAX_QUOTE_WORDS, SOURCE_TYPES, allCites, citeStatus, itemStatus, wordCount } from './sources.mjs'

export const PRIOR = { 'very common': 8, common: 4, occasional: 2, rare: 1, 'very rare': 0.3 }
export const FACTOR = { 'strongly raises': 3, raises: 1.7, lowers: 0.6, 'strongly lowers': 0.3 }
export const CHANCE = { 'almost always': 0.95, usually: 0.75, 'about half': 0.5, sometimes: 0.3, rarely: 0.1, 'almost never': 0.03 }
export const RESOLVES = { 'almost surely': 0.95, likely: 0.7, maybe: 0.4, unlikely: 0.15, no: 0 }
export const RISK_MINUTES = { low: 0, medium: 15, high: 45 }
export const SCOPES = ['case', 'printer_history', 'model', 'lab']

// recurMinutes: time lost if the problem comes back (a failed print, the stopgap again).
// verifyMinutes: your time for the test print (a Benchy) once a fix seems to work, when the printer is Down.
// outsideWaitHours: how long the printer stays down while waiting for outside help. It makes asking
// for help the last resort: only worth it when nothing left is likely to fix it or tell us much.
// One hour of the owner's time = €15, so €1 = 4 min (owner, 2026-12-11).
const DEFAULT_SETTINGS = { euroMinutes: 4, depth: 2, recurMinutes: 180, verifyMinutes: 60, outsideWaitHours: 48 }
/** A part step this likely to fix the printer is worth ordering for now, so it is there when needed. */
export const ORDER_AHEAD = 0.2
const DEFAULT_FINAL = {
  id: 'escalate',
  kind: 'fix',
  final: true,
  label: 'Ask for outside help',
  short: 'Outside help',
  howto: "Mark the printer down, write up what you tried and found, and ask the maker's support (Prusa: live chat in the Prusa Account) or the forum. The printer stays down while you wait for an answer.",
  who: 'manager',
  minutes: 60,
}
/** Stage 2's way out: the printer works, so stopping here costs only the risk of it coming back. */
const DEFAULT_WATCH = {
  id: 'watch',
  kind: 'fix',
  final: true,
  watch: true,
  label: 'Keep printing and watch for it coming back',
  short: 'Watch',
  howto: 'Leave the stopgap in place, keep printing, and note it on the issue. If the problem comes back, reopen the case: that is strong evidence about the cause.',
  who: 'manager',
}
/** If a stopgap worked, this chance (or more) that the underlying cause is still there keeps the case open. */
export const CAUSE_OPEN = 0.15
const OTHER = { id: 'other', label: 'Unknown cause', short: 'Unknown cause', prior: 'occasional', why: 'Not one of the causes listed.' }
// Outcomes a person can always give instead of a real result; they change no probabilities.
export const NO_RESULT = { unsure: 'Unsure', skipped: "Can't do this" }

/** Check a case graph and turn its words into numbers. Throws one Error listing every problem. */
export function compile(spec) {
  const errors = []
  const settings = { ...DEFAULT_SETTINGS, ...(spec.settings ?? {}) }
  // Facts that say nothing (absence of evidence, a printer's status) are dropped with their factors.
  const empty = (s) => s.absence || s.status
  const dropped = new Set((spec.symptoms ?? []).filter(empty).map((s) => s.id))
  const symptoms = new Map((spec.symptoms ?? []).filter((s) => !empty(s)).map((s) => [s.id, s]))
  for (const s of symptoms.values()) if (!SCOPES.includes(s.scope)) errors.push(`symptom ${s.id}: scope "${s.scope}" is not one of ${SCOPES.join(', ')}`)

  // Sources: every citation must point at a listed source and quote at most MAX_QUOTE_WORDS words.
  const sources = new Map((spec.sources ?? []).map((s) => [s.id, s]))
  for (const s of sources.values()) {
    if (!SOURCE_TYPES[s.type]) errors.push(`source ${s.id}: type "${s.type}" is not one of ${Object.keys(SOURCE_TYPES).join(', ')}`)
    else if (s.type === 'web' ? !/^https?:\/\//.test(s.url ?? '') : typeof s.text !== 'string') errors.push(`source ${s.id}: ${s.type === 'web' ? 'needs an http(s) url' : 'needs its text'}`)
  }
  for (const { where, cite } of allCites(spec)) {
    if (!sources.has(cite.source)) errors.push(`${where}: cites unknown source ${cite.source}`)
    if (!cite.quote || wordCount(cite.quote) > MAX_QUOTE_WORDS) errors.push(`${where}: quote from ${cite.source} must be 1–${MAX_QUOTE_WORDS} words`)
  }

  const hyps = [...(spec.hypotheses ?? [])]
  if (!hyps.some((h) => h.id === OTHER.id)) hyps.push(OTHER)
  const hIndex = new Map(hyps.map((h, i) => [h.id, i]))
  if (hIndex.size !== hyps.length) errors.push('two hypotheses share an id')
  // Immediate causes ("mechanisms", e.g. a clog) that underlying causes act through.
  const mechanisms = new Map((spec.mechanisms ?? []).map((m) => [m.id, m]))
  for (const h of hyps) if (h.via && !mechanisms.has(h.via)) errors.push(`hypothesis ${h.id}: via names unknown mechanism ${h.via}`)

  const weights = hyps.map((h) => {
    let w = PRIOR[h.prior]
    if (w === undefined) { errors.push(`hypothesis ${h.id}: prior "${h.prior}" is not one of ${Object.keys(PRIOR).join(', ')}`); w = 1 }
    for (const f of h.factors ?? []) {
      if (dropped.has(f.symptom)) continue
      const m = FACTOR[f.effect]
      if (m === undefined) errors.push(`hypothesis ${h.id}: effect "${f.effect}" is not one of ${Object.keys(FACTOR).join(', ')}`)
      const s = symptoms.get(f.symptom)
      if (!s) errors.push(`hypothesis ${h.id}: factor names unknown symptom ${f.symptom}`)
      else if (s.scope === 'case') errors.push(`hypothesis ${h.id}: case symptom ${f.symptom} can't change a prior; make it evidence from a test`)
      w *= m ?? 1
    }
    return w
  })
  const prior = normalize(weights)

  // Serious problems (printer Down) count as fixed only when a test print works. A fix is first
  // judged directly (is the problem gone?); only then comes one Benchy. If it fails, the fix didn't
  // work after all. The Benchy is the same for every path, so it adds to the total time only.
  const verify = spec.case?.printer_status === 'down' || spec.verify ? { label: spec.verify?.label ?? 'Print a Benchy', minutes: settings.verifyMinutes } : null
  const specActions = [...(spec.actions ?? [])]
  if (!specActions.some((a) => a.final)) specActions.push(DEFAULT_FINAL)
  const actions = specActions.map((spec) => {
    const where = `action ${spec.id}`
    // Parts to order: [{ name, euros, days (delivery; 0 = in stock, null = unknown) }]. A bare
    // "euros" counts as one unnamed part. Delivery time is not in the cost: order ahead instead.
    // A part on hand ("in_stock", later from the lab inventory) costs nothing and needs no delivery.
    const parts = (spec.parts ?? (spec.euros ? [{ name: 'Parts', euros: spec.euros, days: null }] : [])).map((p) => {
      const inStock = !!p.in_stock || p.days === 0
      return { name: String(p.name ?? 'Part'), euros: Number(p.euros) || 0, days: inStock ? 0 : Number.isFinite(p.days) ? p.days : null, inStock }
    })
    for (const p of spec.parts ?? []) if (!p.name) errors.push(`${where}: every part needs a name`)
    const a = { ...spec, parts, euros: spec.parts ? parts.reduce((s, p) => s + (p.inStock ? 0 : p.euros), 0) : spec.euros ?? 0 }
    const wait = a.final && !a.watch ? settings.outsideWaitHours * 60 : 0
    const cost = (a.minutes ?? 0) + wait + (a.euros ?? 0) * settings.euroMinutes + (RISK_MINUTES[a.risk ?? 'low'] ?? 0)
    if (!(cost > 0)) errors.push(`${where}: needs minutes > 0`)
    for (const h of Object.keys({ ...(a.expect ?? {}), ...(a.resolves ?? {}), ...(a.for_now ?? {}) })) {
      if (h !== 'default' && !hIndex.has(h)) errors.push(`${where}: unknown hypothesis ${h}`)
    }
    if (a.kind === 'test') {
      const outcomes = a.outcomes ?? []
      if (outcomes.length < 2) errors.push(`${where}: a test needs at least 2 outcomes`)
      const like = hyps.map((h) => {
        // "Unknown cause" has no definite shape, so it predicts nothing: every outcome equally likely.
        // It then gains whenever the listed causes explain the observations badly.
        if (h.id === OTHER.id && !a.expect?.[h.id]) return outcomes.map(() => 1 / outcomes.length)
        const row = a.expect?.[h.id] ?? a.expect?.default
        if (!row) { errors.push(`${where}: no expectation for ${h.id} and no default`); return outcomes.map(() => 1 / outcomes.length) }
        return normalize(outcomes.map((o) => {
          const p = CHANCE[row[o.id]]
          if (p === undefined) errors.push(`${where}: outcome ${o.id} for ${h.id} is "${row[o.id]}", not one of ${Object.keys(CHANCE).join(', ')}`)
          return p ?? 0.5
        }))
      })
      return { ...a, cost, outcomes, like }
    }
    if (a.kind === 'fix') {
      const word = (map, key, h) => {
        const label = map?.[h.id] ?? map?.default ?? 'no'
        const p = RESOLVES[label]
        if (p === undefined) errors.push(`${where}: ${key} ${h.id} "${label}" is not one of ${Object.keys(RESOLVES).join(', ')}`)
        return p ?? 0
      }
      // cure: removes the cause; r: the printer works (cure, or a stopgap for now).
      const cure = hyps.map((h) => (a.final ? 1 : word(a.resolves, 'resolves', h)))
      const r = hyps.map((h, i) => (a.final ? 1 : Math.max(cure[i], word(a.for_now, 'for_now', h))))
      const stopgap = !a.final && r.some((x, i) => x > cure[i] + 1e-9)
      const outcomes = [{ id: 'fixed', label: verify ? 'Problem gone' : 'Fixed it' }, { id: 'not_fixed', label: 'Still there' }]
      return { ...a, cost, wait, outcomes, r, cure, stopgap }
    }
    errors.push(`${where}: kind must be "test" or "fix"`)
    return { ...a, cost, outcomes: [] }
  })
  const aIndex = new Map(actions.map((a, i) => [a.id, i]))
  if (aIndex.size !== actions.length) errors.push('two actions share an id')

  // Stage 2 (after a stopgap): tests that still make sense once the printer works, fixes judged by
  // whether they remove the cause, and "keep printing and watch" instead of outside help.
  const watch = { ...DEFAULT_WATCH, ...(spec.watch ?? {}) }
  const stage2Actions = [
    ...actions.filter((a) => a.kind === 'test' && a.after_stopgap),
    ...actions.filter((a) => a.kind === 'fix' && !a.final && a.cure.some((c) => c > 0))
      .map((a) => ({ ...a, r: a.cure, stopgap: false, outcomes: [{ id: 'fixed', label: 'Found and fixed the cause' }, { id: 'not_fixed', label: 'Wasn’t it' }] })),
    { ...watch, parts: [], cost: settings.recurMinutes, r: hyps.map(() => 1), cure: hyps.map(() => 1), stopgap: false, outcomes: [{ id: 'fixed', label: 'Watching' }, { id: 'not_fixed', label: 'Not now' }] },
  ]
  const stage2 = { actions: stage2Actions, aIndex: new Map(stage2Actions.map((a, i) => [a.id, i])) }

  // Each step happens once in a case: a second result for the same step would count it twice.
  const once = new Set()
  for (const e of spec.evidence ?? []) {
    if (once.has(e.action)) errors.push(`evidence: ${e.action} is listed more than once (one result per step; merge the observations)`)
    once.add(e.action)
  }
  for (const e of spec.evidence ?? []) {
    const a = actions[aIndex.get(e.action)]
    if (!a) errors.push(`evidence: unknown action ${e.action}`)
    else if (!a.outcomes.some((o) => o.id === e.outcome) && !(e.outcome in NO_RESULT)) errors.push(`evidence for ${e.action}: unknown outcome ${e.outcome}`)
    if (e.symptom && !symptoms.has(e.symptom)) errors.push(`evidence for ${e.action}: unknown symptom ${e.symptom}`)
  }

  if (errors.length) throw new Error(`Case graph has ${errors.length} problem(s):\n- ${errors.join('\n- ')}`)

  // What backs each symptom, cause and step. "Unknown cause" and the hand-over need no source.
  const support = new Map()
  const review = []
  const note = (kind, item, exempt) => {
    const cites = (item.cites ?? []).map((c) => ({ ...c, src: sources.get(c.source), status: citeStatus(c, sources.get(c.source)) }))
    const status = exempt ? 'exempt' : itemStatus(item.cites, sources)
    support.set(`${kind}:${item.id}`, { status, cites, rejected: item.rejected_cites ?? [] })
    if (!exempt && status !== 'checked') review.push({ kind, item, status })
  }
  for (const s of symptoms.values()) note('symptom', s, false)
  for (const h of hyps) note('cause', h, h.id === OTHER.id)
  for (const a of actions) note('step', a, !!a.final)
  for (const m of mechanisms.values()) note('cause', m, false)
  // The test print, asked for only after a fix seems to have worked (see replay).
  const verifyAction = verify && {
    id: VERIFY_ID, kind: 'test', verify: true, label: verify.label, short: 'Test print', who: 'anyone',
    howto: 'The fix seems to have worked. Print a Benchy: if it prints fine, the printer is fixed; if it fails, the fix didn’t solve it after all.',
    minutes: verify.minutes, cost: verify.minutes, parts: [], euros: 0, cites: [],
    outcomes: [{ id: 'fine', label: 'Benchy printed fine' }, { id: 'failed', label: 'Benchy failed' }],
    like: hyps.map(() => [CHANCE.usually, 1 - CHANCE.usually]),
  }
  return { spec, settings, verify, verifyAction, symptoms, hyps, hIndex, mechanisms, prior, actions, aIndex, stage2, sources, support, review }
}

export const VERIFY_ID = 'test_print'

/** The steps that make sense in the case's current stage. */
export const stageActions = (model, state) => (state.stage === 2 ? model.stage2.actions.map(watchCost(model, state)) : model.actions)
// Watching costs the time lost if it comes back, times the chance the cause is still there.
const watchCost = (model, state) => (a) => (a.watch ? { ...a, cost: Math.max(1, model.settings.recurMinutes * (state.pOpen ?? 1)) } : a)
/** One step as it works in the case's current stage (in stage 2 a fix is judged by removing the cause). */
export const stageAction = (model, state, id) => {
  if (id === VERIFY_ID && model.verifyAction) return model.verifyAction
  const set = state.stage === 2 ? model.stage2 : model
  const a = set.actions[set.aIndex.get(id)] ?? model.actions[model.aIndex.get(id)]
  return a && state.stage === 2 ? watchCost(model, state)(a) : a
}

/** Part steps likely enough to fix the printer that their parts should be ordered now (not yet
 *  tried, parts not in stock), most likely first. */
export function orderAhead(model, state) {
  return stageActions(model, state)
    .filter((a) => a.kind === 'fix' && !a.final && !state.used.has(a.id) && a.parts.some((p) => p.days !== 0))
    .map((a) => ({ action: a, p: pWorks(state.belief, a) }))
    .filter((x) => x.p >= ORDER_AHEAD)
    .sort((x, y) => y.p - x.p)
}

/** "Heatbed thermistor (€15, ~3 days)" */
export const partsText = (a) => a.parts.map((p) => (p.inStock ? `${p.name} (on hand)` : `${p.name} (€${p.euros}${p.days ? `, ~${p.days} days` : ''})`)).join(', ')

/** Effort of an action, split into its parts, for showing how the number came about. */
export function effortParts(model, a, state) {
  if (a.watch) return [`${model.settings.recurMinutes} min lost if it comes back`, `× ${Math.round((state?.pOpen ?? 1) * 100)}% chance the cause is still there`]
  const parts = [`${a.minutes ?? 0} min of work`]
  if (a.wait) parts.push(`${Math.round(a.wait / 60)} h with the printer down, waiting for an answer`)
  if (a.euros) parts.push(`€${a.euros} of parts × ${model.settings.euroMinutes} min`)
  if (RISK_MINUTES[a.risk ?? 'low']) parts.push(`${RISK_MINUTES[a.risk]} min for ${a.risk} risk`)
  return parts
}

/**
 * Plain-language reasons for one ranked step, made from the numbers (no LLM): what it targets,
 * what each result would mean, how its effort is made up, and how it compares with the others.
 */
export function explain(model, state, ranked, i) {
  const r = ranked[i]
  const a = r.action
  const pc = (p) => `${Math.round(p * 100)}%`
  const out = []
  const goal = state.stage === 2 ? 'removes the underlying cause' : 'fixes the printer'
  if (a.final) out.push(state.stage === 2 ? 'Stops looking: the printer works, and if the problem comes back you will know more.' : 'Ends the case here: outside help takes over (support, a forum, or a new part).')
  else if (a.kind === 'fix') {
    const targets = model.hyps.map((h, k) => ({ h, r: a.r[k], p: state.belief[k] })).filter((t) => t.r >= 0.4 && t.p >= 0.005).sort((x, y) => y.p - x.p)
    out.push(targets.length
      ? `${state.stage === 2 ? 'Removes' : 'Solves'} ${targets.map((t) => `“${t.h.label}” (${pc(t.p)} likely now)`).join(' and ')}, so the chance it ${goal} is ${pc(r.pWorks)}.`
      : `Doesn’t clearly solve any listed cause; chance it ${goal}: ${pc(r.pWorks)}.`)
    if (a.stopgap) {
      const only = model.hyps.filter((h, k) => a.r[k] - a.cure[k] >= 0.25 && state.belief[k] >= 0.01).map((h) => `“${h.label}”`)
      out.push(`Stopgap${only.length ? ` for ${only.join(' and ')}` : ''}: it can get the printer going while the cause stays. If that's what happens, the case stays open to find the underlying cause.`)
    }
    if (a.parts.length) out.push(`Needs parts: ${partsText(a)}. Delivery isn’t in the expected time, so order ahead${r.pWorks >= ORDER_AHEAD ? ' (worth doing now)' : ' if it becomes likely'}.`)
  } else {
    // For each result: the causes it would move most, before → after. (Naming only the leading
    // cause after each result can read as if both results meant the same thing.)
    for (const o of r.outcomes.filter((x) => x.p >= 0.01)) {
      const moves = model.hyps
        .map((h, k) => ({ h, before: state.belief[k], after: o.belief[k] }))
        .filter((m) => Math.abs(m.after - m.before) >= 0.03)
        .sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before))
        .slice(0, 3)
        .map((m) => `${m.h.short ?? m.h.label} ${m.after > m.before ? 'up' : 'down'} ${pc(m.before)} → ${pc(m.after)}`)
      out.push(`If “${o.label}” (${pc(o.p)} likely): ${moves.length ? moves.join(', ') : 'the odds hardly change'}.`)
    }
  }
  const parts = effortParts(model, a, state)
  if (a.watch) out.push(`Expected cost ${Math.round(a.cost)} min: ${parts.join(' ')}.`)
  else out.push(parts.length > 1 ? `Effort ${Math.round(a.cost)} min: ${parts.join(' + ')}.` : `Effort ${Math.round(a.cost)} min of work, no parts or risk.`)
  if (ranked.length > 1) {
    const exp = (x) => `${Math.round(x)} min`
    const end = state.stage === 2 ? 'the cause is dealt with' : 'the printer works'
    if (i === 0) {
      const next = ranked[1]
      if (next.expectedCost - r.expectedCost < 2) {
        const tiebreak = a.cost < next.action.cost ? ' This one is quicker to do, so it goes first.' : ' Either order is fine.'
        out.push(`About as good as “${next.action.label}”: both get there (${end}) in about ${exp(r.expectedCost)} on average.${tiebreak}`)
      } else {
        out.push(`Lowest expected time until ${end} of all ${ranked.length} steps left: ${exp(r.expectedCost)}, against ${exp(next.expectedCost)} for the next best (“${next.action.label}”).`)
      }
    } else if (r.expectedCost - ranked[0].expectedCost < 2) {
      out.push(`About as good as the suggested step (“${ranked[0].action.label}”): both about ${exp(r.expectedCost)} until ${end}.`)
    } else {
      out.push(`Expected ${exp(r.expectedCost)} until ${end}: ${exp(r.expectedCost - ranked[0].expectedCost)} more than the suggested step (“${ranked[0].action.label}”).`)
    }
  }
  return out
}

function normalize(xs) {
  const s = xs.reduce((a, b) => a + b, 0)
  return s > 0 ? xs.map((x) => x / s) : xs.map(() => 1 / xs.length)
}

/** Likelihood of one outcome of an action under each cause. */
function likelihood(action, outcomeId) {
  if (action.kind === 'fix') return action.r.map((r) => (outcomeId === 'fixed' ? r : 1 - r))
  const k = action.outcomes.findIndex((o) => o.id === outcomeId)
  return action.like.map((row) => row[k])
}

/** Only a fix that worked ends the case; a test result never does, whatever its id. */
export const closes = (action, outcomeId) => action.kind === 'fix' && outcomeId === 'fixed'

/** Bayes' rule. Returns the new beliefs and how likely that outcome was beforehand. */
export function update(belief, action, outcomeId) {
  if (outcomeId in NO_RESULT) return { belief, p: 1 }
  const L = likelihood(action, outcomeId)
  const joint = belief.map((b, i) => b * L[i])
  const p = joint.reduce((a, b) => a + b, 0)
  return { belief: p > 0 ? joint.map((x) => x / p) : belief, p }
}

/** Replay evidence (from the log and from this session) on top of the priors. */
export function replay(model, evidence) {
  let belief = model.prior
  const used = new Set()
  const trace = []
  let solved = null
  let stage = 1
  let stopgap = null // the fix that got the printer working while the cause may remain
  let pOpen = 0 // chance the underlying cause was still there when stage 2 began
  // A fix that seemed to work while the printer is Down waits for the test print: what to apply if
  // the Benchy prints fine (commit), and the odds as if the fix had failed (failBelief).
  let verifying = null
  for (const e of evidence) {
    if (solved) break
    if (verifying) {
      if (e.action !== VERIFY_ID) continue
      const before = belief
      const accepted = e.outcome !== 'failed' && e.outcome !== 'unsure'
      if (e.outcome === 'failed') belief = verifying.failBelief
      else if (accepted) {
        // Printed fine, or "can't do this": accept the fix.
        ;({ belief } = verifying.commit)
        if (verifying.commit.stage === 2) ({ stage, stopgap, pOpen } = verifying.commit)
        else solved = verifying.fix
      }
      trace.push({ evidence: e, action: model.verifyAction, before, after: belief, verified: verifying.fix, stage: accepted && verifying.commit.stage === 2 ? 'stopgap' : undefined })
      if (e.outcome !== 'unsure') verifying = null
      continue
    }
    const action = stageAction(model, { stage, pOpen }, e.action)
    if (!action || action.id === VERIFY_ID) continue
    const before = belief
    // Stage 1 fixes that seem to work are checked with a test print first (printer Down only).
    const needsPrint = model.verify && stage === 1 && !action.final && closes(action, e.outcome)
    const pending = (commit) => {
      verifying = { fix: action.id, failBelief: update(before, action, 'not_fixed').belief, commit }
      belief = commit.belief
    }
    if (stage === 1 && closes(action, e.outcome) && action.stopgap) {
      // Worked, but maybe only for now: P(cause still there | it works) ∝ belief × (works − cures).
      const works = belief.map((b, i) => b * action.r[i])
      const open = belief.map((b, i) => b * Math.max(0, action.r[i] - action.cure[i]))
      const total = works.reduce((x, y) => x + y, 0)
      const p = total > 0 ? open.reduce((x, y) => x + y, 0) / total : 0
      used.add(action.id)
      const commit = p >= CAUSE_OPEN ? { belief: normalize(open), stage: 2, stopgap: action.id, pOpen: p } : { belief: normalize(works) }
      if (needsPrint) pending(commit)
      else {
        belief = commit.belief
        if (commit.stage === 2) ({ stage, stopgap, pOpen } = commit)
        else solved = action.id
      }
      trace.push({ evidence: e, action, before, after: belief, stage: !needsPrint && commit.stage === 2 ? 'stopgap' : undefined, pending: needsPrint || undefined })
      continue
    }
    const after = update(belief, action, e.outcome).belief
    if (e.outcome !== 'unsure') used.add(action.id)
    if (needsPrint) pending({ belief: after })
    else {
      belief = after
      if (closes(action, e.outcome)) solved = action.id
      if (action.final && e.outcome !== 'skipped') solved = action.id
    }
    trace.push({ evidence: e, action, before, after: belief, pending: needsPrint || undefined })
  }
  return { belief, used, solved, stage, stopgap, pOpen, trace, verifying: verifying?.fix ?? null }
}

export const pWorks = (belief, fix) => belief.reduce((s, b, i) => s + b * fix.r[i], 0)

export function entropy(belief) {
  return -belief.reduce((s, b) => (b > 0 ? s + b * Math.log2(b) : s), 0)
}

/**
 * Expected cost of trying the remaining fixes greedily by P(works)/cost, updating beliefs after each
 * failure (fixes can overlap: one fix may solve several causes). Ends at the final fix.
 */
export function fixPlanCost(belief, fixes) {
  let reach = 1
  let cost = 0
  let b = belief
  const left = [...fixes]
  while (left.length && reach > 1e-6) {
    let best = 0
    let bestScore = -1
    for (let i = 0; i < left.length; i++) {
      const p = left[i].final ? 1 : pWorks(b, left[i])
      const score = p / left[i].cost
      if (score > bestScore) { bestScore = score; best = i }
    }
    const f = left.splice(best, 1)[0]
    cost += reach * f.cost
    if (f.final) return cost
    const pFix = pWorks(b, f)
    reach *= 1 - pFix
    b = update(b, f, 'not_fixed').belief
  }
  return cost
}

/** The same greedy fix plan as fixPlanCost, step by step, for showing it. */
export function fixPlanSteps(belief, fixes) {
  const steps = []
  let reach = 1
  let cost = 0
  let b = belief
  const left = [...fixes]
  while (left.length && reach > 1e-6) {
    let best = 0
    let bestScore = -1
    for (let i = 0; i < left.length; i++) {
      const score = (left[i].final ? 1 : pWorks(b, left[i])) / left[i].cost
      if (score > bestScore) { bestScore = score; best = i }
    }
    const f = left.splice(best, 1)[0]
    cost += reach * f.cost
    const p = f.final ? 1 : pWorks(b, f)
    steps.push({ action: f, reach, pWorks: p })
    if (f.final) break
    reach *= 1 - p
    b = update(b, f, 'not_fixed').belief
  }
  return { steps, cost }
}

/**
 * The plan the planner found, as a tree: the best step now; for each result of it, the best next
 * step; and so on for `depth` steps. After that come the fixes in P(works)/cost order.
 * Each step node also lists the runner-up steps it was compared with.
 */
export function planTree(model, belief, available, depth, reach = 1) {
  const top = (b) => { const i = b.indexOf(Math.max(...b)); return { hyp: model.hyps[i], p: b[i] } }
  if (depth <= 0) return { type: 'fixes', ...fixPlanSteps(belief, available.filter((a) => a.kind === 'fix')), reach, leading: top(belief) }
  const scored = available
    .map((a) => ({ action: a, expectedCost: actionCost(belief, a, available, depth - 1) }))
    .sort((x, y) => x.expectedCost - y.expectedCost)
  const { action, expectedCost } = scored[0]
  const rest = available.filter((a) => a !== action)
  const branches = action.final ? [] : action.outcomes.flatMap((o) => {
    const { belief: next, p } = update(belief, action, o.id)
    if (p < 1e-9) return []
    const node = closes(action, o.id) ? { type: 'done', reach: reach * p } : planTree(model, next, rest, depth - 1, reach * p)
    return [{ outcome: o, p, leading: top(next), node }]
  })
  return { type: 'step', action, expectedCost, alternatives: scored.slice(1, 4), reach, leading: top(belief), branches }
}

/** Expected cost to resolution when `action` is done next, then the best plan with `depth` more choices. */
export function actionCost(belief, action, available, depth) {
  const rest = available.filter((a) => a !== action)
  if (action.final) return action.cost
  let total = action.cost
  for (const o of action.outcomes) {
    const { belief: next, p } = update(belief, action, o.id)
    if (p < 1e-9 || closes(action, o.id)) continue
    total += p * planCost(next, rest, depth)
  }
  return total
}

/** Lowest expected cost to resolution from these beliefs. depth = how many more steps may be any action. */
export function planCost(belief, available, depth) {
  let best = fixPlanCost(belief, available.filter((a) => a.kind === 'fix'))
  if (depth > 0) for (const a of available) best = Math.min(best, actionCost(belief, a, available, depth - 1))
  return best
}

/** Rank every action still available. The first one is the suggested next step. */
export function rank(model, state, depth = model.settings.depth) {
  // Waiting for the test print: that is the only step.
  const available = state.verifying && model.verifyAction ? [model.verifyAction] : stageActions(model, state).filter((a) => !state.used.has(a.id))
  // The Benchy at the end is the same on every path: it adds to the total, never to the comparison.
  const finalPrint = model.verify && state.stage === 1 && !state.verifying ? model.verify.minutes : 0
  const h0 = entropy(state.belief)
  const ranked = available.map((a) => {
    const outcomes = a.outcomes.map((o) => {
      const { belief, p } = update(state.belief, a, o.id)
      const top = belief.indexOf(Math.max(...belief))
      return { ...o, p, belief, top: model.hyps[top], topP: belief[top] }
    })
    const infoBits = h0 - outcomes.reduce((s, o) => s + o.p * entropy(o.belief), 0)
    return {
      action: a,
      expectedCost: state.verifying ? a.cost : actionCost(state.belief, a, available, depth - 1) + finalPrint,
      pWorks: a.kind === 'fix' ? (a.final ? 1 : pWorks(state.belief, a)) : null,
      infoBits: a.kind === 'test' ? infoBits : null,
      outcomes,
    }
  })
  ranked.sort((x, y) => x.expectedCost - y.expectedCost)
  return ranked
}

/** What a past answer did to the odds: every cause that moved by at least half a point, biggest first.
 *  A fix waiting for its test print gets null (the test print decides); the test print shows the net
 *  effect of the fix and the print together. */
export function oddsMoves(model, t, trace = []) {
  if (!t) return []
  if (t.pending) return null
  const from = t.verified ? trace.slice(0, trace.indexOf(t)).reverse().find((x) => x.pending && x.action.id === t.verified) ?? t : t
  return model.hyps.map((h, i) => ({ h, before: from.before[i], after: t.after[i] }))
    .filter((m) => Math.abs(m.after - m.before) >= 0.005)
    .sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before))
}

/** How much one observation moved each cause: likelihood ratio against the average of the others. */
export function evidenceEffect(model, action, outcomeId) {
  const L = likelihood(action, outcomeId)
  return model.hyps.map((h, i) => {
    const others = L.filter((_, j) => j !== i)
    const mean = others.reduce((a, b) => a + b, 0) / others.length
    return { hyp: h, ratio: mean > 0 ? L[i] / mean : Infinity }
  })
}
