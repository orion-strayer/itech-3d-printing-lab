// node --test   (from this folder)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, fixPlanCost, fixPlanSteps, orderAhead, partsText, planCost, planTree, rank, replay, update, VERIFY_ID } from './engine.mjs'
import { compare } from './simulate.mjs'

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`)
const sum = (xs) => xs.reduce((a, b) => a + b, 0)

// Two causes, equally common; one test that tells them apart 75% / 10%.
const tiny = {
  hypotheses: [
    { id: 'a', label: 'A', prior: 'common' },
    { id: 'b', label: 'B', prior: 'common' },
    { id: 'other', label: 'Other', prior: 'very rare' },
  ],
  actions: [
    {
      id: 't', kind: 'test', label: 'T', minutes: 1,
      outcomes: [{ id: 'pos', label: '+' }, { id: 'neg', label: '-' }],
      expect: { a: { pos: 'usually', neg: 'sometimes' }, b: { pos: 'rarely', neg: 'almost always' } },
    },
    { id: 'fa', kind: 'fix', label: 'Fix A', minutes: 10, resolves: { a: 'almost surely' } },
    { id: 'fb', kind: 'fix', label: 'Fix B', minutes: 10, resolves: { b: 'almost surely' } },
  ],
}

test('turns words into normalised numbers', () => {
  const m = compile(tiny)
  close(sum(m.prior), 1)
  close(m.prior[0], m.prior[1])
  for (const row of m.actions[0].like) close(sum(row), 1)
  assert.equal(m.actions.at(-1).final, true, 'adds a hand-over step when the graph has none')
})

test('Bayes update matches a hand calculation', () => {
  const m = compile(tiny)
  const t = m.actions[0]
  const { belief } = update(m.prior, t, 'pos')
  const [la, lb, lo] = t.like.map((r) => r[0])
  const z = m.prior[0] * la + m.prior[1] * lb + m.prior[2] * lo
  close(belief[0], (m.prior[0] * la) / z)
  close(sum(belief), 1)
})

test('"Unknown cause" predicts nothing unless told to', () => {
  const m = compile(tiny)
  assert.deepEqual(m.actions[0].like[2], [0.5, 0.5])
})

test('unsure and skipped change no probabilities; skipped removes the step', () => {
  const m = compile(tiny)
  const st = replay(m, [{ action: 't', outcome: 'unsure' }])
  assert.deepEqual(st.belief, m.prior)
  assert.ok(!st.used.has('t'), 'unsure leaves the test available')
  const st2 = replay(m, [{ action: 't', outcome: 'skipped' }])
  assert.deepEqual(st2.belief, m.prior)
  assert.ok(st2.used.has('t'))
})

test('a failed fix lowers the causes it would have fixed', () => {
  const m = compile(tiny)
  const st = replay(m, [{ action: 'fa', outcome: 'not_fixed' }])
  assert.ok(st.belief[0] < m.prior[0] / 5)
})

test('case observations cannot change priors (they must be evidence)', () => {
  const bad = {
    symptoms: [{ id: 's', scope: 'case', text: 'x' }],
    hypotheses: [{ id: 'a', label: 'A', prior: 'common', factors: [{ symptom: 's', effect: 'raises' }] }],
    actions: [],
  }
  assert.throws(() => compile(bad), /can't change a prior/)
})

test('reports every problem in a bad graph at once', () => {
  const bad = { hypotheses: [{ id: 'a', label: 'A', prior: 'often' }], actions: [{ id: 'x', kind: 'fix', minutes: 1, resolves: { zz: 'likely' } }] }
  assert.throws(() => compile(bad), (e) => /prior "often"/.test(e.message) && /unknown hypothesis zz/.test(e.message))
})

test('fix-only plan follows the P/cost order, and that order is the cheapest (brute force)', () => {
  // Four causes, one exact fix each, different costs: the classic single-fault result.
  const spec = {
    hypotheses: ['a', 'b', 'c', 'd'].map((id, i) => ({ id, label: id, prior: ['very common', 'common', 'occasional', 'rare'][i] })),
    actions: [
      ...['a', 'b', 'c', 'd'].map((id, i) => ({ id: `f${id}`, kind: 'fix', label: id, minutes: [40, 5, 3, 1][i], resolves: { [id]: 'almost surely' } })),
    ],
  }
  const m = compile(spec)
  const fixes = m.actions.filter((a) => a.kind === 'fix')
  const greedy = fixPlanCost(m.prior, fixes)
  const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])))
  const final = fixes.find((f) => f.final)
  let bestCost = Infinity
  for (const order of perms(fixes.filter((f) => !f.final))) {
    // Fixed order cost: same maths as fixPlanCost but without re-sorting.
    let reach = 1, cost = 0, b = m.prior
    for (const f of order) {
      cost += reach * f.cost
      const p = b.reduce((s, x, i) => s + x * f.r[i], 0)
      reach *= 1 - p
      b = update(b, f, 'not_fixed').belief
    }
    cost += reach * final.cost
    bestCost = Math.min(bestCost, cost)
  }
  close(greedy, bestCost, 1e-6)
})

test('looking further ahead never makes the expected cost worse', () => {
  const spec = JSON.parse(readFileSync(new URL('./cases/prusa2-skipping.json', import.meta.url), 'utf8'))
  const m = compile(spec)
  const st = replay(m, spec.evidence)
  const avail = m.actions.filter((a) => !st.used.has(a.id))
  const c0 = planCost(st.belief, avail, 0)
  const c1 = planCost(st.belief, avail, 1)
  const c2 = planCost(st.belief, avail, 2)
  assert.ok(c1 <= c0 + 1e-9 && c2 <= c1 + 1e-9, `${c0} ${c1} ${c2}`)
})

test('the real Prusa 2 case compiles, and the log moves beliefs toward the PTFE tube', () => {
  const spec = JSON.parse(readFileSync(new URL('./cases/prusa2-skipping.json', import.meta.url), 'utf8'))
  const m = compile(spec)
  const st = replay(m, spec.evidence)
  const p = (id) => st.belief[m.hIndex.get(id)]
  assert.ok(p('h_ptfe') > 0.5, 'PTFE tube is the leading cause after the log')
  assert.ok(p('h_nozzle') < 0.02, 'a new nozzle that changed nothing rules out the nozzle')
  assert.ok(rank(m, st).length > 0)
})

test('the plan tree starts with the suggested step and costs what the planner says', () => {
  const spec = JSON.parse(readFileSync(new URL('./cases/prusa2-skipping.json', import.meta.url), 'utf8'))
  const m = compile(spec)
  const st = replay(m, spec.evidence)
  const avail = m.actions.filter((a) => !st.used.has(a.id))
  for (const depth of [1, 2, 3]) {
    const tree = planTree(m, st.belief, avail, depth)
    assert.equal(tree.action.id, rank(m, st, depth)[0].action.id)
    close(tree.expectedCost, planCost(st.belief, avail, depth), 1e-6)
    // Walk the tree: every result branch's probabilities add up to 1, and it is `depth` steps deep.
    const walk = (n, d) => {
      if (n.type !== 'step' || n.action.final) return d
      close(sum(n.branches.map((b) => b.p)), 1, 1e-6)
      return Math.max(...n.branches.map((b) => walk(b.node, d + 1)), d + 1)
    }
    assert.ok(walk(tree, 0) <= depth)
  }
  close(fixPlanSteps(st.belief, avail.filter((a) => a.kind === 'fix')).cost, fixPlanCost(st.belief, avail.filter((a) => a.kind === 'fix')))
})

test('in simulation the planner beats simple rules of thumb on the real case', () => {
  const spec = JSON.parse(readFileSync(new URL('./cases/prusa2-skipping.json', import.meta.url), 'utf8'))
  // Without the wait for outside help, the comparison is about choosing steps. Clearly better than
  // "most likely cause first" and "cheapest first". Against the classic fixes-only order the gain is
  // small (about 6% over 1000 runs), so 150 runs only rule out "much worse".
  const m = compile({ ...spec, settings: { outsideWaitHours: 0 } })
  const results = Object.fromEntries(compare(m, [], 150).map((r) => [r.name, r.meanCost]))
  const planner = results['Planner, 2 steps ahead']
  assert.ok(planner < results['Most likely cause, its best fix'] * 0.95)
  assert.ok(planner < results['Cheapest step first'] * 0.8)
  assert.ok(planner < results['Fixes only, P(works)/cost'] * 1.05)
  // With the 48 h wait, the hand-overs that no policy avoids (14–20% of runs, about the same for the
  // planner and the fixes-only order over 600 runs) dominate every average, so a 150-run comparison
  // is noise: one extra hand-over moves the average by 20 min. Not tested here.
})

// ---- Sources and explanations --------------------------------------------------------------------
import { citeStatus, htmlToText, quoteIn } from './sources.mjs'
import { explain } from './engine.mjs'

test('quotes match ignoring case, spacing and punctuation, but not partial words or tiny quotes', () => {
  assert.ok(quoteIn('Failure to secure the PTFE tube', 'x. failure  to secure the “PTFE” tube can cause clogging'))
  assert.ok(!quoteIn('to secure the PTFE tub', 'failure to secure the PTFE tube'))
  assert.ok(!quoteIn('tube', 'PTFE tube'), 'too short to count')
  assert.ok(!quoteIn('the nozzle is clogged', 'the nozzle is not clogged'))
})

test('citation status: text sources are checked directly, web pages by the checker result', () => {
  const log = { type: 'log', text: 'changed nozzle (no effect)' }
  assert.equal(citeStatus({ quote: 'changed nozzle (no effect)' }, log), 'checked')
  assert.equal(citeStatus({ quote: 'changed the hotend completely' }, log), 'not_found')
  const web = { type: 'web', url: 'https://example.org' }
  assert.equal(citeStatus({ quote: 'anything at all' }, web), 'unchecked')
  assert.equal(citeStatus({ quote: 'anything at all', check: { status: 'found' } }, web), 'checked')
  assert.equal(citeStatus({ quote: 'anything at all', check: { status: 'not_found' } }, web), 'not_found')
  assert.equal(citeStatus({ quote: 'anything at all' }, undefined), 'not_found')
})

test('page text drops scripts and decodes entities', () => {
  const t = htmlToText('<p>Hot&nbsp;end &amp; nozzle</p><script>var x="secret"</script><li>50 &#176;C</li>')
  assert.ok(t.includes('Hot end & nozzle') && t.includes('50 °C') && !t.includes('secret'))
})

test('bad citations are rejected; unsourced items are listed for review, except "Unknown cause" and hand-over', () => {
  const base = {
    sources: [{ id: 'L1', type: 'log', text: 'skips on the first layer only' }],
    hypotheses: [{ id: 'a', label: 'A', prior: 'common', cites: [{ source: 'L1', quote: 'skips on the first layer' }] }, { id: 'b', label: 'B', prior: 'common' }],
    actions: [{ id: 'f', kind: 'fix', label: 'F', minutes: 5, resolves: { a: 'likely' } }],
  }
  const m = compile(base)
  assert.deepEqual(m.review.map((r) => `${r.kind}:${r.item.id}:${r.status}`), ['cause:b:none', 'step:f:none'])
  assert.equal(m.support.get('cause:a').status, 'checked')
  assert.throws(() => compile({ ...base, actions: [{ id: 'f', kind: 'fix', label: 'F', minutes: 5, cites: [{ source: 'W9', quote: 'some words here' }] }] }), /unknown source W9/)
  const long = Array(40).fill('word').join(' ')
  assert.throws(() => compile({ ...base, actions: [{ id: 'f', kind: 'fix', label: 'F', minutes: 5, cites: [{ source: 'L1', quote: long }] }] }), /1–30 words/)
})

test('the real case has a checked source for every cause and step except the three marked as unsourced', () => {
  const spec = JSON.parse(readFileSync(new URL('./cases/prusa2-skipping.json', import.meta.url), 'utf8'))
  const m = compile(spec)
  assert.deepEqual(m.review.map((r) => r.item.id).sort(), ['f_motor', 'h_motor', 't_push'])
})

test('explanations come from the numbers and name the runner-up', () => {
  const spec = JSON.parse(readFileSync(new URL('./cases/prusa2-skipping.json', import.meta.url), 'utf8'))
  const m = compile(spec)
  const st = replay(m, spec.evidence)
  const ranked = rank(m, st, 1)
  const why = explain(m, st, ranked, 0)
  assert.ok(why.some((s) => s.includes(ranked[1].action.label)), why.join(' / '))
  assert.ok(why.some((s) => s.startsWith('Effort')))
  const other = explain(m, st, ranked, 2)
  assert.ok(other.some((s) => s.includes('the suggested step')), other.join(' / ')) // "more than" or "about as good as"
})

test('a step can have only one result in the evidence', () => {
  const spec = { hypotheses: [{ id: 'a', label: 'A', prior: 'common' }], actions: [{ id: 'f', kind: 'fix', label: 'F', minutes: 5, resolves: { a: 'likely' } }],
    evidence: [{ action: 'f', outcome: 'not_fixed' }, { action: 'f', outcome: 'not_fixed' }] }
  assert.throws(() => compile(spec), /f is listed more than once/)
})

test('absence of evidence and printer status are dropped: not shown, not counted', () => {
  const base = (sym) => ({ symptoms: [sym], hypotheses: [{ id: 'a', label: 'A', prior: 'common', factors: [{ symptom: 'x', effect: 'strongly lowers' }] }, { id: 'b', label: 'B', prior: 'common' }],
    actions: [{ id: 'f', kind: 'fix', label: 'F', minutes: 5, resolves: { a: 'likely' } }] })
  for (const flag of ['absence', 'status']) {
    const m = compile(base({ id: 'x', scope: 'lab', [flag]: true, text: 'Nothing logged' }))
    assert.equal(m.symptoms.has('x'), false)
    assert.equal(m.prior[0], m.prior[1]) // the factor did nothing
  }
  const m = compile(base({ id: 'x', scope: 'model', text: 'Known fault on this model' }))
  assert.ok(m.prior[0] < m.prior[1])
})

test('part steps: parts list, cost from their euros, order ahead when likely', () => {
  const m = compile({
    hypotheses: [{ id: 'a', label: 'A', prior: 'common' }, { id: 'b', label: 'B', prior: 'rare' }],
    actions: [
      { id: 'fa', kind: 'fix', label: 'Replace A', minutes: 10, parts: [{ name: 'Part A', euros: 4, days: 3 }], resolves: { a: 'almost surely' } },
      { id: 'fb', kind: 'fix', label: 'Replace B', minutes: 10, parts: [{ name: 'Part B', euros: 4, days: 3 }], resolves: { b: 'almost surely' } },
      { id: 'fs', kind: 'fix', label: 'Spare A', minutes: 10, parts: [{ name: 'Spare', euros: 4, days: 0 }], resolves: { a: 'likely' } },
    ],
  })
  const fa = m.actions[m.aIndex.get('fa')]
  assert.equal(fa.euros, 4)
  assert.equal(fa.cost, 10 + 4 * 4) // €4 at 4 min per euro (€15 an hour)
  const st = replay(m, [])
  assert.deepEqual(orderAhead(m, st).map((x) => x.action.id), ['fa']) // B is unlikely; the spare is in stock
  assert.match(partsText(fa), /Part A \(€4, ~3 days\)/)
})

test('a stopgap that works opens stage 2 for the underlying cause; a cure closes it', () => {
  const spec = {
    mechanisms: [{ id: 'm_clog', label: 'Clog' }],
    hypotheses: [
      { id: 'gap', label: 'PTFE gap', prior: 'common', via: 'm_clog' },
      { id: 'oneoff', label: 'One-off clog', prior: 'common', via: 'm_clog' },
    ],
    actions: [
      { id: 'pull', kind: 'fix', label: 'Cold pull', minutes: 20, resolves: { oneoff: 'likely' }, for_now: { gap: 'likely' } },
      { id: 'look', kind: 'test', label: 'Inspect the PTFE tube', minutes: 30, after_stopgap: true, outcomes: [{ id: 'gap', label: 'Gap' }, { id: 'ok', label: 'Fine' }], expect: { gap: { gap: 'usually', ok: 'rarely' }, oneoff: { gap: 'rarely', ok: 'usually' } } },
      { id: 'air', kind: 'test', label: 'Extrude in air', minutes: 3, outcomes: [{ id: 'skips', label: 'Skips' }, { id: 'fine', label: 'Fine' }], expect: { default: { skips: 'about half', fine: 'about half' } } },
      { id: 'tube', kind: 'fix', label: 'Secure the PTFE tube', minutes: 35, resolves: { gap: 'almost surely' } },
    ],
  }
  const m = compile(spec)
  const pull = m.actions[m.aIndex.get('pull')]
  assert.equal(pull.stopgap, true)
  assert.equal(m.actions[m.aIndex.get('tube')].stopgap, false)
  // Stage 2 offers only the tests that still make sense, the cures, and "watch".
  assert.deepEqual(m.stage2.actions.map((a) => a.id).sort(), ['look', 'pull', 'tube', 'watch'])

  const st = replay(m, [{ action: 'pull', outcome: 'fixed' }])
  assert.equal(st.stage, 2)
  assert.equal(st.solved, null)
  assert.equal(st.stopgap, 'pull')
  assert.ok(st.belief[m.hIndex.get('gap')] > 0.99) // a one-off clog would be gone for good
  assert.ok(Math.abs(st.pOpen - 0.5) < 0.01) // gap: works 0.7, cured 0 → open; one-off: works 0.7 cured 0.7
  assert.ok(!rank(m, st).some((r) => r.action.id === 'air'))
  const done = replay(m, [{ action: 'pull', outcome: 'fixed' }, { action: 'tube', outcome: 'fixed' }])
  assert.equal(done.solved, 'tube')
  const watching = replay(m, [{ action: 'pull', outcome: 'fixed' }, { action: 'watch', outcome: 'fixed' }])
  assert.equal(watching.solved, 'watch')
})

test('a stopgap that most likely cured it closes the case', () => {
  const m = compile({
    hypotheses: [{ id: 'gap', label: 'Gap', prior: 'rare' }, { id: 'oneoff', label: 'One-off', prior: 'very common' }],
    actions: [{ id: 'pull', kind: 'fix', label: 'Cold pull', minutes: 20, resolves: { oneoff: 'likely' }, for_now: { gap: 'maybe' } }],
  })
  const st = replay(m, [{ action: 'pull', outcome: 'fixed' }])
  assert.equal(st.solved, 'pull')
  assert.ok(st.pOpen < 0.15)
})

test('printer Down: a fix is judged directly, then one Benchy; a failed Benchy means the fix failed', () => {
  const spec = {
    case: { printer_status: 'down' },
    hypotheses: [{ id: 'a', label: 'A', prior: 'common' }, { id: 'b', label: 'B', prior: 'common' }],
    actions: [
      { id: 'f', kind: 'fix', label: 'F', minutes: 10, parts: [{ name: 'P', euros: 4, days: 3, in_stock: true }], resolves: { a: 'likely' } },
      { id: 'g', kind: 'fix', label: 'G', minutes: 30, resolves: { b: 'likely' } },
      { id: 't', kind: 'test', label: 'T', minutes: 5, outcomes: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }], expect: { default: { x: 'usually', y: 'rarely' } } },
    ],
  }
  const m = compile(spec)
  const f = m.actions[m.aIndex.get('f')]
  assert.equal(f.cost, 10) // the part is on hand: no euros; the Benchy is not in the step's cost
  assert.equal(f.outcomes[0].label, 'Problem gone')
  assert.match(partsText(f), /on hand/)
  assert.deepEqual(orderAhead(m, replay(m, [])), [])

  // The Benchy adds the same to every path: the totals include it, the order doesn't change.
  const plain = compile({ ...spec, case: { printer_status: 'degraded' } })
  const withPrint = rank(m, replay(m, []))
  const without = rank(plain, replay(plain, []))
  assert.deepEqual(withPrint.map((r) => r.action.id), without.map((r) => r.action.id))
  assert.ok(Math.abs(withPrint[0].expectedCost - without[0].expectedCost - 60) < 1e-9)

  // "Problem gone" → the only step is the test print; the case isn't solved yet.
  const waiting = replay(m, [{ action: 'f', outcome: 'fixed' }])
  assert.equal(waiting.solved, null)
  assert.equal(waiting.verifying, 'f')
  assert.deepEqual(rank(m, waiting).map((r) => r.action.id), [VERIFY_ID])
  // Printed fine → solved by the fix.
  assert.equal(replay(m, [{ action: 'f', outcome: 'fixed' }, { action: VERIFY_ID, outcome: 'fine' }]).solved, 'f')
  // Failed → as if the fix had failed: A goes down, the fix is used, the search goes on.
  const failed = replay(m, [{ action: 'f', outcome: 'fixed' }, { action: VERIFY_ID, outcome: 'failed' }])
  assert.equal(failed.solved, null)
  assert.equal(failed.verifying, null)
  assert.ok(failed.belief[0] < 0.5)
  assert.ok(failed.used.has('f'))
  assert.deepEqual(failed.belief, replay(m, [{ action: 'f', outcome: 'not_fixed' }]).belief)
  // Not Down: no test print.
  assert.equal(replay(plain, [{ action: 'f', outcome: 'fixed' }]).solved, 'f')
})

test('outside help waits 48 h, so it comes last while other steps still have a fair chance', () => {
  const m = compile({
    hypotheses: [{ id: 'a', label: 'A', prior: 'common' }, { id: 'b', label: 'B', prior: 'rare' }],
    actions: [{ id: 'f', kind: 'fix', label: 'Replace part', minutes: 60, euros: 10, risk: 'medium', resolves: { a: 'likely' } }],
  })
  const help = m.actions.find((a) => a.final)
  assert.equal(help.cost, 60 + 48 * 60)
  assert.equal(rank(m, replay(m, []))[0].action.id, 'f')
  assert.equal(compile({ ...m.spec, settings: { outsideWaitHours: 0 } }).actions.find((a) => a.final).cost, 60)
})
