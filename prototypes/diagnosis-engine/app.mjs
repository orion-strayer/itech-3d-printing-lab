// Phone page for walking one case graph: beliefs, suggested next step, other steps, history, graph.
import { CAUSE_OPEN, CHANCE, NO_RESULT, ORDER_AHEAD, PRIOR, RESOLVES, compile, evidenceEffect, explain, oddsMoves, orderAhead, partsText, planTree, rank, replay, stageAction, stageActions } from './engine.mjs'
import { SOURCE_TYPES } from './sources.mjs'
import { mountMap } from './map.mjs'

const $app = document.getElementById('app')
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const pct = (p) => (p >= 0.995 ? '>99%' : p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)
const mins = (m) => (m >= 90 ? `${(m / 60).toFixed(1)} h` : `${Math.round(m)} min`)
// Where a symptom comes from, named with this case's printer and printer model (not "this model",
// which reads like the AI or statistical model).
const scopeLabel = (scope) => {
  const k = ui.spec?.case ?? {}
  return {
    case: 'This case',
    printer_history: k.printer ? `${k.printer}’s history` : 'This printer’s history',
    model: k.model ? `All ${k.model} printers` : 'This printer model',
    lab: 'This lab',
  }[scope]
}
const SCOPES = ['case', 'printer_history', 'model', 'lab']

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode: fine */ } },
}

// 5 min per euro was the old default; now one hour = €15, so €1 = 4 min (owner, 2026-12-11).
function oldRate(s) { return s.euroMinutes === 5 ? { ...s, euroMinutes: 4 } : s }

const ui = { cases: [], file: null, spec: null, model: null, error: null, tab: 'steps', focus: null, open: null, showAll: false, settings: oldRate({ verifyMinutes: 60, outsideWaitHours: 48, ...store.get('dx:settings', { depth: 2, euroMinutes: 4 }) }), photo: null }

const draftKey = (actionId) => `dx:note:${ui.spec?.case?.id ?? ui.file}:${actionId}`
const draft = { get: (id) => sessionStorage.getItem(draftKey(id)) ?? '', set: (id, v) => (v ? sessionStorage.setItem(draftKey(id), v) : sessionStorage.removeItem(draftKey(id))) }
function sessionKey() { return `dx:evidence:${ui.spec?.case?.id ?? ui.file}` }
function sessionEvidence() { return store.get(sessionKey(), []) }

async function boot() {
  try {
    ui.cases = await (await fetch('cases/index.json')).json()
  } catch { ui.cases = [] }
  await loadCase(store.get('dx:file', ui.cases[0]?.file))
}

async function loadCase(file, specFromUpload) {
  ui.error = null
  ui.focus = null
  ui.open = null
  try {
    ui.file = file
    ui.spec = specFromUpload ?? (await (await fetch(`cases/${file}`)).json())
    rebuild()
    if (!specFromUpload) store.set('dx:file', file)
  } catch (e) {
    ui.error = e.message
    ui.model = null
  }
  render()
}

function rebuild() {
  ui.model = compile({ ...ui.spec, settings: { ...(ui.spec.settings ?? {}), ...ui.settings } })
}

function current() {
  const log = (ui.spec.evidence ?? []).map((e) => ({ ...e, fromLog: true }))
  const mine = sessionEvidence()
  const all = [...log, ...mine]
  const start = replay(ui.model, log)
  const st = replay(ui.model, all)
  return { log, mine, st, start, ranked: st.solved ? [] : rank(ui.model, st, ui.settings.depth) }
}

function answer(actionId, outcome) {
  const note = (document.getElementById('note')?.value ?? draft.get(actionId)).trim()
  draft.set(actionId, '')
  const list = sessionEvidence()
  list.push({ action: actionId, outcome, note: note || undefined, photo: ui.photo ? ui.photo.name : undefined, at: new Date().toISOString() })
  store.set(sessionKey(), list)
  ui.focus = null
  ui.photo = null
  render()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

// ---- Save to issue log: the app (localhost:5173, signed in) saves the entries ----------------------
const APP = 'http://localhost:5173'

/** The log entry for one answer, worded like the app's troubleshooter (answerEntry.ts). */
function entryFor(e, c) {
  const t = c.st.trace.find((x) => x.evidence === e)
  const a = t?.action ?? ui.model.actions[ui.model.aIndex.get(e.action)]
  if (!a) return null
  const note = e.note?.trim()
  if (e.outcome in NO_RESULT) return note ? { kind: 'note', body: `${a.label}: ${NO_RESULT[e.outcome]}.\n${note}` } : null
  const o = a.outcomes.find((x) => x.id === e.outcome)?.label ?? e.outcome
  // Printer Down: "problem gone" is only a fix once the test print works (same as answerEntry.ts).
  if (a.verify) {
    const fix = t?.verified ? ui.model.actions[ui.model.aIndex.get(t.verified)] : null
    const fine = e.outcome === 'fine'
    const line = `${a.label}: ${o}.${fix ? (fine ? ` “${fix.label}” fixed it.` : ` So “${fix.label}” didn’t fix it after all.`) : ''}`
    return { kind: fine ? 'fix' : 'result', body: [line, note].filter(Boolean).join('\n') }
  }
  const pending = !!t?.pending // a fix that seemed to work, waiting for the test print
  const kind = a.watch ? 'note' : a.final || pending ? 'tried' : a.kind === 'test' ? 'result' : e.outcome === 'fixed' ? 'fix' : 'tried'
  const line = a.watch ? 'Keeping the stopgap and watching for it coming back.' : a.final ? `${a.label}.` : `${a.label}: ${o}${pending ? ' (test print next)' : ''}.`
  return { kind, body: [line, note].filter(Boolean).join('\n') }
}

function saveToLog(c) {
  const issueId = ui.spec.case?.issue_id
  const unsaved = c.mine.filter((e) => !e.saved)
  const entries = unsaved.map((e) => ({ at: e.at, ...entryFor(e, c) })).filter((x) => x.kind)
  const skipped = unsaved.filter((e) => !entries.some((x) => x.at === e.at)).map((e) => e.at)
  const win = window.open(`${APP}/dev/save-log`, 'dx-save-log', 'width=720,height=820')
  if (!win) { alert('The save window was blocked: allow pop-ups for this page.'); return }
  const payload = { type: 'dx-save', issueId, title: ui.spec.case?.title, printer: ui.spec.case?.printer, entries, skipped }
  const onMessage = (ev) => {
    if (ev.origin !== APP || ev.source !== win) return
    if (ev.data?.type === 'dx-ready') win.postMessage(payload, APP)
    if (ev.data?.type === 'dx-saved') {
      const done = new Set(ev.data.ats)
      store.set(sessionKey(), sessionEvidence().map((e) => (done.has(e.at) ? { ...e, saved: true } : e)))
      removeEventListener('message', onMessage)
      render()
    }
  }
  addEventListener('message', onMessage)
}

function undo() {
  const list = sessionEvidence()
  list.pop()
  store.set(sessionKey(), list)
  render()
}

const kindOf = (a) => (a.watch ? 'Watch' : a.verify ? 'Test print' : a.final ? 'Outside help' : a.kind === 'test' ? 'Test' : 'Fix')

function render() {
  if (!ui.model) {
    $app.innerHTML = `${header()}<p class="err">${esc(ui.error ?? 'No case loaded.')}</p>${uploadBox()}`
    bind()
    return
  }
  const c = current()
  const tabs = [['steps', 'Steps'], ['tree', 'Plan tree'], ['graph', 'Graph'], ['map', 'Map'], ['about', 'Settings']]
  $app.classList.toggle('wide', ui.tab === 'map' || ui.tab === 'graph')
  $app.innerHTML = `
    ${header(c)}
    <div class="tabs" role="tablist">${tabs.map(([id, label]) => `<button role="tab" data-tab="${id}" aria-selected="${ui.tab === id}" class="${id === 'map' ? 'wide-only' : ''}">${label}</button>`).join('')}</div>
    ${ui.tab === 'steps' ? stepsTab(c) : ui.tab === 'graph' ? graphTab(c) : ui.tab === 'tree' ? treeTab(c) : ui.tab === 'map' ? mapTab() : aboutTab(c)}`
  bind()
  if (ui.tab === 'graph') fitGraph()
  if (ui.tab === 'map') {
    mountMap(document.getElementById('map'), {
      model: ui.model, state: c.st, ranked: c.ranked, caseId: ui.spec.case?.id ?? ui.file,
      explain: (i) => explain(ui.model, c.st, c.ranked, i),
      sources: (key) => sourcesBlock(key),
      onFocus: (id) => { ui.focus = id; ui.tab = 'steps'; render(); document.querySelector('.card')?.scrollIntoView({ block: 'start' }) },
    })
  }
}

function mapTab() {
  return `<p class="sub narrow-only">The map needs a wider screen (a laptop). Use Steps, Plan tree or Graph on a phone.</p>
    <div class="maptools wide-only-block">
      <div class="seg" role="group" aria-label="Layout"><button data-layout="free">Free layout</button><button data-layout="layered">Layered</button></div>
      <button class="linkbtn" data-mapfit>Fit to screen</button>
      <button class="linkbtn" data-mapreset>Re-arrange</button>
      <span class="sub">Scroll to zoom, drag to pan or move a node. Hover to highlight, click a node or an arrow for details, right-click a step to do it.</span>
    </div>
    <div id="map" class="wide-only-block" role="img" aria-label="Map of symptoms, causes, tests and fixes"></div>`
}

function header(c) {
  const k = ui.spec?.case ?? {}
  // Until it's fixed the title names the symptoms; once a fix works, it names the fix.
  // After a stopgap: "Working again", with the underlying cause still open.
  const st = c?.st
  const done = st?.solved ? stageAction(ui.model, st, st.solved) : null
  const stopgap = st?.stopgap ? ui.model.actions[ui.model.aIndex.get(st.stopgap)] : null
  const fix = done && !done.final ? done : null
  const heading = done?.watch ? `Working again: ${stopgap?.label} (watching for it coming back)`
    : fix ? `Fixed: ${fix.label}` : stopgap ? `Working again: ${stopgap.label}` : k.title ?? ''
  return `<div class="head"><div class="headpick">
    <select id="case" aria-label="Case">
      ${ui.cases.map((x) => `<option value="${esc(x.file)}" ${x.file === ui.file ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}
      ${ui.cases.some((x) => x.file === ui.file) ? '' : `<option selected>${esc(k.title ?? 'Uploaded case')}</option>`}
    </select></div><div class="headtitle">
    <h1>${esc(heading)}</h1>
    <div class="sub">${esc([heading !== k.title ? k.title : '', k.printer, k.model].filter(Boolean).join(' · '))}</div></div></div>
    ${stopgap && !done ? `<div class="causeopen">Stopgap: the underlying cause may still be there (${pct(st.pOpen)} chance). The steps below look for it.</div>` : ''}`
}

function beliefBars(c) {
  const { hyps } = ui.model
  const order = hyps.map((h, i) => i).sort((a, b) => c.st.belief[b] - c.st.belief[a])
  const shown = ui.showAll ? order : order.slice(0, 5)
  const lastBefore = c.st.trace.length ? c.st.trace.at(-1).before : c.start.belief
  return shown.map((i, rankPos) => {
    const h = hyps[i]
    const p = c.st.belief[i]
    const d = c.mine.length ? p - lastBefore[i] : 0
    const delta = Math.abs(d) >= 0.01 ? `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.round(Math.abs(d) * 100)}</span>` : ''
    return `
      <button class="bar ${rankPos === 0 ? 'top' : ''}" data-open="${esc(h.id)}" aria-expanded="${ui.open === h.id}">
        <div class="row"><span>${esc(h.label)}${h.via ? ` <span class="via">→ ${esc(ui.model.mechanisms.get(h.via)?.short ?? h.via)}</span>` : ''}</span><span>${pct(p)}${delta}</span></div>
        <div class="track"><div class="fill" style="width:${(p * 100).toFixed(1)}%"></div></div>
      </button>
      ${ui.open === h.id ? hypothesisWhy(c, i) : ''}`
  }).join('') + (hyps.length > 5 ? `<button class="linkbtn" data-showall>${ui.showAll ? 'Show fewer' : `Show all ${hyps.length} causes`}</button>` : '')
}

function hypothesisWhy(c, i) {
  const h = ui.model.hyps[i]
  const factors = (h.factors ?? []).map((f) => {
    const s = ui.model.symptoms.get(f.symptom)
    return `<li><span class="${/raises/.test(f.effect) ? 'up' : 'down'}">${esc(f.effect)}</span>: ${esc(s?.text)} <span class="badge">${esc(scopeLabel(s?.scope))}</span></li>`
  }).join('')
  const moves = c.st.trace.map((t) => {
    const before = t.before[i], after = t.after[i]
    if (Math.abs(after - before) < 0.01) return ''
    const o = t.action.outcomes.find((x) => x.id === t.evidence.outcome)
    return `<li><span class="${after > before ? 'up' : 'down'}">${pct(before)} → ${pct(after)}</span>: ${esc(t.action.label)}: ${esc(o?.label ?? t.evidence.outcome)}</li>`
  }).join('')
  return `<div class="why">
    ${esc(h.why ?? '')}
    <div style="margin-top:6px">Starts at <b>${pct(ui.model.prior[i])}</b> (“${esc(h.prior)}” for this symptom on ${esc(ui.spec.case?.model ? `a ${ui.spec.case.model}` : 'this printer model')}${factors ? ', adjusted' : ''}).</div>
    ${factors ? `<ul>${factors}</ul>` : ''}
    ${moves ? `<div style="margin-top:6px">What moved it:</div><ul>${moves}</ul>` : ''}
    ${sourcesBlock(`cause:${h.id}`)}
  </div>`
}

// ---- Sources: what backs each cause and step, and whether its quote was found -------------------
const CITE_STATUS = {
  checked: ['ok', '✓'],
  unchecked: ['warn', '?'],
  not_found: ['bad', '✗'],
}
function citeNote(c) {
  if (c.status === 'checked') return c.src.type === 'web' ? `Quote found on the page${c.check?.at ? ` (checked ${esc(c.check.at)})` : ''}` : `Quote found in ${esc(SOURCE_TYPES[c.src.type].toLowerCase())}`
  if (c.status === 'unchecked') return c.src?.check?.status === 'unreachable' ? 'Page did not load when checked' : 'Not checked yet (run check-sources.mjs)'
  return 'Quote not found in this source'
}

/** One line per citation: status, source (linked if a web page), the quote. */
export function sourcesBlock(key, { compact = false } = {}) {
  const s = ui.model.support.get(key)
  if (!s || s.status === 'exempt') return ''
  if (!s.cites.length) {
    return `<div class="sources"><div class="srchead">Sources</div><div class="cite"><span class="mark warn">!</span><div>No source found: based on general knowledge. On the review list in Settings.</div></div></div>`
  }
  const items = s.cites.map((c) => {
    const [cls, mark] = CITE_STATUS[c.status]
    const title = c.src?.url ? `<a href="${esc(c.src.url)}" target="_blank" rel="noopener">${esc(c.src.title)}</a>` : esc(c.src?.title ?? c.source)
    return `<div class="cite"><span class="mark ${cls}" title="${citeNote(c)}">${mark}</span><div>${title}<div class="quote">“${esc(c.quote)}”</div>${compact ? '' : `<div class="sub">${citeNote(c)}</div>`}</div></div>`
  }).join('')
  const dropped = s.rejected.length ? `<div class="sub">${s.rejected.length} more quote${s.rejected.length > 1 ? 's' : ''} from the model could not be found in ${s.rejected.length > 1 ? 'their sources' : 'its source'} and ${s.rejected.length > 1 ? 'were' : 'was'} dropped.</div>` : ''
  return `<div class="sources"><div class="srchead">Sources (${s.cites.length})</div>${items}${dropped}</div>`
}

function sourceMark(key) {
  const s = ui.model.support.get(key)
  if (!s || s.status === 'exempt') return ''
  const [cls, mark, text] = s.status === 'checked' ? ['ok', '✓', `${s.cites.length} source${s.cites.length > 1 ? 's' : ''}`] : s.status === 'none' ? ['warn', '!', 'no source'] : ['warn', '?', 'source not checked']
  return `<span class="srcmark ${cls}">${mark} ${text}</span>`
}

function stepsTab(c) {
  const doneLabel = c.st.solved && stageAction(ui.model, c.st, c.st.solved)
  const focus = c.ranked.find((r) => r.action.id === ui.focus) ?? c.ranked[0]
  return `<div class="stepsgrid"><div class="stepsleft">
    <h2>${c.st.stage === 2 ? 'Underlying cause, if it is still there' : 'What we think'}</h2>
    ${beliefBars(c)}
    ${doneLabel ? '' : orderBox(c)}
    ${doneLabel ? `<h2>Result</h2><div class="solved"><b>${doneLabel.watch ? 'Keeping the stopgap and watching' : doneLabel.final ? 'Asked for outside help' : c.st.stopgap ? 'Underlying cause fixed' : 'Fixed'}:</b> ${esc(doneLabel.label)}.${c.st.stopgap ? `<div class="sub">Got it printing first with a stopgap: ${esc(ui.model.actions[ui.model.aIndex.get(c.st.stopgap)].label)}.</div>` : ''}<br><button class="linkbtn" data-undo>Undo</button></div>` : ''}
    </div><div class="stepsright">
    ${focus ? `<h2>${focus === c.ranked[0] ? 'Suggested next step' : 'Chosen step'}</h2>${stepCard(c, focus)}` : ''}
    ${c.ranked.length > 1 ? `<h2>Other steps</h2>${c.ranked.map((r, i) => stepRow(r, i, focus)).join('')}` : ''}
    <h2>Done so far</h2>
    ${[...c.log, ...c.mine].reverse().map((e) => doneRow(e, c)).join('') || '<p class="sub">Nothing yet.</p>'}
    ${c.mine.length ? '<button class="linkbtn" data-undo>Undo last answer</button>' : ''}
    ${saveBox(c)}
    </div></div>`
}

/** Parts likely to be needed: order them now so the printer isn't down while they ship. */
function orderBox(c) {
  const list = orderAhead(ui.model, c.st)
  if (!list.length) return ''
  return `<div class="orderahead"><h2>Order ahead</h2>
    <ul>${list.map(({ action: a, p }) => `<li><b>${esc(partsText(a))}</b><div class="sub">for “${esc(a.label)}”, which ${c.st.stage === 2 ? 'removes the cause' : 'fixes it'} ${pct(p)} of the time</div></li>`).join('')}</ul>
    <p class="sub">Parts for fixes with at least a ${pct(ORDER_AHEAD)} chance of being the answer. Delivery time isn't in the expected times.</p></div>`
}

const partFlag = (a) => (a.parts?.length ? `<span class="partflag">part €${a.euros}</span>` : '')

function costChips(a) {
  return `<div class="chips">
    <span class="chip">${mins(a.minutes ?? 0)}</span>
    ${a.wait ? `<span class="chip">+ ${mins(a.wait)} waiting, printer down</span>` : ''}
    ${a.parts.length ? `<span class="chip part">Needs a part: ${esc(partsText(a))}</span>` : ''}
    ${a.risk && a.risk !== 'low' ? `<span class="chip">${esc(a.risk)} risk</span>` : ''}
  </div>`
}

function stepCard(c, r) {
  const a = r.action
  const index = c.ranked.indexOf(r)
  const suggested = index === 0
  const kind = kindOf(a)
  const goal = c.st.stage === 2 ? 'the cause is dealt with' : 'the printer works'
  const stat = a.verify ? 'The last step: the printer counts as fixed once a test print works.'
    : a.kind === 'test' ? `Narrows it down by <b>${r.infoBits.toFixed(2)} bits</b>.`
    : a.final ? 'Hands the case over; the printer stays down while you wait for an answer.' : `Chance it ${c.st.stage === 2 ? 'removes the cause' : 'fixes it'}: <b>${pct(r.pWorks)}</b>.`
  const why = explain(ui.model, c.st, c.ranked, index)
  return `<div class="card ${suggested ? 'suggested' : ''}">
    <span class="badge ${suggested ? 'accent' : ''}">${kind}</span>${a.stopgap ? '<span class="badge stopgap">Stopgap</span>' : ''}${suggested ? '<span class="badge accent">Suggested</span>' : ''}
    <h3>${esc(a.label)}</h3>
    ${costChips(a)}
    <div class="stats">${stat} Expected time until ${goal} if you do this next: <b>${mins(r.expectedCost)}</b>.</div>
    ${a.howto ? `<div class="howto">${esc(a.howto)}</div>` : ''}
    ${ui.model.verify && a.kind === 'fix' && !a.final && c.st.stage === 1 ? '<div class="sub">Answer from a direct check (is the problem gone?). If it is, a test print (Benchy) comes next.</div>' : ''}
    ${(a.links ?? []).map((l) => `<div><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title)}</a></div>`).join('')}
    <div class="srchead" style="margin-top:12px">Why ${suggested ? 'this step' : 'not first'}</div>
    <ul class="outlook">${why.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    ${sourcesBlock(`step:${a.id}`)}
    <textarea id="note" data-draft="${esc(a.id)}" placeholder="What did you see? (optional)">${esc(draft.get(a.id))}</textarea>
    <label class="photo"><input type="file" accept="image/*" capture="environment" id="photo" hidden>
      <span class="linkbtn">${ui.photo ? 'Change photo' : 'Add photo'}</span>${ui.photo ? `<img src="${ui.photo.url}" alt="">` : ''}</label>
    <div class="answers">
      ${a.final
        ? `<button class="main" data-answer="fixed" data-action="${esc(a.id)}">${a.watch ? 'Keep printing and watch' : 'Asked for help'}</button>`
        : a.outcomes.map((o) => `<button class="main" data-answer="${esc(o.id)}" data-action="${esc(a.id)}">${esc(o.label)}</button>`).join('')}
      ${a.final ? '' : Object.entries(NO_RESULT).map(([id, label]) => `<button data-answer="${id}" data-action="${esc(a.id)}">${label}</button>`).join('')}
    </div>
  </div>`
}

function stepRow(r, i, focus) {
  const a = r.action
  const kind = kindOf(a)
  const extra = a.kind === 'test' ? `${r.infoBits.toFixed(2)} bits` : a.final ? '' : `${pct(r.pWorks)} ${a.cure && ui.model && r.action.r === a.cure ? 'removes the cause' : 'fixes'}`
  return `<button class="step ${r === focus ? 'focused' : ''}" data-focus="${esc(a.id)}">
    <div class="grow"><div>${esc(a.label)}</div><div class="meta">${kind}${a.stopgap ? ' (stopgap)' : ''} · ${mins(a.cost)} effort${extra ? ` · ${extra}` : ''} ${partFlag(a)} ${sourceMark(`step:${a.id}`)}</div></div>
    <div class="num">${i === 0 ? 'Suggested<br>' : ''}~${mins(r.expectedCost)}</div>
  </button>`
}

function saveBox(c) {
  const unsaved = c.mine.filter((e) => !e.saved).length
  if (!c.mine.length) return ''
  if (!ui.spec.case?.issue_id) return '<p class="sub">This case has no issue in the app, so its answers can’t be saved to a log.</p>'
  return unsaved
    ? `<div class="savelog"><button class="main" data-savelog>Save ${unsaved} answer${unsaved > 1 ? 's' : ''} to the issue log</button>
       <div class="sub">Opens the app (localhost:5173) to check them and save; you need to be signed in there as a manager.</div></div>`
    : '<p class="sub">All answers are saved to the issue log.</p>'
}

function doneRow(e, c) {
  const t = c.st.trace.find((x) => x.evidence === e)
  const a = t?.action ?? ui.model.actions[ui.model.aIndex.get(e.action)]
  const o = a?.outcomes.find((x) => x.id === e.outcome)
  const label = t?.stage === 'stopgap' ? 'Working again (stopgap: the cause may still be there)' : o?.label ?? NO_RESULT[e.outcome] ?? e.outcome
  const moves = oddsMoves(ui.model, t, c.st.trace)
  const look = t ? `<details class="lookback"><summary>How this changed the odds</summary>
      ${a?.howto ? `<div class="sub">${esc(a.howto)}</div>` : ''}
      ${t.verified ? '<div class="sub">Together with the fix it checked:</div>' : ''}
      ${moves === null ? '<div class="sub">The problem seemed gone; the test print decided, and shows how the odds moved.</div>' : moves.length ? `<ul>${moves.map((m) => `<li>${esc(m.h.label)}: ${pct(m.before)} → <b class="${m.after > m.before ? 'up' : 'down'}">${pct(m.after)}</b></li>`).join('')}</ul>`
        : `<div class="sub">The odds didn’t change${e.outcome in NO_RESULT ? ' (no result given)' : ''}.</div>`}</details>` : ''
  return `<div class="done"><div class="grow">${esc(a?.label)}: <b>${esc(label)}</b>
    ${e.note ? `<div class="sub">${esc(e.note)}</div>` : ''}${look}
    <div class="src">${e.fromLog ? `From the log (${esc(e.source ?? '')})` : `This session${e.photo ? ' · photo attached' : ''}${e.saved ? ' · saved to the log' : ''}`}</div></div></div>`
}

// ---- Plan tree: the planner's lookahead, step → results → next step … → fixes in order ------------
function treeTab(c) {
  const depth = ui.settings.depth
  const intro = `<p class="sub">How the planner looks ahead: the best step now; for each possible result, the best next step; and so on for <b>${depth} step${depth > 1 ? 's' : ''}</b>. After that it assumes the fixes are tried in order of chance per minute. Each step was compared with every other step left; open “compared with” to see the runners-up.</p>
    <div class="seg" role="group" aria-label="Look ahead">${[1, 2, 3].map((d) => `<button data-depth="${d}" aria-pressed="${d === depth}">${d} step${d > 1 ? 's' : ''} ahead</button>`).join('')}</div>`
  if (c.st.solved) return `${intro}<p class="sub">The case is closed.</p>`
  const available = stageActions(ui.model, c.st).filter((a) => !c.st.used.has(a.id))
  const tree = planTree(ui.model, c.st.belief, available, depth)
  ui.stage2 = c.st.stage === 2
  return `${intro}<div class="tree">${treeNode(tree, 1)}</div>`
}

function treeNode(n, level) {
  if (n.type === 'done') return `<div class="tnode tdone">✓ Printer works. Case closed.</div>`
  if (n.type === 'fixes') {
    return `<div class="tnode tfixes">
      <div class="tmeta">Then fixes in order · ~${mins(n.cost)} expected · leading cause here: ${esc(n.leading.hyp.label)} ${pct(n.leading.p)}</div>
      <ol>${n.steps.map((s) => `<li>${esc(s.action.label)} ${partFlag(s.action)} <span class="sub">${s.action.final ? '' : `· works ${pct(s.pWorks)}`}${s.reach < 0.995 ? ` · needed ${pct(s.reach)} of the time` : ''}</span></li>`).join('')}</ol>
    </div>`
  }
  const a = n.action
  const kind = kindOf(a)
  const card = `<div class="tnode ${level === 1 ? 'troot' : ''}">
    <div class="tmeta">Step ${level} · ${kind} · ${mins(a.cost)} effort${n.reach < 0.995 ? ` · reached ${pct(n.reach)} of the time` : ''}</div>
    <button class="ttitle" data-focus="${esc(a.id)}">${esc(a.label)}</button>
    <div class="tmeta">~${mins(n.expectedCost)} expected from here until ${ui.stage2 ? 'the cause is dealt with' : 'the printer works'} ${sourceMark(`step:${a.id}`)}</div>
    ${n.alternatives.length ? `<details><summary>Compared with ${n.alternatives.length} other step${n.alternatives.length > 1 ? 's' : ''}</summary><ul>${n.alternatives.map((x) => `<li>${esc(x.action.label)} <span class="sub">~${mins(x.expectedCost)}</span></li>`).join('')}</ul></details>` : ''}
  </div>`
  if (!n.branches.length) return card
  const likeliest = Math.max(...n.branches.map((b) => b.p))
  return `${card}<ul class="branches">${n.branches.map((b) => `
    <li style="--w:${1 + Math.round(b.p * 3)}px" class="${b.p === likeliest ? 'likely' : ''}">
      <div class="tedge">If <b>${esc(b.outcome.label)}</b> <span class="sub">(${pct(b.p)})</span>${b.node.type === 'done' ? '' : ` → ${esc(b.leading.hyp.label)} ${pct(b.leading.p)}`}</div>
      ${treeNode(b.node, level + 1)}
    </li>`).join('')}</ul>`
}

// ---- Graph: symptoms → causes → tests and fixes ------------------------------------------------
// Readable on a phone: each test and fix sits in a block beside the cause it mostly concerns, symptoms
// sit level with the causes they point to, and all lines are faint until you tap a box: then only
// that box's lines show.
function stepStrength(a, i) {
  if (a.final) return 0
  if (a.kind === 'fix') return a.r[i]
  return Math.max(...a.outcomes.map((_, k) => {
    const mean = a.like.reduce((s, row, j) => (j === i ? s : s + row[k]), 0) / (a.like.length - 1)
    return Math.abs(Math.log(a.like[i][k] / mean))
  })) / 3
}

function graphTab(c) {
  const m = ui.model
  // On a laptop the steps of each cause sit two abreast, which halves the height so it all fits.
  const two = innerWidth >= 1100
  const W = two ? 1310 : 980, rowH = 32, top = 40
  const colX = [10, 340, 680, 995]
  const colW = [290, 290, 300, 300]
  const hypOrder = m.hyps.map((h, i) => i).sort((a, b) => c.st.belief[b] - c.st.belief[a])
  const order = new Map(c.ranked.map((r, i) => [r.action.id, i]))
  const suggested = c.ranked[0]?.action.id
  const planPos = (a) => order.get(a.id) ?? 1e3 + m.aIndex.get(a.id)

  // Steps grouped by the cause they mostly concern; within a group, in plan order.
  const mainCause = new Map(m.actions.map((a) => {
    const st = m.hyps.map((_, i) => stepStrength(a, i))
    const best = st.indexOf(Math.max(...st))
    return [a.id, st[best] >= 0.4 ? best : -1]
  }))
  const hy = new Map(), ay = new Map(), ax = new Map()
  let row = 0
  for (const i of [...hypOrder, -1]) {
    const group = m.actions.filter((a) => mainCause.get(a.id) === i).sort((x, y) => planPos(x) - planPos(y))
    if (i === -1 && !group.length) break
    const start = row
    const per = two ? 2 : 1
    group.forEach((a, g) => { ay.set(a.id, top + (start + Math.floor(g / per)) * rowH + rowH / 2); ax.set(a.id, colX[2 + (g % per)]) })
    row = start + Math.ceil(group.length / per)
    if (i >= 0) {
      if (!group.length) row++
      hy.set(i, top + ((start + Math.max(row, start + 1)) / 2) * rowH)
    }
  }

  // Lines, with the boxes they join, so a tap can pick out one box's lines.
  const edges = []
  const links = new Map() // symptom id → cause rows it is linked to
  const edge = (ka, kb, x1, y1, x2, y2, color, width, dash = '') =>
    edges.push(`<path class="gedge" data-a="${esc(ka)}" data-b="${esc(kb)}" d="M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}" fill="none" stroke="${color}" stroke-width="${width}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`)
  const link = (sid, i) => links.set(sid, [...(links.get(sid) ?? []), i])
  const pending = []
  // Background symptoms (history, model, lab) shift starting probabilities.
  m.hyps.forEach((h, i) => (h.factors ?? []).forEach((f) => {
    if (!m.symptoms.has(f.symptom)) return
    link(f.symptom, i)
    pending.push([f.symptom, i, /raises/.test(f.effect) ? 'var(--good)' : 'var(--bad)', 1.5, '4 3'])
  }))
  // Case symptoms are evidence: how the observed outcome moved each cause.
  for (const e of ui.spec.evidence ?? []) {
    const a = m.actions[m.aIndex.get(e.action)]
    if (!e.symptom || !a || e.outcome in NO_RESULT) continue
    for (const { hyp, ratio } of evidenceEffect(m, a, e.outcome)) {
      if (ratio > 1.6 || ratio < 0.6) {
        const i = m.hIndex.get(hyp.id)
        link(e.symptom, i)
        pending.push([e.symptom, i, ratio > 1 ? 'var(--good)' : 'var(--bad)', ratio > 4 || ratio < 0.25 ? 2.5 : 1.2, ''])
      }
    }
  }
  // Symptoms level with the causes they point to (the average of their rows), without overlapping.
  const symptoms = [...m.symptoms.values()].map((s) => {
    const rows = (links.get(s.id) ?? []).map((i) => hy.get(i))
    return { s, want: rows.length ? rows.reduce((x, y) => x + y, 0) / rows.length : Infinity }
  }).sort((x, y) => x.want - y.want)
  const sy = new Map()
  let next = top + rowH / 2
  for (const { s, want } of symptoms) { const y = Math.max(next, Number.isFinite(want) ? want : next); sy.set(s.id, y); next = y + rowH }
  for (const [sid, i, color, w, dash] of pending) edge(`s:${sid}`, `h:${m.hyps[i].id}`, colX[0] + colW[0], sy.get(sid), colX[1], hy.get(i), color, w, dash)
  // Causes → the tests that tell them apart and the fixes that would solve them.
  for (const a of m.actions) {
    m.hyps.forEach((h, i) => {
      if (stepStrength(a, i) >= 0.4) edge(`h:${h.id}`, `a:${a.id}`, colX[1] + colW[1], hy.get(i), ax.get(a.id), ay.get(a.id), a.id === suggested ? 'var(--accent)' : 'var(--muted)', a.id === suggested ? 2.2 : 1.2, a.kind === 'fix' ? '' : '2 3')
    })
  }

  const cut = (s, n = 38) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
  const box = (key, x, y, w, label, opts = {}) => `
    <g data-gkey="${esc(key)}" style="cursor:pointer">
      <title>${esc(label)}</title>
      <rect x="${x}" y="${y - 13}" width="${w}" height="26" rx="7" fill="${opts.fill ?? 'var(--bg)'}" stroke="${opts.stroke ?? 'var(--line)'}" stroke-width="${opts.sw ?? 1}" opacity="${opts.dim ? 0.45 : 1}"/>
      ${opts.bar !== undefined ? `<rect x="${x}" y="${y + 9}" width="${(w * opts.bar).toFixed(1)}" height="4" rx="2" fill="var(--accent)"/>` : ''}
      ${opts.dot ? `<circle cx="${x + 12}" cy="${y}" r="5" fill="${opts.dot}"/>` : ''}
      ${opts.part ? `<circle cx="${x + w - 2}" cy="${y - 12}" r="7" fill="var(--part)"/><text x="${x + w - 2}" y="${y - 12}" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="central" style="fill:var(--bg)">€</text>` : ''}
      <text x="${x + (opts.dot ? 24 : 10)}" y="${y + 4}" font-size="12" opacity="${opts.dim ? 0.55 : 1}">${esc(cut(label, opts.right ? 30 : opts.dot ? 36 : 40))}</text>
      ${opts.right ? `<text x="${x + w - 8}" y="${y + 4}" font-size="11" text-anchor="end" style="fill:var(--muted)">${esc(opts.right)}</text>` : ''}
    </g>`
  const rankOf = new Map(c.ranked.map((r, i) => [r.action.id, { pos: i + 1, cost: r.expectedCost }]))
  const H = Math.max(next, ...ay.values(), ...hy.values()) + 30
  const nodes = [
    `<text x="${colX[0]}" y="22" font-size="12" font-weight="500">SYMPTOMS AND CONTEXT</text>`,
    `<text x="${colX[1]}" y="22" font-size="12" font-weight="500">POSSIBLE CAUSES</text>`,
    `<text x="${colX[2]}" y="22" font-size="12" font-weight="500">TESTS AND FIXES</text>`,
    ...symptoms.map(({ s }) => box(`s:${s.id}`, colX[0], sy.get(s.id), colW[0], s.text, { dot: `var(--s-${s.scope})`, sw: s.presenting ? 2 : 1 })),
    ...hypOrder.map((i) => box(`h:${m.hyps[i].id}`, colX[1], hy.get(i), colW[1], `${pct(c.st.belief[i])}  ${m.hyps[i].label}`, { bar: c.st.belief[i] })),
    ...m.actions.map((a) => box(`a:${a.id}`, ax.get(a.id), ay.get(a.id), colW[2], `${c.st.used.has(a.id) ? '✓ ' : ''}${kindOf(a)}${a.stopgap ? ' (stopgap)' : ''}: ${a.label}`, {
      dim: c.st.used.has(a.id), stroke: a.id === suggested ? 'var(--accent)' : undefined, sw: a.id === suggested ? 2.5 : 1,
      fill: a.id === suggested ? 'var(--accent-soft)' : undefined,
      right: rankOf.has(a.id) ? `#${rankOf.get(a.id).pos} · ~${mins(rankOf.get(a.id).cost)}` : '',
      part: a.parts.length > 0,
    })),
  ]
  return `
    <div class="legend">${SCOPES.map((k) => `<span><i style="background:var(--s-${k})"></i>${esc(scopeLabel(k))}</span>`).join('')}</div>
    <div class="legend"><span class="up">— supports</span><span class="down">— speaks against</span><span>- - shifts the starting odds</span><span>··· test tells causes apart</span><span style="color:var(--part)">€ needs a part</span></div>
    <p class="sub rotate-tip">Turn your phone sideways to see more of the graph.</p>
    <div class="gpick" id="gpick">Tap a box to see only its lines.</div>
    <div class="graphwrap"><svg class="gsvg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagnostic graph">${edges.join('')}${nodes.join('')}</svg></div>
    <p class="sub">Each test and fix sits beside the cause it mostly concerns, in plan order: #rank and the expected time until the printer works if done next (these follow the Settings). Context from this printer’s history, its model and the lab sets the starting odds; observations from this case are evidence.</p>`
}

/** Size the Graph so all of it fits the window on a laptop. Where that would make the text too
 *  small (a phone), fit the width instead and scroll down; on a phone held upright, scroll sideways. */
function fitGraph() {
  const svg = document.querySelector('.gsvg')
  if (!svg) return
  const [, , W, H] = svg.getAttribute('viewBox').split(' ').map(Number)
  const wrap = svg.parentElement
  const availW = wrap.clientWidth - 2
  const availH = window.innerHeight - wrap.getBoundingClientRect().top - 16
  const whole = Math.min(availW / W, availH / H, 1.25)
  const k = whole >= 0.6 ? whole : availW / W >= 0.6 ? Math.min(availW / W, 1.25) : 1
  svg.style.width = `${Math.round(W * k)}px`
  svg.style.height = `${Math.round(H * k)}px`
}
addEventListener('resize', () => { if (ui.tab === 'graph') fitGraph() })

/** Highlight one box's lines in the Graph tab (no re-render, so the scroll position stays). */
function graphSelect(key) {
  ui.graphSel = key
  const svg = document.querySelector('.gsvg')
  if (!svg) return
  svg.classList.toggle('selecting', !!key)
  const near = new Set(key ? [key] : [])
  svg.querySelectorAll('.gedge').forEach((p) => {
    const on = !!key && (p.dataset.a === key || p.dataset.b === key)
    p.classList.toggle('on', on)
    if (on) { near.add(p.dataset.a); near.add(p.dataset.b) }
  })
  svg.querySelectorAll('[data-gkey]').forEach((g) => g.classList.toggle('on', near.has(g.dataset.gkey)))
  const pick = document.getElementById('gpick')
  if (!pick) return
  const item = key && (key[0] === 's' ? ui.model.symptoms.get(key.slice(2)) : key[0] === 'h' ? ui.model.hyps[ui.model.hIndex.get(key.slice(2))] : ui.model.actions[ui.model.aIndex.get(key.slice(2))])
  const used = key?.[0] === 'a' && current().st.used.has(key.slice(2))
  pick.innerHTML = !item ? 'Tap a box to see only its lines.'
    : `<span><b>${esc(item.label ?? item.text)}</b>: ${near.size - 1} link${near.size === 2 ? '' : 's'}.</span>
       ${key[0] === 'a' && !used ? `<button class="linkbtn" data-focus="${esc(item.id)}">Open in Steps</button>` : ''}
       <button class="linkbtn" data-gclear>Show all</button>`
  pick.querySelector('[data-focus]')?.addEventListener('click', () => { ui.focus = item.id; ui.tab = 'steps'; render() })
  pick.querySelector('[data-gclear]')?.addEventListener('click', () => graphSelect(null))
}

function aboutTab(c) {
  return `<div class="prose">
    <h2>Planner</h2>
    <p class="sub">These settings change which step is suggested and the expected times. They don’t change the odds of the causes: only results do. Changes apply at once.</p>
    <label class="set">Look ahead
      <select id="depth">${[1, 2, 3].map((d) => `<option value="${d}" ${ui.settings.depth === d ? 'selected' : ''}>${d} step${d > 1 ? 's' : ''}</option>`).join('')}</select></label>
    <label class="set">One hour of your time is worth
      <select id="euro">${[...new Set([6, 4, 3, 2, ui.settings.euroMinutes])].sort((x, y) => y - x).map((d) => `<option value="${d}" ${ui.settings.euroMinutes === d ? 'selected' : ''}>€${Math.round(60 / d)}</option>`).join('')}</select></label>
    <label class="set">Your time for a test print (Benchy)
      <select id="verify">${[15, 30, 60, 105].map((d) => `<option value="${d}" ${ui.settings.verifyMinutes === d ? 'selected' : ''}>${d} min</option>`).join('')}</select></label>
    <label class="set">Waiting for outside help
      <select id="wait">${[24, 48, 72, 168].map((d) => `<option value="${d}" ${ui.settings.outsideWaitHours === d ? 'selected' : ''}>${d === 168 ? '1 week' : `${d} h`}</option>`).join('')}</select></label>
    <p class="sub">Effort of a step = minutes + euros turned into minutes at this rate (default €15 an hour, so €1 = 4 min) + 15 min for medium risk or 45 min for high risk. When the printer is Down, a fix is first judged directly (is the problem gone?), then one Benchy confirms it${ui.model?.verify ? ' (this case: printer Down)' : ' (not this case: the printer isn’t Down)'}. The Benchy is the same on every path, so it is in the total time but doesn’t change which step is suggested. Asking for outside help includes the wait with the printer down, so it comes last.</p>
    ${ui.changeMsg ? `<div class="why" role="status">${ui.changeMsg}</div>` : ''}
    <h2>Plan with these settings</h2>
    ${c.ranked.length ? c.ranked.slice(0, 5).map((r, i) => stepRow(r, i, null)).join('') : '<p class="sub">The case is closed.</p>'}
    <h2>Needs a source (${ui.model.review.length})</h2>
    ${ui.model.review.length ? `<p class="sub">These have no checked source yet. Add a help link or a quote, or confirm them from lab experience.</p>
      ${ui.model.review.map((r) => `<div class="done"><div class="grow">${esc(r.item.label ?? r.item.text)}
        <div class="src">${{ cause: 'Cause', step: r.item.kind === 'test' ? 'Test' : 'Fix', symptom: 'Symptom' }[r.kind]} · ${{ none: 'no source', unchecked: 'quote not checked yet', not_found: 'quote not found in its source' }[r.status]}</div></div></div>`).join('')}`
      : '<p class="sub">Every symptom, cause and step has a checked source.</p>'}
    <h2>This session</h2>
    <button class="linkbtn" data-reset>Clear my answers for this case</button>
    ${uploadBox()}
    <h2>About</h2>
    ${howItWorks()}
    <p class="sub">Prototype. The case graph comes from <code>build-graph.mjs</code> (LLM) or is written by hand; <code>engine.mjs</code> does all the maths in the browser. Answers stay in this browser only. Photos are not read yet.</p>
    ${ui.spec?.author ? `<p class="sub">${esc(ui.spec.author)}</p>` : ''}</div>`
}

/** How the whole system works, for a student who has seen basic probability. */
function howItWorks() {
  const words = (o, f = (x) => x) => Object.entries(o).map(([k, v]) => `“${k}” = ${f(v)}`).join(', ')
  const pc = (v) => `${Math.round(v * 100)}%`
  const sec = (title, body) => `<details class="how"><summary>${title}</summary>${body}</details>`
  return `<div class="howitworks">
    <p>The tool treats troubleshooting as a decision problem: the printer has one cause behind the problem, we don’t know which, and every step costs time. It keeps odds over the possible causes, updates them after each result, and suggests the step that gets the printer working soonest <i>on average</i>.</p>
    ${sec('1. The case graph: causes, tests, fixes', `<p>Each case is a small graph. <b>Causes</b> (e.g. a loose PTFE tube) start with odds from how common they are for this symptom on this model, nudged by background facts (“Prusa says…”). <b>Tests</b> have results, and each cause makes each result more or less likely. <b>Fixes</b> say how likely they are to work under each cause. Observations from this case are evidence, never starting odds.</p>`)}
    ${sec('2. Bayes’ rule (a simple Bayesian network)', `<p>Under the hood this is the simplest Bayesian network: one hidden node (“which cause?”) with every test result and fix outcome hanging off it, each depending only on the cause. When you report a result, the odds of each cause are multiplied by how likely that result was under it, then rescaled to add up to 100% (Bayes’ rule). A fix that fails is evidence too: it lowers the causes it should have solved. “Unknown cause” predicts nothing in particular, so it gains when the listed causes explain the results badly.</p>`)}
    ${sec('3. Choosing the next step: expected cost of repair', `<p>This is <b>decision-theoretic troubleshooting</b> (Heckerman, Breese &amp; Rommelse, 1995). For every step left, the planner imagines doing it: each possible result, how the odds would change, and what it would do next, a few steps deep (Settings → Look ahead). After that it tries fixes in order of <i>chance it works ÷ effort</i>, a classic rule that is optimal when only fixes are left. The step with the lowest <b>expected time until the printer works</b> is suggested. Effort = minutes + euros (Settings) + extra for risky steps. A test is worth doing when what it tells you saves more time later than it costs now; “bits” in the step list measure how much it narrows things down (information gain).</p>`)}
    ${sec('4. Words in, numbers out', `<p>Language models are poor at inventing probabilities but good at judging “usually” vs “rarely”. So the model writes only words from fixed lists, and the code turns them into numbers. How common (relative weights): ${words(PRIOR, (v) => `${v}×`)}. How often a result happens: ${words(CHANCE, pc)}. How likely a fix works: ${words(RESOLVES, pc)}. Every number on screen comes from these and Bayes’ rule, so the same graph always gives the same advice.</p>`)}
    ${sec('5. Sources you can check', `<p>Every symptom, cause and step should quote a source: the lab log, the printer’s history, or a web page found by search (Prusa’s Knowledge Base, forums). The pipeline checks each quote is really in its source and throws away the ones that aren’t; items without a checked source are listed above under “Needs a source”. This is <b>retrieval-augmented generation</b> with a citation check, to catch made-up facts. Facts that only say something is <i>missing</i> from our young log (“no one else logged this”) are dropped: absence of evidence isn’t evidence of absence.</p>`)}
    ${sec('6. Stopgaps and underlying causes', `<p>Some fixes get the printer going while the cause stays (a cold pull clears a clog that a loose PTFE tube will cause again). Each fix says, per cause, whether it removes it or only works for now. If a stopgap worked and there’s at least a ${pct(CAUSE_OPEN)} chance the cause is still there, the case moves to a second stage: find the underlying cause, or decide to keep printing and watch, which costs the time lost if it comes back times the chance it’s still there. The same split appears in industry as <b>containment vs permanent corrective action</b> (8D problem solving) and <b>incident vs problem management</b> (ITIL), and in reliability maths as <b>minimal vs perfect repair</b> (Brown &amp; Proschan, 1983), which could later turn “it came back after 20 prints” into evidence.</p>`)}
    ${sec('7. Limits', `<p>It assumes one cause at a time and that test results depend only on the cause. Its numbers are only as good as the word judgements and sources behind them, and delivery times for parts aren’t in the expected times (see “Order ahead”). Treat it as a careful second opinion, not an oracle: your own observations always win.</p>`)}
  </div>`
}

function uploadBox() {
  return `<h2>Load a case graph</h2><input type="file" accept="application/json" id="upload">`
}

function bind() {
  const gsvg = $app.querySelector('.gsvg')
  if (gsvg) {
    gsvg.addEventListener('click', (ev) => {
      const key = ev.target.closest('[data-gkey]')?.dataset.gkey ?? null
      graphSelect(key && key === ui.graphSel ? null : key)
    })
    graphSelect(ui.graphSel ?? null)
  }
  $app.querySelector('#case')?.addEventListener('change', (e) => loadCase(e.target.value))
  $app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { ui.tab = b.dataset.tab; ui.changeMsg = null; render() }))
  $app.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { ui.open = ui.open === b.dataset.open ? null : b.dataset.open; render() }))
  $app.querySelector('[data-showall]')?.addEventListener('click', () => { ui.showAll = !ui.showAll; render() })
  $app.querySelectorAll('[data-focus]').forEach((b) => b.addEventListener('click', () => {
    ui.focus = b.dataset.focus; ui.tab = 'steps'; ui.photo = null; render()
    document.querySelector('.card')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }))
  $app.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => answer(b.dataset.action, b.dataset.answer)))
  $app.querySelectorAll('[data-undo]').forEach((b) => b.addEventListener('click', undo))
  $app.querySelectorAll('[data-savelog]').forEach((b) => b.addEventListener('click', () => saveToLog(current())))
  $app.querySelector('[data-reset]')?.addEventListener('click', () => { store.set(sessionKey(), []); ui.tab = 'steps'; render() })
  $app.querySelector('#photo')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0]
    if (f) { ui.photo = { name: f.name, url: URL.createObjectURL(f) }; const note = document.getElementById('note')?.value; render(); if (note) document.getElementById('note').value = note }
  })
  const changeSetting = (key, value) => {
    const before = current().ranked[0]
    ui.settings[key] = value
    store.set('dx:settings', ui.settings)
    rebuild()
    const after = current().ranked[0]
    ui.changeMsg = !before || !after ? 'Updated.'
      : before.action.id === after.action.id
        ? `Updated. Suggested step is still <b>${esc(after.action.label)}</b>; expected time ${mins(before.expectedCost)} → <b>${mins(after.expectedCost)}</b>.`
        : `Updated. Suggested step changed from ${esc(before.action.label)} to <b>${esc(after.action.label)}</b> (expected ${mins(after.expectedCost)}).`
    render()
  }
  $app.querySelector('#depth')?.addEventListener('change', (e) => changeSetting('depth', Number(e.target.value)))
  $app.querySelectorAll('[data-depth]').forEach((b) => b.addEventListener('click', () => changeSetting('depth', Number(b.dataset.depth))))
  $app.querySelector('#euro')?.addEventListener('change', (e) => changeSetting('euroMinutes', Number(e.target.value)))
  $app.querySelector('#verify')?.addEventListener('change', (e) => changeSetting('verifyMinutes', Number(e.target.value)))
  $app.querySelector('#wait')?.addEventListener('change', (e) => changeSetting('outsideWaitHours', Number(e.target.value)))
  $app.querySelector('[data-draft]')?.addEventListener('input', (e) => draft.set(e.target.dataset.draft, e.target.value))
  $app.querySelector('#upload')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    try { await loadCase(f.name, JSON.parse(await f.text())) } catch (err) { ui.error = err.message; render() }
  })
}

boot()
