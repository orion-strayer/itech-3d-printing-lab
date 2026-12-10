// Laptop map of a case: symptoms, causes, tests and fixes as a force-directed graph.
// Ideas from LearnHarness's graph view (soft blurred cluster clouds, zoom-dependent labels,
// hover glow, draggable nodes), written from scratch: no code copied (theirs is AGPL), no libraries.
//  - Each cause is a coloured cloud holding the tests and fixes that mostly concern it.
//  - Symptoms sit in clouds by where they come from (this case, history, model, lab). Circles were
//    seen in the lab; hexagons come from the web (manuals, knowledge base).
//  - Arrows run the way you reason (the reverse of cause and effect): symptom → cause,
//    test → cause, cause → fix. Arrows into the same node meet at a junction first (as in
//    LearnHarness), which keeps the map calm. Click an arrow for the reasoning behind it.
//  - Zoomed out: short names ("PTFE tube"). Zoomed in, or hovering: full names.
//  - Hover highlights; click opens the details panel; right-click a step to do it.
import { FACTOR, partsText } from './engine.mjs'

const layouts = new Map() // caseId → { pos: Map(id → {x, y, pinned}), layout, view }
const SCOPES = ['case', 'printer_history', 'model', 'lab']
const scopeName = (scope, k = {}) => ({
  case: 'This case',
  printer_history: k.printer ? `${k.printer}’s history` : 'This printer’s history',
  model: k.model ? `All ${k.model} printers` : 'This printer model',
  lab: 'This lab',
})[scope]
/** Group names for the map: as short as possible ("Prusa 2", "i3 MK3S+"). */
const scopeShort = (scope, k = {}) => ({
  case: 'This case',
  printer_history: k.printer ?? 'This printer',
  model: k.model ? k.model.replace(/^Original\s+/, '').replace(/^Prusa\s+(?=i3)/, '') : 'This model',
  lab: 'This lab',
})[scope]
const LABEL_CHARS = 24 // a label wraps after about this many characters…
const LABEL_LINES = 3 // …onto at most this many lines
const CHAR_W = 6.6, LINE_H = 14 // label size in map units (12 px text)
/** Splits a label into short lines so it is tall rather than wide. */
function wrap(text) {
  const lines = []
  let line = ''
  for (const w of String(text).split(/\s+/)) {
    if (line && (line + ' ' + w).length > LABEL_CHARS) { lines.push(line); line = w } else line = line ? `${line} ${w}` : w
  }
  if (line) lines.push(line)
  if (lines.length > LABEL_LINES) { lines.length = LABEL_LINES; lines[LABEL_LINES - 1] = `${lines[LABEL_LINES - 1].replace(/[,.;:]?$/, '')}…` }
  return lines
}
const COLUMN = { symptom: -420, cause: 0, step: 420 }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const pct = (p) => (p >= 0.995 ? '>99%' : p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)
const mins = (m) => (m >= 90 ? `${(m / 60).toFixed(1)} h` : `${Math.round(m)} min`)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const SVG = 'http://www.w3.org/2000/svg'
const ARROW = { raises: 'var(--good)', lowers: 'var(--bad)', step: 'var(--muted)', next: 'var(--accent)' }
const RIGHT_CLICK_ICON = `<svg class="mouse" viewBox="0 0 16 22" aria-hidden="true"><rect x="1" y="1" width="14" height="20" rx="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 1v8M1.5 9h13" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.8a6.2 6.2 0 0 1 6.2 6.2V9H8z" fill="currentColor"/></svg>`

/** A name of at most three words, for zoomed-out labels. Graphs give one ("short"); otherwise trim. */
export function shortName(item) {
  if (item.short) return item.short
  const words = String(item.label ?? item.text ?? '').replace(/\([^)]*\)/g, '').split(/\s+/).filter(Boolean)
  return words.slice(0, 3).join(' ').replace(/[,.;:]$/, '')
}

/** How strongly a step concerns each cause: fixes by P(solves), tests by how far a result moves it. */
function strengths(model, a) {
  return model.hyps.map((h, i) => {
    if (a.final) return 0
    if (a.kind === 'fix') return a.r[i]
    return Math.max(...a.outcomes.map((_, k) => Math.abs(Math.log(a.like[i][k] / othersMean(a.like.map((row) => row[k]), i))) / 3))
  })
}
const othersMean = (xs, i) => xs.reduce((s, x, j) => (j === i ? s : s + x), 0) / (xs.length - 1)
const likelihoods = (a, outcomeId) => (a.kind === 'fix' ? a.r.map((r) => (outcomeId === 'fixed' ? r : 1 - r)) : a.like.map((row) => row[a.outcomes.findIndex((o) => o.id === outcomeId)]))

/** Where a symptom comes from: the lab's own observations and records, or the web. */
function origin(model, s) {
  const types = (s.cites ?? []).map((c) => model.sources.get(c.source)?.type).filter(Boolean)
  if (types.length) return types.every((t) => t === 'web') ? 'web' : 'lab'
  return s.scope === 'model' ? 'web' : 'lab'
}

function buildGraph(model, state, ranked) {
  const nodes = []
  const edges = []
  const clusters = []
  const rankOf = new Map(ranked.map((r, i) => [r.action.id, i]))
  const golden = 137.508
  model.hyps.forEach((h, i) => {
    const hue = (i * golden + 200) % 360
    const p = state.belief[i]
    clusters.push({ id: `c:${h.id}`, label: shortName(h), p, hue, color: `hsl(${hue} 65% 55%)`, members: [`h:${h.id}`] })
    nodes.push({ id: `h:${h.id}`, kind: 'cause', group: 'cause', short: `${pct(p)} ${shortName(h)}`, label: `${pct(p)} ${h.label}`, r: 7 + 24 * Math.sqrt(p), hue, p, key: `cause:${h.id}`, item: h, i, cluster: `c:${h.id}` })
  })
  for (const scope of SCOPES) {
    const members = [...model.symptoms.values()].filter((s) => s.scope === scope)
    if (!members.length) continue
    clusters.push({ id: `scope:${scope}`, label: scopeShort(scope, model.spec.case), color: `var(--s-${scope})`, members: members.map((s) => `s:${s.id}`), scope: true })
    for (const s of members) {
      nodes.push({ id: `s:${s.id}`, kind: 'symptom', group: 'symptom', origin: origin(model, s), short: shortName(s), label: s.text, r: s.presenting ? 10 : 7, scope, key: `symptom:${s.id}`, item: s, cluster: `scope:${scope}` })
    }
  }
  for (const a of model.actions) {
    const st = strengths(model, a)
    const best = st.indexOf(Math.max(...st))
    const cluster = !a.final && st[best] >= 0.4 ? clusters[best] : null
    if (cluster) cluster.members.push(`a:${a.id}`)
    const rank = rankOf.get(a.id)
    const prefix = state.used.has(a.id) ? '✓ ' : rank !== undefined ? `#${rank + 1} ` : ''
    nodes.push({
      id: `a:${a.id}`, kind: a.final ? 'final' : a.kind, group: 'step', short: `${prefix}${shortName(a)}`, label: `${prefix}${a.label}`, r: 10, key: `step:${a.id}`, item: a,
      done: state.used.has(a.id), rank, hue: cluster?.hue, cluster: cluster?.id,
    })
    st.forEach((s, i) => {
      if (s < 0.4) return
      const h = `h:${model.hyps[i].id}`
      // A fix acts on the cause; a cause decides what a test shows.
      if (a.kind === 'fix') edges.push({ from: h, to: `a:${a.id}`, kind: 'step', w: s, info: { type: 'fix', i, a } })
      else edges.push({ from: `a:${a.id}`, to: h, kind: 'step', w: s, info: { type: 'test', i, a } })
    })
  }
  // Background facts shift a cause's starting odds.
  model.hyps.forEach((h, i) => (h.factors ?? []).forEach((f) => {
    edges.push({ from: `s:${f.symptom}`, to: `h:${h.id}`, kind: /raises/.test(f.effect) ? 'raises' : 'lowers', dashed: true, w: 1, info: { type: 'context', i, f } })
  }))
  // What was observed in this case: a cause makes it likely (green) or unlikely (red). Several log
  // results can sit behind one observation (e.g. three failed fixes); their effects multiply.
  const seen = new Map()
  for (const e of model.spec.evidence ?? []) {
    const a = model.actions[model.aIndex.get(e.action)]
    if (!e.symptom || !a) continue
    const L = likelihoods(a, e.outcome)
    L.forEach((l, i) => {
      const key = `${e.symptom}|${i}`
      const entry = seen.get(key) ?? { s: e.symptom, i, ratio: 1, items: [] }
      entry.ratio *= l / othersMean(L, i)
      entry.items.push({ a, outcomeId: e.outcome, l, mean: othersMean(L, i) })
      seen.set(key, entry)
    })
  }
  for (const v of seen.values()) {
    if (v.ratio > 1.6 || v.ratio < 0.6) {
      edges.push({ from: `s:${v.s}`, to: `h:${model.hyps[v.i].id}`, kind: v.ratio > 1 ? 'raises' : 'lowers', w: Math.min(3, Math.abs(Math.log(v.ratio))), info: { type: 'evidence', ...v } })
    }
  }
  // Room each node needs: its shape plus its full label underneath, so labels don't overlap.
  for (const n of nodes) {
    const lines = wrap(n.label)
    const w = Math.max(2 * n.r, Math.max(...lines.map((l) => l.length)) * CHAR_W)
    const h = 2 * n.r + 5 + lines.length * LINE_H
    Object.assign(n, { hw: w / 2 + 6, hh: h / 2 + 4, oy: (h / 2) - n.r })
  }
  return { nodes, edges, clusters, suggested: ranked[0] ? `a:${ranked[0].action.id}` : null }
}

// ---- Layout: a small force simulation (repulsion, springs, cluster pull, gravity, optional columns)
function simulate(g, saved, layout, ticks) {
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  // Start each cluster at its own spot (causes on a ring, symptom groups on the left) so the
  // simulation only has to tidy up, not untangle.
  const causeClusters = g.clusters.filter((c) => !c.scope)
  const scopeClusters = g.clusters.filter((c) => c.scope)
  const home = new Map()
  causeClusters.forEach((c, k) => {
    const t = (k / causeClusters.length) * 2 * Math.PI
    home.set(c.id, layout === 'layered' ? { x: 0, y: (k - causeClusters.length / 2) * 120 } : { x: 120 + 380 * Math.cos(t), y: 380 * Math.sin(t) })
  })
  scopeClusters.forEach((c, k) => home.set(c.id, { x: layout === 'layered' ? COLUMN.symptom : -650, y: (k - scopeClusters.length / 2 + 0.5) * 260 }))
  g.nodes.forEach((n) => {
    const p = saved.pos.get(n.id)
    const h = home.get(n.cluster) ?? { x: 120, y: 0 }
    n.x = p?.x ?? h.x + (layout === 'layered' ? COLUMN[n.group] - (n.group === 'symptom' ? COLUMN.symptom : 0) : 0) + (Math.random() - 0.5) * 80
    n.y = p?.y ?? h.y + (Math.random() - 0.5) * 80
    n.vx = 0; n.vy = 0; n.pinned = p?.pinned ?? false
  })
  const step = (alpha) => {
    for (let i = 0; i < g.nodes.length; i++) {
      const a = g.nodes[i]
      for (let j = i + 1; j < g.nodes.length; j++) {
        const b = g.nodes[j]
        let dx = a.x - b.x, dy = a.y - b.y
        const d2 = Math.max(dx * dx + dy * dy, 100)
        const f = ((a.cluster && a.cluster === b.cluster ? 2500 : 9000) + 30 * (a.r + b.r) ** 2) / d2 * alpha
        const d = Math.sqrt(d2)
        dx /= d; dy /= d
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f
      }
    }
    for (const e of g.edges) {
      const a = byId.get(e.from), b = byId.get(e.to)
      if (!a || !b) continue
      const same = a.cluster && a.cluster === b.cluster
      const L = same ? 70 : 260
      const dx = b.x - a.x, dy = b.y - a.y
      const d = Math.sqrt(dx * dx + dy * dy) || 1
      const f = (d - L) * (same ? 0.05 : 0.002) * alpha
      a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f
    }
    for (const c of g.clusters) {
      const ms = c.members.map((id) => byId.get(id)).filter(Boolean)
      const cx = ms.reduce((s, n) => s + n.x, 0) / ms.length, cy = ms.reduce((s, n) => s + n.y, 0) / ms.length
      for (const n of ms) { n.vx += (cx - n.x) * 0.06 * alpha; n.vy += (cy - n.y) * 0.06 * alpha }
    }
    for (const n of g.nodes) {
      n.vx += (120 - n.x) * 0.002 * alpha
      n.vy += -n.y * 0.003 * alpha
      if (n.pinned) { n.vx = 0; n.vy = 0; continue }
      n.vx *= 0.6; n.vy *= 0.6
      n.x += clamp(n.vx, -40, 40); n.y += clamp(n.vy, -40, 40)
      if (layout === 'layered') n.x = COLUMN[n.group] // columns are fixed; only the height moves
    }
    // Keep each node's box (shape + label) clear of the others: push apart along the smaller overlap.
    for (let i = 0; i < g.nodes.length; i++) {
      const a = g.nodes[i]
      for (let j = i + 1; j < g.nodes.length; j++) {
        const b = g.nodes[j]
        const dx = b.x - a.x, dy = (b.y + b.oy) - (a.y + a.oy)
        const ox = a.hw + b.hw - Math.abs(dx), oy = a.hh + b.hh - Math.abs(dy)
        if (ox <= 0 || oy <= 0) continue
        const share = a.pinned ? [0, 1] : b.pinned ? [1, 0] : [0.5, 0.5]
        if (layout !== 'layered' && ox < oy) {
          const m = ox * 0.5 * Math.sign(dx || 1)
          a.x -= m * share[0]; b.x += m * share[1]
        } else {
          const m = oy * 0.5 * Math.sign(dy || 1)
          a.y -= m * share[0]; b.y += m * share[1]
        }
      }
    }
  }
  for (let t = 0; t < ticks; t++) step(1 - (t / ticks) * 0.8)
  return step
}

// ---- Explanations for arrows (made from the graph's own words and numbers) ----------------------
function chanceWord(a, hId, oId) {
  const w = a.expect?.[hId]?.[oId] ?? (hId === 'other' && !a.expect?.other ? null : a.expect?.default?.[oId])
  return w ? `“${w}”` : 'no more often than any other result'
}

function edgeHtml(model, e, sources) {
  const x = e.info
  const h = model.hyps[x.i]
  const cause = `<b>${esc(h.label)}</b>`
  if (x.type === 'context') {
    const s = model.symptoms.get(x.f.symptom)
    return `<div class="mk">Background fact → cause · ${esc(scopeName(s.scope, model.spec.case))}</div>
      <p>“${esc(s.text)}” <b>${esc(x.f.effect)}</b> how likely ${cause} is to begin with: its starting odds are multiplied by ${FACTOR[x.f.effect]}.</p>
      ${x.f.why ? `<p class="mk">Why: ${esc(x.f.why)}</p>` : ''}${sources(`symptom:${s.id}`)}`
  }
  if (x.type === 'evidence') {
    const s = model.symptoms.get(x.s)
    const lines = x.items.map(({ a, outcomeId, l, mean }) => {
      const o = a.outcomes.find((y) => y.id === outcomeId)
      return a.kind === 'fix'
        ? `<li>“${esc(a.label)}” was tried and the printer was <b>${esc(o?.label.toLowerCase() ?? outcomeId)}</b>. If ${cause} were the cause, this fix would solve it ${esc(a.resolves?.[h.id] ? `“${a.resolves[h.id]}”` : 'rarely')} (${pct(1 - l)}), so still being broken happens ${pct(l)} of the time, against ${pct(mean)} on average for the other causes.</li>`
        : `<li>“${esc(a.label)}” gave <b>${esc(o?.label ?? outcomeId)}</b>. If ${cause} is the cause, that happens ${chanceWord(a, h.id, outcomeId)} (${pct(l)}), against ${pct(mean)} on average for the other causes.</li>`
    }).join('')
    const r = x.ratio
    return `<div class="mk">Observed in this case → cause</div>
      <p>${cause} ${r > 1 ? 'would explain' : 'would make unlikely'} “${esc(s.text)}”.</p><ul>${lines}</ul>
      <p>So this observation made ${cause} <b>${r >= 1 ? `${r.toFixed(1)}× more` : `${(1 / r).toFixed(1)}× less`}</b> likely compared with the other causes.</p>
      ${sources(`symptom:${s.id}`)}`
  }
  if (x.type === 'test') {
    const a = x.a
    const rows = a.outcomes.map((o, k) => `<tr><td>${esc(o.label)}</td><td>${chanceWord(a, h.id, o.id)} (${pct(a.like[x.i][k])})</td><td>${pct(othersMean(a.like.map((row) => row[k]), x.i))}</td></tr>`).join('')
    return `<div class="mk">Test → cause</div>
      <p>If ${cause} is the cause, “${esc(a.label)}” shows:</p>
      <table class="lik"><tr><th>Result</th><th>With this cause</th><th>Other causes</th></tr>${rows}</table>
      <p class="mk">The bigger the difference between the two columns, the more the test tells this cause apart.</p>${sources(`step:${a.id}`)}`
  }
  const a = x.a
  return `<div class="mk">Cause → the fix that removes it</div>
    <p>If ${cause} is the cause, “${esc(a.label)}” solves it ${esc(a.resolves?.[h.id] ? `“${a.resolves[h.id]}”` : '')} (${pct(a.r[x.i])}).</p>${sources(`step:${a.id}`)}`
}

// ---- Mount -------------------------------------------------------------------------------------
export function mountMap(el, { model, state, ranked, caseId, explain, sources, onFocus }) {
  if (!el) return
  const saved = layouts.get(caseId) ?? { pos: new Map(), layout: 'free', view: null }
  layouts.set(caseId, saved)
  const g = buildGraph(model, state, ranked)
  const fresh = g.nodes.some((n) => !saved.pos.has(n.id))
  let step = simulate(g, saved, saved.layout, fresh ? 400 : 0)
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const neighbours = new Map(g.nodes.map((n) => [n.id, new Set([n.id])]))
  for (const e of g.edges) { neighbours.get(e.from)?.add(e.to); neighbours.get(e.to)?.add(e.from) }

  el.innerHTML = ''
  // Fill the window below the toolbar, whatever height the header ends up.
  el.style.height = `${Math.max(480, window.innerHeight - el.getBoundingClientRect().top - 16)}px`
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('class', 'mapsvg')
  const marker = (name, color) => `<marker id="ar-${name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="${color}"/></marker>`
  svg.innerHTML = `<defs>
      <filter id="cloud" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="26"/></filter>
      <filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      ${Object.entries(ARROW).map(([k, c]) => marker(k, c)).join('')}
    </defs><g class="vp"><g class="clouds"></g><g class="edges"></g><g class="nodes"></g><g class="clabels"></g></g>`
  el.appendChild(svg)
  const panel = document.createElement('aside')
  panel.className = 'mappanel'
  panel.hidden = true
  el.appendChild(panel)
  const legend = document.createElement('div')
  legend.className = 'maplegend'
  legend.innerHTML = `
    <span><svg viewBox="-8 -8 16 16"><circle r="6" fill="var(--s-case)"/></svg>Seen in the lab</span>
    <span><svg viewBox="-8 -8 16 16"><path d="${hexagon(7)}" fill="var(--s-model)"/></svg>From the web</span>
    <span><svg viewBox="-8 -8 16 16"><circle r="7" fill="var(--muted)"/></svg>Cause (size = odds)</span>
    <span><svg viewBox="-8 -8 16 16"><rect x="-4.5" y="-4.5" width="9" height="9" transform="rotate(45)" fill="none" stroke="var(--muted)" stroke-width="2"/></svg>Test</span>
    <span><svg viewBox="-8 -8 16 16"><rect x="-6" y="-6" width="12" height="12" rx="3" fill="var(--muted)"/></svg>Fix</span>
    <span><svg viewBox="-8 -8 16 16"><circle r="7" fill="var(--part)"/><text x="0" y="0.5" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" fill="var(--bg)">€</text></svg>Needs a part</span>
    <span><svg viewBox="0 0 22 8"><path d="M1,4H18" stroke="var(--good)" stroke-width="2"/><path d="M14,0.5 L21,4 L14,7.5z" fill="var(--good)"/></svg>Makes more likely</span>
    <span><svg viewBox="0 0 22 8"><path d="M1,4H18" stroke="var(--bad)" stroke-width="2"/><path d="M14,0.5 L21,4 L14,7.5z" fill="var(--bad)"/></svg>Less likely</span>
    <span><svg viewBox="0 0 22 8"><path d="M1,4H18" stroke="var(--muted)" stroke-width="2" stroke-dasharray="4 3"/></svg>Background fact</span>`
  el.appendChild(legend)
  const vp = svg.querySelector('.vp')
  const make = (parent, tag, attrs) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent.appendChild(e); return e }

  // Clouds: blurred discs on each member plus thick strokes along edges inside the cluster.
  const cloudEls = g.clusters.map((c) => {
    const grp = make(svg.querySelector('.clouds'), 'g', { filter: 'url(#cloud)', opacity: c.scope ? 0.22 : 0.32 })
    const discs = c.members.map((id) => ({ id, el: make(grp, 'circle', { r: c.scope ? 38 : 48, fill: c.color }) }))
    const links = g.edges.filter((e) => c.members.includes(e.from) && c.members.includes(e.to))
      .map((e) => ({ e, el: make(grp, 'line', { stroke: c.color, 'stroke-width': 70, 'stroke-linecap': 'round' }) }))
    // Cloud names are what you read when zoomed far out: "PTFE tube", "This case".
    const label = make(svg.querySelector('.clabels'), 'text', { class: `clabel${c.scope ? ' scope' : ''}`, 'text-anchor': 'middle', 'dominant-baseline': 'middle',
      ...(c.scope ? {} : { 'fill-opacity': (0.55 + 0.45 * Math.sqrt(c.p)).toFixed(2), style: `fill:hsl(${c.hue} 55% 62%)` }) })
    label.textContent = c.label
    return { c, discs, links, label }
  })
  const edgeEls = g.edges.map((e, k) => {
    const name = e.kind === 'step' ? ((e.to === g.suggested || e.from === g.suggested) ? 'next' : 'step') : e.kind
    const grp = make(svg.querySelector('.edges'), 'g', { class: 'medge', 'data-edge': k })
    const line = make(grp, 'path', {
      class: 'eline', fill: 'none', stroke: ARROW[name], 'stroke-width': e.kind === 'step' ? 0.8 + e.w * 0.8 : 0.8 + e.w * 0.5,
      'marker-end': `url(#ar-${name})`, ...(e.dashed ? { 'stroke-dasharray': '5 4' } : {}),
    })
    const hit = make(grp, 'path', { class: 'ehit', fill: 'none', stroke: 'transparent', 'stroke-width': 12 })
    e.color = `${name}${e.dashed ? '-dashed' : ''}`
    return { e, grp, line, hit, color: e.color }
  })
  const nodeEls = g.nodes.map((n) => {
    const grp = make(svg.querySelector('.nodes'), 'g', { class: `mnode ${n.kind}${n.done ? ' done' : ''}${n.id === g.suggested ? ' suggested' : ''}`, 'data-id': n.id, tabindex: 0 })
    make(grp, 'circle', { r: Math.max(n.r, 9) + 12, fill: 'transparent', class: 'hit' }) // easier to hit when zoomed out
    const fill = n.kind === 'cause' ? `hsl(${n.hue} 65% 52%)` : n.kind === 'symptom' ? `var(--s-${n.scope})` : n.hue !== undefined ? `hsl(${n.hue} 55% 60%)` : 'var(--muted)'
    if (n.kind === 'cause') make(grp, 'circle', { r: n.r, fill, stroke: 'var(--bg)', 'stroke-width': 1.5 })
    else if (n.kind === 'symptom' && n.origin === 'web') make(grp, 'path', { d: hexagon(n.r + 1.5), fill, stroke: 'var(--bg)', 'stroke-width': 1.5 })
    else if (n.kind === 'symptom') make(grp, 'circle', { r: n.r, fill, stroke: 'var(--bg)', 'stroke-width': 1.5 })
    else if (n.kind === 'test') make(grp, 'rect', { x: -8, y: -8, width: 16, height: 16, transform: 'rotate(45)', fill: 'var(--bg)', stroke: fill, 'stroke-width': 3 })
    else if (n.kind === 'fix') make(grp, 'rect', { x: -9, y: -9, width: 18, height: 18, rx: 4, fill, stroke: 'var(--bg)', 'stroke-width': 1.5 })
    else make(grp, 'circle', { r: 10, fill: 'var(--bg)', stroke: 'var(--muted)', 'stroke-width': 2, 'stroke-dasharray': '3 2' })
    // Fixes that need a part to be ordered get a "€" badge.
    if (n.item.parts?.length) {
      make(grp, 'circle', { cx: 10, cy: -10, r: 6, fill: 'var(--part)' })
      make(grp, 'text', { x: 10, y: -10, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 9, 'font-weight': 700, fill: 'var(--bg)', class: 'partbadge' }).textContent = '€'
    }
    if (n.id === g.suggested) make(grp, 'circle', { r: n.r + 7, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 3, filter: 'url(#glow)' })
    // Labels sit under the node, wrapped onto short lines.
    for (const [cls, text] of [['nshort', n.short], ['nfull', n.label]]) {
      const t = make(grp, 'text', { class: cls, x: 0, y: n.r + 5, 'text-anchor': 'middle', 'dominant-baseline': 'hanging' })
      wrap(text).forEach((line, k) => { make(t, 'tspan', { x: 0, dy: k ? '1.15em' : 0 }).textContent = line })
    }
    return { n, grp }
  })

  // Arrows grouped by target and colour; a group of two or more gets a junction point between the
  // target and the middle of its sources.
  const bundles = new Map()
  for (const x of edgeEls) {
    const key = `${x.e.to}|${x.color}`
    bundles.set(key, [...(bundles.get(key) ?? []), x.e])
  }
  function junction(e) {
    const group = bundles.get(`${e.to}|${e.color}`)
    if (!group || group.length < 2) return null
    const b = byId.get(e.to)
    const cx = group.reduce((s, x) => s + byId.get(x.from).x, 0) / group.length
    const cy = group.reduce((s, x) => s + byId.get(x.from).y, 0) / group.length
    const d = Math.hypot(cx - b.x, cy - b.y) || 1
    const k = Math.min(0.4 * d, 70) / d
    return { x: b.x + (cx - b.x) * k, y: b.y + (cy - b.y) * k }
  }

  function draw() {
    for (const { n, grp } of nodeEls) grp.setAttribute('transform', `translate(${n.x.toFixed(1)},${n.y.toFixed(1)})`)
    for (const { e, line, hit } of edgeEls) {
      const a = byId.get(e.from), b = byId.get(e.to)
      if (!a || !b) continue
      // Arrows of the same kind into the same node meet at a junction, then share the last stretch.
      // Each arrow stops at the edge of its target so the head stays visible.
      const j = junction(e)
      const via = j ?? a
      const dx = b.x - via.x, dy = b.y - via.y
      const d = Math.hypot(dx, dy) || 1
      const t = Math.min(b.r + 4, d / 2)
      const end = `${(b.x - (dx / d) * t).toFixed(1)},${(b.y - (dy / d) * t).toFixed(1)}`
      const ax = (j ?? b).x - a.x, ay = (j ?? b).y - a.y
      const ad = Math.hypot(ax, ay) || 1
      const s = Math.min(a.r + 2, ad / 3)
      const start = `${(a.x + (ax / ad) * s).toFixed(1)},${(a.y + (ay / ad) * s).toFixed(1)}`
      const dd = j ? `M${start} L${j.x.toFixed(1)},${j.y.toFixed(1)} L${end}` : `M${start} L${end}`
      line.setAttribute('d', dd); hit.setAttribute('d', dd)
    }
    for (const { c, discs, links, label } of cloudEls) {
      for (const d of discs) { const n = byId.get(d.id); d.el.setAttribute('cx', n.x); d.el.setAttribute('cy', n.y) }
      for (const l of links) { const a = byId.get(l.e.from), b = byId.get(l.e.to); l.el.setAttribute('x1', a.x); l.el.setAttribute('y1', a.y); l.el.setAttribute('x2', b.x); l.el.setAttribute('y2', b.y) }
      const ms = c.members.map((id) => byId.get(id))
      label.setAttribute('x', ms.reduce((s, n) => s + n.x, 0) / ms.length)
      label.setAttribute('y', ms.reduce((s, n) => s + n.y, 0) / ms.length)
    }
  }
  function save() { for (const n of g.nodes) saved.pos.set(n.id, { x: n.x, y: n.y, pinned: n.pinned }) }

  // ---- Camera: zoom to cursor, pan, fit. Zoomed out shows short names at a readable size.
  let view = saved.view ?? { k: 1, x: 0, y: 0 }
  function applyView() {
    vp.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`)
    // Three levels: far out only the cloud names; then short node names; close in, full names.
    const mid = clamp((view.k - 0.7) / 0.15, 0, 1)
    const full = clamp((view.k - 1.05) / 0.2, 0, 1)
    svg.style.setProperty('--nfull', full)
    svg.style.setProperty('--nshort', mid * (1 - full))
    svg.style.setProperty('--clabel', 1 - mid)
    svg.style.setProperty('--nsize', `${clamp(12 / view.k, 12, 30)}px`)
    svg.style.setProperty('--ehit', `${14 / view.k}px`) // arrows stay easy to click at any zoom
    svg.style.setProperty('--clabel-size', `${clamp(16 / view.k, 16, 44)}px`)
    saved.view = view
  }
  function fit() {
    const w = el.clientWidth - (panel.hidden ? 0 : panel.offsetWidth + 16), h = el.clientHeight - legend.offsetHeight - 12
    const xs = g.nodes.map((n) => n.x), ys = g.nodes.map((n) => n.y)
    const minX = Math.min(...xs) - 110, maxX = Math.max(...xs) + 110, minY = Math.min(...ys) - 60, maxY = Math.max(...ys) + 70
    const k = clamp(Math.min(w / (maxX - minX), h / (maxY - minY)), 0.2, 2)
    view = { k, x: (w - (maxX + minX) * k) / 2, y: (h - (maxY + minY) * k) / 2 }
    applyView()
  }
  svg.addEventListener('wheel', (ev) => {
    ev.preventDefault()
    const r = svg.getBoundingClientRect()
    const mx = ev.clientX - r.left, my = ev.clientY - r.top
    const k = clamp(view.k * Math.exp(-ev.deltaY * 0.0015), 0.15, 4)
    view = { k, x: mx - ((mx - view.x) / view.k) * k, y: my - ((my - view.y) / view.k) * k }
    applyView()
  }, { passive: false })

  // ---- Highlight: a node (with its arrows and neighbours) or one arrow (with its two ends).
  let selected = null // { node } | { edge }
  function highlight(target) {
    const node = target?.node, edge = target?.edge
    const near = node ? neighbours.get(node) : edge ? new Set([edge.e.from, edge.e.to]) : null
    svg.classList.toggle('focusing', !!near)
    for (const { n, grp } of nodeEls) {
      grp.classList.toggle('near', !!near?.has(n.id))
      grp.classList.toggle('selected', n.id === node)
    }
    for (const x of edgeEls) x.grp.classList.toggle('near', node ? (x.e.from === node || x.e.to === node) : x === edge)
  }
  const targetOf = (ev) => {
    const n = ev.target.closest?.('.mnode')
    if (n) return { node: n.dataset.id }
    const e = ev.target.closest?.('.medge')
    return e ? { edge: edgeEls[Number(e.dataset.edge)] } : null
  }

  // ---- Panel: details of a node or an arrow, beside the map instead of on top of it.
  function openPanel(target) {
    selected = target
    highlight(target)
    let html
    if (target.edge) {
      const { e } = target.edge
      html = `<b>${esc(byId.get(e.from).item.short ?? shortName(byId.get(e.from).item))} → ${esc(byId.get(e.to).item.short ?? shortName(byId.get(e.to).item))}</b>${edgeHtml(model, e, sources)}`
    } else {
      const n = byId.get(target.node)
      html = nodeHtml(n)
    }
    panel.innerHTML = `<button class="pclose" aria-label="Close">×</button>${html}`
    panel.hidden = false
    // Keep what was clicked in view, left of the panel.
    const pts = target.edge ? [byId.get(target.edge.e.from), byId.get(target.edge.e.to)] : [byId.get(target.node)]
    const sx = Math.max(...pts.map((p) => p.x * view.k + view.x))
    const room = el.clientWidth - panel.offsetWidth - 60
    if (sx > room) { view = { ...view, x: view.x - (sx - room) }; applyView() }
    panel.scrollTop = 0
    panel.querySelector('.pclose').onclick = closePanel
    panel.querySelector('[data-doit]')?.addEventListener('click', () => onFocus(panel.querySelector('[data-doit]').dataset.doit))
  }
  function closePanel() { selected = null; panel.hidden = true; highlight(null) }
  function nodeHtml(n) {
    const title = `<b>${esc(n.item.label ?? n.item.text)}</b>`
    if (n.kind === 'cause') {
      return `${title}<div class="mk">Cause · ${pct(n.p)} likely now · starts at ${pct(model.prior[n.i])} (“${esc(n.item.prior)}”)</div><p>${esc(n.item.why ?? '')}</p>
        ${n.item.via ? `<p class="mk">Acts through: ${esc(model.mechanisms.get(n.item.via)?.label ?? n.item.via)}. Clearing that is a stopgap; removing this cause is the cure.</p>` : ''}
        <p class="mk">Click an arrow to see why it raises or lowers this cause.</p>${sources(n.key)}`
    }
    if (n.kind === 'symptom') {
      return `${title}<div class="mk">${esc(scopeName(n.scope, model.spec.case))} · ${n.origin === 'web' ? 'from the web' : 'seen in the lab'}${n.item.presenting ? ' · the problem' : ''}</div>${sources(n.key)}`
    }
    const kind = n.kind === 'test' ? 'Test' : n.kind === 'fix' ? (n.item.stopgap ? 'Fix (stopgap)' : 'Fix') : 'Outside help'
    const r = n.rank !== undefined ? ranked[n.rank] : null
    return `${title}<div class="mk">${kind} · ${mins(n.item.minutes ?? 0)}${n.item.parts?.length ? ` · <span style="color:var(--part)">needs a part: ${esc(partsText(n.item))}</span>` : ''}${n.done ? ' · done' : r ? ` · #${n.rank + 1} · ~${mins(r.expectedCost)} expected` : ''}</div>
      ${r && !n.done ? `<button class="doit" data-doit="${esc(n.item.id)}">${RIGHT_CLICK_ICON}<span>Let’s do it</span><small>or right-click the step</small></button>` : ''}
      ${n.item.howto ? `<p>${esc(n.item.howto)}</p>` : ''}
      ${r ? `<div class="srchead">Why ${n.rank === 0 ? 'this step' : `#${n.rank + 1}`}</div><ul>${explain(n.rank).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      ${sources(n.key)}`
  }

  // ---- Pointer: drag nodes, pan the background, click to open, right-click a step to do it.
  let drag = null
  const toWorld = (ev) => { const r = svg.getBoundingClientRect(); return { x: (ev.clientX - r.left - view.x) / view.k, y: (ev.clientY - r.top - view.y) / view.k } }
  svg.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return
    const t = targetOf(ev)
    svg.setPointerCapture(ev.pointerId)
    drag = t?.node ? { node: byId.get(t.node), sx: ev.clientX, sy: ev.clientY, moved: false }
      : { pan: true, edge: t?.edge, sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, moved: false }
  })
  svg.addEventListener('pointermove', (ev) => {
    if (!drag) { const t = targetOf(ev); highlight(t ?? selected); svg.classList.toggle('pointing', !!t); return }
    if (Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) > 4) drag.moved = true
    if (!drag.moved) return
    if (drag.pan) { view = { ...view, x: drag.vx + ev.clientX - drag.sx, y: drag.vy + ev.clientY - drag.sy }; applyView(); return }
    const p = toWorld(ev)
    drag.node.x = p.x; drag.node.y = p.y; drag.node.pinned = true
    step(0.3); draw()
  })
  svg.addEventListener('pointerup', () => {
    const d = drag
    drag = null
    if (!d) return
    if (d.moved) { if (d.node) settle(); return }
    if (d.node) openPanel({ node: d.node.id })
    else if (d.edge) openPanel({ edge: d.edge })
    else closePanel()
  })
  svg.addEventListener('contextmenu', (ev) => {
    const t = targetOf(ev)
    if (!t?.node) return
    ev.preventDefault()
    const n = byId.get(t.node)
    if (n.group === 'step' && !n.done && n.rank !== undefined) onFocus(n.item.id)
    else openPanel(t)
  })
  svg.addEventListener('keydown', (ev) => {
    const g0 = ev.target.closest?.('.mnode')
    if (g0 && ev.key === 'Enter') openPanel({ node: g0.dataset.id })
    if (ev.key === 'Escape') closePanel()
  })
  svg.addEventListener('pointerleave', () => { if (!drag) highlight(selected) })
  function settle(frames = 40) {
    let f = 0
    const tick = () => { step(0.25); draw(); if (++f < frames) requestAnimationFrame(tick); else save() }
    requestAnimationFrame(tick)
  }

  // ---- Toolbar
  // Re-arranging starts from scratch, so drag pins are dropped and the column force follows the mode.
  const tools = el.parentElement.querySelector('.maptools')
  const relayout = () => { step = simulate(g, { pos: new Map() }, saved.layout, 400); draw(); save(); fit() }
  tools?.querySelectorAll('[data-layout]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.layout === saved.layout))
    b.onclick = () => {
      saved.layout = b.dataset.layout
      tools.querySelectorAll('[data-layout]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
      relayout()
    }
  })
  tools?.querySelector('[data-mapfit]')?.addEventListener('click', fit)
  tools?.querySelector('[data-mapreset]')?.addEventListener('click', relayout)

  draw()
  save()
  if (saved.view && !fresh) applyView(); else fit()
}

function hexagon(r) {
  return Array.from({ length: 6 }, (_, k) => {
    const t = (Math.PI / 3) * k + Math.PI / 6
    return `${k ? 'L' : 'M'}${(r * Math.cos(t)).toFixed(1)},${(r * Math.sin(t)).toFixed(1)}`
  }).join('') + 'Z'
}
