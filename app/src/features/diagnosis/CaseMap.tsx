import { Anchor, Badge, Box, Button, Group, ScrollArea, Stack, Text, UnstyledButton } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { useMemo, useState } from 'react'
import { FACTOR, evidenceEffect, stageAction, type Action, type Hypothesis, type Symptom } from './engine.mjs'
import { kindOf, mins, pct, scopeLabel } from './format'
import { Sources } from './SourceList'
import type { CaseView } from './useCase'
import classes from './CaseMap.module.css'

// Layered map (Sugiyama-style, layers known in advance): what we've seen and the tests on the left,
// causes in the middle (grouped by the immediate cause they act through, likeliest first), fixes on
// the right. Left and right nodes sit level with the causes they link to (barycentre), which keeps
// crossings down; unlikely causes are folded away; hovering a node fades everything else.

// Column width and gap follow the space available; wide columns fit labels on one line, so the
// boxes (and the whole map) get shorter.
function sizing(avail: number) {
  const gap = Math.round(Math.min(150, Math.max(70, avail * 0.07)))
  const col = Math.round(Math.min(440, Math.max(220, (avail - 2 * gap - 8) / 3)))
  const nodeH = col >= 330 ? 42 : 52
  return { gap, colW: { left: col, mid: col, right: col }, nodeH, row: nodeH + 8, oneLine: col >= 330 }
}
const GROUP_HEAD = 24
const STRONG = 1.6 // likelihood ratio that counts as a link (and 1/1.6 the other way)

type Side = 'left' | 'mid' | 'right'
type MapNode = {
  key: string
  side: Side
  kind: 'symptom' | 'test' | 'cause' | 'fix'
  label: string
  y: number
  item: Symptom | Action | Hypothesis
}
type Edge = { from: string; to: string; sign: 1 | -1 | 0; strength: number; dashed?: boolean }

export function CaseMap({ view, onOpenStep }: { view: CaseView; onOpenStep: (id: string) => void }) {
  const { model, st, ranked } = view
  const [showAll, setShowAll] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const { ref: frame, width: avail } = useElementSize()
  const { gap: GAP, colW: COL_W, nodeH: NODE_H } = sizing(avail || 1000)
  const oneLine: boolean = sizing(avail || 1000).oneLine === true

  const layout = useMemo(() => {
    const ROW = sizing(oneLine ? 2000 : 0).row
    // Causes: shown if likely enough (or all), grouped by mechanism, groups by their likeliest cause.
    const order = model.hyps.map((_, i) => i).sort((a, b) => st.belief[b] - st.belief[a])
    const visible = new Set(showAll ? order : order.filter((i, k) => k < 8 && (st.belief[i] >= 0.01 || k < 3)))
    const hidden = model.hyps.length - visible.size
    const groups = new Map<string, number[]>()
    for (const i of order) {
      if (!visible.has(i)) continue
      const g = model.hyps[i].via ?? `solo:${i}`
      groups.set(g, [...(groups.get(g) ?? []), i])
    }
    const causeY = new Map<number, number>()
    const groupBoxes: { id: string; label: string; top: number; bottom: number }[] = []
    let y = 0
    for (const [g, members] of groups) {
      const mech = g.startsWith('solo:') ? null : model.mechanisms.get(g)
      const top = y
      if (mech) y += GROUP_HEAD
      for (const i of members) {
        causeY.set(i, y)
        y += ROW
      }
      if (mech) {
        groupBoxes.push({ id: g, label: mech.short ?? mech.label, top, bottom: y - 4 })
        y += 8
      }
    }
    const midHeight = y

    // Edges with strength (log likelihood ratio) and direction.
    const edges: Edge[] = []
    const done = new Map(st.trace.map((t) => [t.action.id, t.evidence.outcome]))
    const ratioEdge = (from: string, i: number, ratio: number, known: boolean): Edge | null => {
      if (!visible.has(i) || !(ratio >= STRONG || ratio <= 1 / STRONG)) return null
      return { from, to: `h:${model.hyps[i].id}`, sign: known ? (ratio > 1 ? 1 : -1) : 0, strength: Math.min(3, Math.abs(Math.log(Math.max(ratio, 1e-3)))) }
    }
    // Background facts → causes (factors); case observations → the causes their result moved.
    // Observations recorded as a step's result are shown on that step, not as boxes of their own.
    const asResult = new Set((model.spec.evidence ?? []).filter((e) => e.symptom && model.aIndex.has(e.action)).map((e) => e.symptom!))
    const symptoms = [...model.symptoms.values()].filter((s) => !(s.scope === 'case' && asResult.has(s.id)))
    model.hyps.forEach((h, i) => {
      for (const f of h.factors ?? []) {
        if (!model.symptoms.has(f.symptom) || !visible.has(i)) continue
        const m = FACTOR[f.effect] ?? 1
        edges.push({ from: `s:${f.symptom}`, to: `h:${h.id}`, sign: m > 1 ? 1 : -1, strength: Math.abs(Math.log(m)) })
      }
    })
    for (const e of model.spec.evidence ?? []) {
      if (!e.symptom || !model.symptoms.has(e.symptom) || asResult.has(e.symptom)) continue
      const a = model.actions[model.aIndex.get(e.action)!]
      if (!a?.outcomes.some((o) => o.id === e.outcome)) continue
      evidenceEffect(model, a, e.outcome).forEach((x, i) => {
        const edge = ratioEdge(`s:${e.symptom}`, i, x.ratio, true)
        if (edge) edges.push(edge)
      })
    }
    // Tests → causes they tell apart (signed once the result is in).
    const tests = model.actions.filter((a) => a.kind === 'test')
    for (const a of tests) {
      const outcome = done.get(a.id)
      if (outcome && a.outcomes.some((o) => o.id === outcome)) {
        evidenceEffect(model, a, outcome).forEach((x, i) => {
          const edge = ratioEdge(`a:${a.id}`, i, x.ratio, true)
          if (edge) edges.push(edge)
        })
      } else {
        const best = model.hyps.map(() => 1)
        for (const o of a.outcomes) evidenceEffect(model, a, o.id).forEach((x, i) => {
          if (Math.abs(Math.log(x.ratio)) > Math.abs(Math.log(best[i]))) best[i] = x.ratio
        })
        best.forEach((r, i) => {
          const edge = ratioEdge(`a:${a.id}`, i, r, false)
          if (edge) edges.push(edge)
        })
      }
    }
    // Causes → fixes that work under them (dashed: only for now, a stopgap).
    const fixes = model.actions.filter((a) => a.kind === 'fix' && !a.final).map((a) => stageAction(model, st, a.id) ?? a)
    for (const a of fixes) {
      a.r?.forEach((r, i) => {
        if (r < 0.15 || !visible.has(i)) return
        edges.push({ from: `h:${model.hyps[i].id}`, to: `a:${a.id}`, sign: 0, strength: 0.4 + r * 2, dashed: (a.cure?.[i] ?? r) < 0.15 })
      })
    }

    // Left and right columns: each node level with the causes it links to, then pushed apart.
    const causeCenter = (key: string) => {
      const i = model.hIndex.get(key.slice(2))
      return i === undefined ? undefined : causeY.get(i)
    }
    const place = (keys: { key: string; node: Omit<MapNode, 'y'> }[], side: 'left' | 'right') => {
      const withBary = keys.map(({ key, node }) => {
        const linked = edges.filter((e) => (side === 'left' ? e.from === key : e.to === key)).map((e) => ({ y: causeCenter(side === 'left' ? e.to : e.from), w: e.strength }))
          .filter((x): x is { y: number; w: number } => x.y !== undefined)
        const w = linked.reduce((s, x) => s + x.w, 0)
        return { node, bary: w ? linked.reduce((s, x) => s + x.y * x.w, 0) / w : Infinity }
      })
      withBary.sort((a, b) => a.bary - b.bary)
      // Runs of nodes that would overlap are merged and centred on where their members want to be
      // (least squares), so a crowded spot spreads up and down instead of only downwards.
      type Run = { items: typeof withBary; top: number }
      const runs: Run[] = []
      const linked = withBary.filter((x) => Number.isFinite(x.bary))
      for (const it of linked) {
        runs.push({ items: [it], top: it.bary })
        while (runs.length > 1) {
          const b = runs[runs.length - 1]
          const a = runs[runs.length - 2]
          if (a.top + a.items.length * ROW <= b.top) break
          const items = [...a.items, ...b.items]
          runs.splice(-2, 2, { items, top: items.reduce((t, x, k) => t + x.bary - k * ROW, 0) / items.length })
        }
      }
      const placed: MapNode[] = []
      let next = 0
      for (const r of runs) {
        let yy = Math.max(r.top, next)
        for (const { node } of r.items) {
          placed.push({ ...node, y: yy })
          yy += ROW
        }
        next = yy
      }
      for (const { node } of withBary.filter((x) => !Number.isFinite(x.bary))) {
        placed.push({ ...node, y: next })
        next += ROW
      }
      return placed
    }
    const left = place(
      [
        ...symptoms.map((s) => ({ key: `s:${s.id}`, node: { key: `s:${s.id}`, side: 'left' as const, kind: 'symptom' as const, label: s.text, item: s } })),
        ...tests.map((a) => ({ key: `a:${a.id}`, node: { key: `a:${a.id}`, side: 'left' as const, kind: 'test' as const, label: a.label, item: a } })),
      ],
      'left',
    )
    const right = place(
      fixes.map((a) => ({ key: `a:${a.id}`, node: { key: `a:${a.id}`, side: 'right' as const, kind: 'fix' as const, label: a.label, item: a } })),
      'right',
    )
    const mid: MapNode[] = [...causeY].map(([i, yy]) => ({ key: `h:${model.hyps[i].id}`, side: 'mid', kind: 'cause', label: model.hyps[i].label, y: yy, item: model.hyps[i] }))
    const nodes = [...left, ...mid, ...right]
    const height = Math.max(midHeight, ...nodes.map((n) => n.y + ROW)) + 8
    return { nodes, edges, groupBoxes, height, hidden, done }
  }, [model, st, showAll, oneLine])

  const x = { left: 0, mid: COL_W.left + GAP, right: COL_W.left + GAP + COL_W.mid + GAP }
  const width = x.right + COL_W.right
  const byKey = new Map(layout.nodes.map((n) => [n.key, n]))
  const focus = hover ?? selected
  const near = new Set<string>()
  if (focus) {
    near.add(focus)
    for (const e of layout.edges) if (e.from === focus || e.to === focus) near.add(e.from).add(e.to)
  }
  const suggested = ranked[0]?.action.id
  const selectedNode = selected ? byKey.get(selected) : null

  return (
    <Group align="flex-start" gap="md" wrap="nowrap" h="100%">
      <ScrollArea ref={frame} style={{ flex: 1 }} h="100%" type="auto">
        <Group gap="lg" mb="sm" wrap="wrap">
          <Text size="xs" c="dimmed">Hover to focus, click for details.</Text>
          <Legend />
          {layout.hidden > 0 || showAll ? (
            <Anchor component="button" size="sm" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Hide unlikely causes' : `+${layout.hidden} less likely cause${layout.hidden > 1 ? 's' : ''}`}
            </Anchor>
          ) : null}
        </Group>
        <Group gap={0} mb={6} wrap="nowrap" style={{ width }}>
          <Text size="xs" fw={700} tt="uppercase" c="dimmed" w={x.mid}>Seen and tests</Text>
          <Text size="xs" fw={700} tt="uppercase" c="dimmed" w={x.right - x.mid}>{st.stage === 2 ? 'Underlying causes' : 'Causes'}</Text>
          <Text size="xs" fw={700} tt="uppercase" c="dimmed">Fixes</Text>
        </Group>
        <Box className={classes.canvas} style={{ width, height: layout.height }} onMouseLeave={() => setHover(null)}>
          {layout.groupBoxes.map((g) => (
            <Box key={g.id} className={classes.group} style={{ left: x.mid - 10, top: g.top, width: COL_W.mid + 20, height: g.bottom - g.top + 6 }}>
              <Text size="xs" fw={600} c="yellow" className={classes.groupLabel} truncate>Acts through: {g.label}</Text>
            </Box>
          ))}
          <svg className={classes.edges} width={width} height={layout.height} aria-hidden>
            {layout.edges.map((e, k) => {
              const a = byKey.get(e.from)
              const b = byKey.get(e.to)
              if (!a || !b) return null
              const x1 = x[a.side] + COL_W[a.side]
              const x2 = x[b.side]
              const y1 = a.y + NODE_H / 2
              const y2 = b.y + NODE_H / 2
              const on = !focus || (near.has(e.from) && near.has(e.to) && (e.from === focus || e.to === focus))
              const color = e.sign > 0 ? 'var(--mantine-color-teal-5)' : e.sign < 0 ? 'var(--mantine-color-red-5)' : 'var(--mantine-color-gray-5)'
              return (
                <path
                  key={k}
                  d={`M${x1},${y1} C${x1 + GAP / 2},${y1} ${x2 - GAP / 2},${y2} ${x2},${y2}`}
                  stroke={color}
                  strokeWidth={0.8 + e.strength * 0.9}
                  strokeDasharray={e.dashed ? '5 4' : undefined}
                  fill="none"
                  opacity={on ? (focus ? 0.95 : 0.4) : 0.05}
                />
              )
            })}
          </svg>
          {layout.nodes.map((n) => {
            const i = n.kind === 'cause' ? model.hIndex.get((n.item as Hypothesis).id)! : -1
            const a = n.kind === 'test' || n.kind === 'fix' ? (n.item as Action) : null
            const result = a ? layout.done.get(a.id) : undefined
            const resultLabel = a && result ? (a.outcomes.find((o) => o.id === result)?.label ?? result) : null
            return (
              <UnstyledButton
                key={n.key}
                className={classes.node}
                data-kind={n.kind}
                data-dim={(focus && !near.has(n.key)) || undefined}
                data-selected={selected === n.key || undefined}
                data-suggested={(a && a.id === suggested) || undefined}
                data-done={!!result || undefined}
                style={{ left: x[n.side], top: n.y, width: COL_W[n.side], height: NODE_H }}
                onMouseEnter={() => setHover(n.key)}
                onFocus={() => setHover(n.key)}
                onBlur={() => setHover(null)}
                onClick={() => setSelected(selected === n.key ? null : n.key)}
                title={n.label}
              >
                <Text size="xs" lh={1.25} className={classes.label} data-oneline={oneLine || undefined}>
                  {a && <b>{n.kind === 'test' ? 'Test: ' : ''}</b>}
                  {n.label}
                </Text>
                {n.kind === 'cause' && (
                  <Box className={classes.prob}>
                    <Box className={classes.probFill} style={{ width: `${st.belief[i] * 100}%` }} />
                    <Text size="xs" fw={600} className={classes.probText}>{pct(st.belief[i])}</Text>
                  </Box>
                )}
                {n.kind === 'symptom' && <Text size="xs" c="dimmed" lh={1.1} truncate>{scopeLabel((n.item as Symptom).scope, model.spec)}</Text>}
                {a && (
                  <Text size="xs" c="dimmed" lh={1.1} truncate>
                    {resultLabel ? `✓ ${resultLabel}` : `${mins(a.cost)}${a.id === suggested ? ' · suggested' : ''}`}
                    {a.stopgap ? ' · stopgap' : ''}
                    {a.parts.length ? (a.euros ? ` · €${a.euros}` : ' · part on hand') : ''}
                  </Text>
                )}
              </UnstyledButton>
            )
          })}
        </Box>
      </ScrollArea>
      {selectedNode && (
        <Box className={classes.panel}>
          <NodePanel view={view} node={selectedNode} result={selectedNode.kind !== 'cause' && selectedNode.kind !== 'symptom' ? layout.done.get((selectedNode.item as Action).id) : undefined} onOpenStep={onOpenStep} onClose={() => setSelected(null)} />
        </Box>
      )}
    </Group>
  )
}

function Legend() {
  const line = (color: string, dashed?: boolean) => (
    <svg width={26} height={8} aria-hidden>
      <path d="M1,4 H25" stroke={color} strokeWidth={2} strokeDasharray={dashed ? '4 3' : undefined} />
    </svg>
  )
  return (
    <Group gap="md">
      <Group gap={4}>{line('var(--mantine-color-teal-5)')}<Text size="xs" c="dimmed">points to it</Text></Group>
      <Group gap={4}>{line('var(--mantine-color-red-5)')}<Text size="xs" c="dimmed">points away</Text></Group>
      <Group gap={4}>{line('var(--mantine-color-gray-5)')}<Text size="xs" c="dimmed">tells apart / fixes</Text></Group>
      <Group gap={4}>{line('var(--mantine-color-gray-5)', true)}<Text size="xs" c="dimmed">stopgap only</Text></Group>
    </Group>
  )
}

function NodePanel({ view, node, result, onOpenStep, onClose }: { view: CaseView; node: MapNode; result?: string; onOpenStep: (id: string) => void; onClose: () => void }) {
  const { model, st } = view
  let body: React.ReactNode
  if (node.kind === 'cause') {
    const h = node.item as Hypothesis
    const i = model.hIndex.get(h.id)!
    const mech = h.via ? model.mechanisms.get(h.via) : null
    body = (
      <>
        <Badge variant="light">Cause</Badge>
        <Text fw={600} mt={6}>{h.label}</Text>
        <Text size="sm" c="dimmed">{pct(st.belief[i])} likely now · starts at {pct(model.prior[i])} (“{h.prior}”)</Text>
        {h.why && <Text size="sm" mt="xs">{h.why}</Text>}
        {mech && <Text size="sm" mt="xs" c="dimmed">Acts through: {mech.label}. Clearing that is a stopgap; removing this cause is the cure.</Text>}
        <Sources model={model} itemKey={`cause:${h.id}`} />
      </>
    )
  } else if (node.kind === 'symptom') {
    const s = node.item as Symptom
    body = (
      <>
        <Badge variant="light" color="gray">{s.scope === 'case' ? 'Seen in this case' : 'Background fact'}</Badge>
        <Text mt={6}>{s.text}</Text>
        <Text size="sm" c="dimmed">{scopeLabel(s.scope, model.spec)}{s.origin === 'web' ? ' · from the web' : ''}</Text>
        <Sources model={model} itemKey={`symptom:${s.id}`} />
      </>
    )
  } else {
    const a = node.item as Action
    const outcome = result ? a.outcomes.find((o) => o.id === result)?.label ?? result : null
    body = (
      <>
        <Badge variant="light" color={a.kind === 'test' ? 'blue' : 'teal'}>{kindOf(a)}{a.stopgap ? ' (stopgap)' : ''}</Badge>
        <Text fw={600} mt={6}>{a.label}</Text>
        <Text size="sm" c="dimmed">{mins(a.cost)} effort{a.parts.length ? ` · needs a part` : ''}</Text>
        {outcome && <Text size="sm" mt="xs">Done: <b>{outcome}</b></Text>}
        {(model.spec.evidence ?? [])
          .filter((e) => e.action === a.id && e.symptom && model.symptoms.has(e.symptom))
          .map((e) => (
            <Text key={e.symptom} size="sm" c="dimmed">Seen: {model.symptoms.get(e.symptom!)!.text}</Text>
          ))}
        {a.howto && <Text size="sm" mt="xs">{a.howto}</Text>}
        <Sources model={model} itemKey={`step:${a.id}`} />
        {!outcome && (
          <Button mt="md" h={40} onClick={() => onOpenStep(a.id)}>
            Do this step
          </Button>
        )}
      </>
    )
  }
  return (
    <Stack gap={0}>
      <Group justify="flex-end">
        <Anchor component="button" size="sm" onClick={onClose}>Close</Anchor>
      </Group>
      {body}
    </Stack>
  )
}
