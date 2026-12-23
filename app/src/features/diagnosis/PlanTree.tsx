import { Anchor, Box, Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { planTree, stageActions, type TreeNode } from './engine.mjs'
import { kindOf, mins, pct } from './format'
import { useDiagnosisSettings, type CaseView } from './useCase'
import classes from './Troubleshooter.module.css'

/** The planner's lookahead: best step now; for each result, the best next step; … then fixes in order. */
export function PlanTree({ view, setFocus }: { view: CaseView; setFocus: (id: string) => void }) {
  const [settings, setSettings] = useDiagnosisSettings()
  const depth = settings.depth
  const { model, st } = view
  const tree = st.solved ? null : planTree(model, st.belief, stageActions(model, st).filter((a) => !st.used.has(a.id)), depth)
  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        How the planner looks ahead: the best step now; for each possible result, the best next step; and so on for {depth} step{depth > 1 ? 's' : ''}. After that it
        assumes the fixes are tried in order of chance per minute.
      </Text>
      <SegmentedControl
        value={String(depth)}
        onChange={(v) => setSettings({ ...settings, depth: Number(v) })}
        data={[1, 2, 3].map((d) => ({ value: String(d), label: `${d} step${d > 1 ? 's' : ''} ahead` }))}
      />
      {tree ? <Node n={tree} level={1} stage2={st.stage === 2} setFocus={setFocus} /> : <Text size="sm" c="dimmed">The case is closed.</Text>}
    </Stack>
  )
}

function Node({ n, level, stage2, setFocus }: { n: TreeNode; level: number; stage2: boolean; setFocus: (id: string) => void }) {
  if (n.type === 'done') return <Box className={classes.tnode}><Text size="sm">✓ {stage2 ? 'Cause dealt with' : 'Printer works'}. Case closed.</Text></Box>
  if (n.type === 'fixes') {
    return (
      <Box className={classes.tnode}>
        <Text size="xs" c="dimmed">
          Then fixes in order · ~{mins(n.cost)} expected · leading cause here: {n.leading.hyp.label} {pct(n.leading.p)}
        </Text>
        <Box component="ol" m={0} pl={20}>
          {n.steps.map((s) => (
            <li key={s.action.id}>
              <Text size="sm" span>{s.action.label}</Text>
              <Text size="xs" c="dimmed" span>
                {s.action.final ? '' : ` · works ${pct(s.pWorks)}`}
                {s.reach < 0.995 ? ` · needed ${pct(s.reach)} of the time` : ''}
              </Text>
            </li>
          ))}
        </Box>
      </Box>
    )
  }
  const a = n.action
  const likeliest = Math.max(...n.branches.map((b) => b.p))
  return (
    <>
      <Box className={`${classes.tnode} ${level === 1 ? classes.troot : ''}`}>
        <Text size="xs" c="dimmed">
          Step {level} · {kindOf(a)} · {mins(a.cost)} effort{n.reach < 0.995 ? ` · reached ${pct(n.reach)} of the time` : ''}
        </Text>
        <Anchor component="button" fw={500} size="sm" ta="left" onClick={() => setFocus(a.id)}>
          {a.label}
        </Anchor>
        <Text size="xs" c="dimmed">~{mins(n.expectedCost)} expected from here until {stage2 ? 'the cause is dealt with' : 'the printer works'}</Text>
        {n.alternatives.length > 0 && (
          <details>
            <Text component="summary" size="xs" c="blue" style={{ cursor: 'pointer' }} py={4}>
              Compared with {n.alternatives.length} other step{n.alternatives.length > 1 ? 's' : ''}
            </Text>
            {n.alternatives.map((x) => (
              <Text key={x.action.id} size="xs">
                {x.action.label} <Text span c="dimmed" size="xs">~{mins(x.expectedCost)}</Text>
              </Text>
            ))}
          </details>
        )}
      </Box>
      {n.branches.length > 0 && (
        <ul className={classes.branches}>
          {n.branches.map((b) => (
            <li key={b.outcome.id}>
              <Group gap={4} mb={6}>
                <Text size="sm" fw={b.p === likeliest ? 600 : 400}>
                  If {b.outcome.label}
                </Text>
                <Text size="xs" c="dimmed">
                  ({pct(b.p)}){b.node.type === 'done' ? '' : ` → ${b.leading.hyp.label} ${pct(b.leading.p)}`}
                </Text>
              </Group>
              <Node n={b.node} level={level + 1} stage2={stage2} setFocus={setFocus} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
