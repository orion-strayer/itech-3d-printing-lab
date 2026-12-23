// Simulate many troubleshooting runs on a case graph and compare ways of choosing the next step.
// Each run draws a "true" cause from the current beliefs, then answers tests and fixes as that cause
// would (using the graph's own probabilities). So this measures the planner, assuming the graph is
// right; it says nothing about whether the graph itself is right. Replaying real resolved cases does that.
//
//   node simulate.mjs [cases/<file>.json] [runs]
import { readFileSync } from 'node:fs'
import { compile, pWorks, rank, replay, update } from './engine.mjs'

export const POLICIES = {
  'Planner, 2 steps ahead': (m, st) => rank(m, st, 2)[0].action,
  'Planner, 1 step ahead': (m, st) => rank(m, st, 1)[0].action,
  'Fixes only, P(works)/cost': (m, st) => best(fixes(m, st), (a) => (a.final ? 1 : pWorks(st.belief, a)) / a.cost),
  'Most likely cause, its best fix': (m, st) => {
    const top = st.belief.indexOf(Math.max(...st.belief))
    return best(fixes(m, st), (a) => (a.final ? 0.01 : a.r[top]))
  },
  'Cheapest step first': (m, st) => best(available(m, st).filter((a) => !a.final), (a) => -a.cost) ?? m.actions.find((a) => a.final),
}

const available = (m, st) => m.actions.filter((a) => !st.used.has(a.id))
const fixes = (m, st) => available(m, st).filter((a) => a.kind === 'fix')
function best(list, score) {
  let out = null
  let s = -Infinity
  for (const a of list) if (score(a) > s) { s = score(a); out = a }
  return out
}

function draw(ps, rnd) {
  let u = rnd()
  for (let i = 0; i < ps.length; i++) { u -= ps[i]; if (u <= 0) return i }
  return ps.length - 1
}

// Small seeded random generator so runs are repeatable.
export function rng(seed = 1) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

export function runOnce(m, startEvidence, policy, rnd) {
  const st0 = replay(m, startEvidence)
  const truth = draw(st0.belief, rnd)
  const st = { belief: st0.belief, used: new Set(st0.used) }
  let cost = 0
  for (let step = 1; step <= 40; step++) {
    const a = policy(m, st)
    cost += a.cost
    st.used.add(a.id)
    if (a.final) return { cost, steps: step, escalated: true, found: false }
    let outcome
    if (a.kind === 'fix') outcome = rnd() < a.r[truth] ? 'fixed' : 'not_fixed'
    else outcome = a.outcomes[draw(a.like[truth], rnd)].id
    if (a.kind === 'fix' && outcome === 'fixed') return { cost, steps: step, escalated: false, found: true }
    st.belief = update(st.belief, a, outcome).belief
  }
  return { cost, steps: 40, escalated: true, found: false }
}

export function compare(m, startEvidence, runs = 500, seed = 7) {
  return Object.entries(POLICIES).map(([name, policy]) => {
    const rnd = rng(seed)
    let cost = 0, steps = 0, escalated = 0
    for (let i = 0; i < runs; i++) {
      const r = runOnce(m, startEvidence, policy, rnd)
      cost += r.cost; steps += r.steps; escalated += r.escalated ? 1 : 0
    }
    return { name, meanCost: cost / runs, meanSteps: steps / runs, escalated: escalated / runs }
  })
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1].replace(/\\/g, '/').replace(/^(?=[A-Za-z]:)/, '/')}`) {
  const file = process.argv[2] ?? new URL('./cases/prusa2-skipping.json', import.meta.url)
  const runs = Number(process.argv[3] ?? 500)
  const spec = JSON.parse(readFileSync(file, 'utf8'))
  const m = compile(spec)
  for (const [label, evidence] of [['From the start (no log)', []], ['From the current log', spec.evidence ?? []]]) {
    console.log(`\n${spec.case?.title ?? 'Case'}: ${label}, ${runs} simulated runs each`)
    console.log('Policy'.padEnd(34) + 'Avg cost (min)'.padStart(15) + 'Avg steps'.padStart(11) + 'Handed over'.padStart(13))
    for (const r of compare(m, evidence, runs)) {
      console.log(r.name.padEnd(34) + r.meanCost.toFixed(1).padStart(15) + r.meanSteps.toFixed(1).padStart(11) + `${(r.escalated * 100).toFixed(0)}%`.padStart(13))
    }
  }
}
