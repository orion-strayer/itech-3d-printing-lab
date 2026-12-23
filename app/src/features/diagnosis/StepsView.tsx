import { Alert, Anchor, Badge, Box, Button, Card, Group, List, Progress, Stack, Text, Textarea, Title, UnstyledButton } from '@mantine/core'
import { IconArrowBackUp, IconExternalLink, IconShoppingCart } from '@tabler/icons-react'
import { useSessionStorage } from '@mantine/hooks'
import { useState } from 'react'
import { NO_RESULT, ORDER_AHEAD, explain, oddsMoves, orderAhead, partsText, stageAction, type Action, type Ranked } from './engine.mjs'
import { kindOf, mins, pct, scopeLabel } from './format'
import { Sources, SourceMark } from './SourceList'
import type { CaseView } from './useCase'
import classes from './Troubleshooter.module.css'

export type AnswerFn = (actionId: string, outcome: string, note: string) => void

/** Odds of each cause, the suggested step, the other steps and what's been done. */
export function StepsView({ view, focus, setFocus, onAnswer, onUndo, canAnswer, busy }: {
  view: CaseView
  focus: string | null
  setFocus: (id: string | null) => void
  onAnswer: AnswerFn
  onUndo: () => void
  canAnswer: boolean
  busy: boolean
}) {
  const { model, st, ranked } = view
  const done = st.solved ? stageAction(model, st, st.solved) : null
  const chosen = ranked.find((r) => r.action.id === focus) ?? ranked[0]
  const stopgap = st.stopgap ? model.actions[model.aIndex.get(st.stopgap)!] : null

  return (
    <Stack gap="lg">
      <Box>
        <SectionTitle>{st.stage === 2 ? 'Underlying cause, if it is still there' : 'What we think'}</SectionTitle>
        <Beliefs view={view} />
      </Box>
      {!done && <OrderAhead view={view} />}
      {done && (
        <Alert color={done.final ? 'blue' : 'green'} title={done.watch ? 'Keeping the stopgap and watching' : done.final ? 'Asked for outside help' : st.stopgap ? 'Underlying cause fixed' : 'Fixed'}>
          <Text size="sm">{done.label}</Text>
          {stopgap && <Text size="sm" c="dimmed">Got it printing first with a stopgap: {stopgap.label}.</Text>}
          {canAnswer && view.answers.length > 0 && (
            <Button variant="subtle" size="compact-sm" mt="xs" px={0} leftSection={<IconArrowBackUp size={16} />} onClick={onUndo} disabled={busy}>
              Undo
            </Button>
          )}
        </Alert>
      )}
      {chosen && (
        <Box>
          <SectionTitle>{chosen === ranked[0] ? 'Suggested next step' : 'Chosen step'}</SectionTitle>
          <StepCard key={chosen.action.id} view={view} r={chosen} onAnswer={onAnswer} canAnswer={canAnswer} busy={busy} />
        </Box>
      )}
      {ranked.length > 1 && (
        <Box>
          <SectionTitle>Other steps</SectionTitle>
          <Stack gap={6}>
            {ranked.map((r, i) => (
              <StepRow key={r.action.id} view={view} r={r} index={i} selected={r === chosen} onClick={() => setFocus(r.action.id)} />
            ))}
          </Stack>
        </Box>
      )}
      <Box>
        <SectionTitle>Done so far</SectionTitle>
        <DoneList view={view} />
        {canAnswer && view.answers.length > 0 && !done && (
          <Button variant="subtle" size="compact-sm" mt="xs" px={0} leftSection={<IconArrowBackUp size={16} />} onClick={onUndo} disabled={busy}>
            Undo last answer
          </Button>
        )}
      </Box>
    </Stack>
  )
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8} style={{ letterSpacing: '0.04em' }}>
      {children}
    </Text>
  )
}

function Beliefs({ view }: { view: CaseView }) {
  const { model, st, start } = view
  const [showAll, setShowAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const order = model.hyps.map((_, i) => i).sort((a, b) => st.belief[b] - st.belief[a])
  const shown = showAll ? order : order.slice(0, 5)
  const lastBefore = st.trace.length ? st.trace[st.trace.length - 1].before : start.belief
  return (
    <Stack gap={4}>
      {shown.map((i, pos) => {
        const h = model.hyps[i]
        const p = st.belief[i]
        const d = view.answers.length ? p - lastBefore[i] : 0
        const mech = h.via ? model.mechanisms.get(h.via) : null
        return (
          <Box key={h.id}>
            <UnstyledButton className={classes.bar} onClick={() => setOpen(open === h.id ? null : h.id)} aria-expanded={open === h.id}>
              <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
                <Text size="sm" fw={pos === 0 ? 600 : 400}>
                  {h.label}
                  {mech && (
                    <Text span size="xs" c="dimmed">
                      {' '}→ {mech.short ?? mech.label}
                    </Text>
                  )}
                </Text>
                <Text size="sm" fw={pos === 0 ? 600 : 400} style={{ whiteSpace: 'nowrap' }}>
                  {pct(p)}
                  {Math.abs(d) >= 0.01 && (
                    <Text span size="xs" c={d > 0 ? 'teal' : 'red'} ml={4}>
                      {d > 0 ? '▲' : '▼'} {Math.round(Math.abs(d) * 100)}
                    </Text>
                  )}
                </Text>
              </Group>
              <Progress value={p * 100} size="sm" mt={4} color={pos === 0 ? undefined : 'gray'} />
            </UnstyledButton>
            {open === h.id && <CauseWhy view={view} i={i} />}
          </Box>
        )
      })}
      {model.hyps.length > 5 && (
        <Anchor component="button" size="sm" onClick={() => setShowAll(!showAll)} py={6} style={{ alignSelf: 'flex-start' }}>
          {showAll ? 'Show fewer' : `Show all ${model.hyps.length} causes`}
        </Anchor>
      )}
    </Stack>
  )
}

function CauseWhy({ view, i }: { view: CaseView; i: number }) {
  const { model, st } = view
  const h = model.hyps[i]
  const spec = model.spec
  const moves = st.trace.filter((t) => Math.abs(t.after[i] - t.before[i]) >= 0.01)
  return (
    <Box className={classes.why}>
      {h.why && <Text size="sm">{h.why}</Text>}
      <Text size="sm" mt={6}>
        Starts at <b>{pct(model.prior[i])}</b> (“{h.prior}” for this symptom on {spec.case?.model ? `a ${spec.case.model}` : 'this printer model'}
        {h.factors?.length ? ', adjusted' : ''}).
      </Text>
      {!!h.factors?.length && (
        <List size="sm" mt={4}>
          {h.factors.map((f) => {
            const s = model.symptoms.get(f.symptom)
            if (!s) return null
            return (
              <List.Item key={f.symptom}>
                <Text span size="sm" c={/raises/.test(f.effect) ? 'teal' : 'red'}>{f.effect}</Text>: {s.text}{' '}
                <Badge size="xs" variant="default">{scopeLabel(s.scope, spec)}</Badge>
              </List.Item>
            )
          })}
        </List>
      )}
      {moves.length > 0 && (
        <>
          <Text size="sm" mt={6}>What moved it:</Text>
          <List size="sm">
            {moves.map((t, k) => (
              <List.Item key={k}>
                <Text span size="sm" c={t.after[i] > t.before[i] ? 'teal' : 'red'}>
                  {pct(t.before[i])} → {pct(t.after[i])}
                </Text>
                : {t.action.label}: {t.action.outcomes.find((o) => o.id === t.evidence.outcome)?.label ?? t.evidence.outcome}
              </List.Item>
            ))}
          </List>
        </>
      )}
      <Sources model={model} itemKey={`cause:${h.id}`} />
    </Box>
  )
}

/** Parts likely to be needed: order them now so the printer isn't down while they ship. */
function OrderAhead({ view }: { view: CaseView }) {
  const list = orderAhead(view.model, view.st)
  if (!list.length) return null
  return (
    <Card withBorder className={classes.orderAhead} padding="sm">
      <Group gap={6} mb={6}>
        <IconShoppingCart size={18} />
        <Text fw={600} size="sm">Order ahead</Text>
      </Group>
      <Stack gap={6}>
        {list.map(({ action: a, p }) => (
          <Box key={a.id}>
            <Text size="sm" fw={500}>{partsText(a)}</Text>
            <Text size="xs" c="dimmed">
              for “{a.label}”, which {view.st.stage === 2 ? 'removes the cause' : 'fixes it'} {pct(p)} of the time
            </Text>
          </Box>
        ))}
      </Stack>
      <Text size="xs" c="dimmed" mt={6}>
        Parts for fixes with at least a {pct(ORDER_AHEAD)} chance of being the answer. Delivery time isn’t in the expected times.
      </Text>
    </Card>
  )
}

export function KindBadges({ a, suggested }: { a: Action; suggested?: boolean }) {
  return (
    <Group gap={4}>
      <Badge variant={suggested ? 'filled' : 'light'} color={a.kind === 'test' ? 'blue' : a.final ? 'gray' : 'teal'}>{kindOf(a)}</Badge>
      {a.stopgap && <Badge color="yellow" variant="light">Stopgap</Badge>}
      {a.parts.length > 0 && <Badge color="orange" variant="light">{a.euros ? `Part €${a.euros}` : 'Part on hand'}</Badge>}
      {suggested && <Badge variant="outline">Suggested</Badge>}
    </Group>
  )
}

function StepCard({ view, r, onAnswer, canAnswer, busy }: { view: CaseView; r: Ranked; onAnswer: AnswerFn; canAnswer: boolean; busy: boolean }) {
  const { model, st, ranked } = view
  const a = r.action
  const index = ranked.indexOf(r)
  const suggested = index === 0
  // The note survives switching steps or tabs until it's answered (kept for this browser tab).
  const [note, setNote, clearNote] = useSessionStorage({ key: `dx:note:${model.spec.case?.issue_id ?? model.spec.case?.id ?? ''}:${a.id}`, defaultValue: '' })
  const goal = st.stage === 2 ? 'the cause is dealt with' : 'the printer works'
  const why = explain(model, st, ranked, index)
  const answer = (outcome: string) => {
    onAnswer(a.id, outcome, note.trim())
    clearNote()
  }
  return (
    <Card withBorder padding="md" className={suggested ? classes.suggested : undefined}>
      <KindBadges a={a} suggested={suggested} />
      <Title order={4} mt={8}>{a.label}</Title>
      <Group gap={6} mt={6}>
        <Badge variant="default">{mins(a.minutes ?? 0)} work</Badge>
        {!!a.wait && <Badge variant="default">+ {mins(a.wait)} waiting</Badge>}
        {a.parts.length > 0 && <Badge variant="default" color="orange">{partsText(a)}</Badge>}
        {a.risk && a.risk !== 'low' && <Badge variant="default">{a.risk} risk</Badge>}
      </Group>
      <Text size="sm" mt="sm">
        {a.verify ? (
          'The last step: the printer counts as fixed once a test print works. '
        ) : a.kind === 'test' ? (
          <>Narrows it down by <b>{r.infoBits!.toFixed(2)} bits</b>. </>
        ) : a.final ? (
          'Hands the case over; the printer stays down while you wait for an answer. '
        ) : (
          <>Chance it {st.stage === 2 ? 'removes the cause' : 'fixes it'}: <b>{pct(r.pWorks!)}</b>. </>
        )}
        Expected time until {goal} if you do this next: <b>{mins(r.expectedCost)}</b>.
      </Text>
      {a.howto && <Text size="sm" mt="sm" className={classes.howto}>{a.howto}</Text>}
      {view.model.verify && a.kind === 'fix' && !a.final && st.stage === 1 && (
        <Text size="sm" mt={6} c="dimmed">
          Answer from a direct check (is the problem gone?). If it is, a test print (Benchy) comes next.
        </Text>
      )}
      {(a.links ?? []).map((l) => (
        <Anchor key={l.url} href={l.url} target="_blank" rel="noopener" size="sm" display="block" mt={4}>
          {l.title} <IconExternalLink size={12} />
        </Anchor>
      ))}
      <Text size="xs" fw={700} tt="uppercase" c="dimmed" mt="md">Why {suggested ? 'this step' : 'not first'}</Text>
      <List size="sm" spacing={4} mt={4}>
        {why.map((s, k) => <List.Item key={k}>{s}</List.Item>)}
      </List>
      <Sources model={model} itemKey={`step:${a.id}`} />
      {canAnswer ? (
        <>
          <Textarea mt="md" placeholder="What did you see? (optional, goes into the log)" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
          <Group gap="xs" mt="sm">
            {a.final ? (
              <Button h={44} onClick={() => answer('fixed')} loading={busy}>
                {a.watch ? 'Keep printing and watch' : 'Asked for help'}
              </Button>
            ) : (
              a.outcomes.map((o) => (
                <Button key={o.id} h={44} onClick={() => answer(o.id)} disabled={busy}>
                  {o.label}
                </Button>
              ))
            )}
            {!a.final &&
              Object.entries(NO_RESULT).map(([id, label]) => (
                <Button key={id} h={44} variant="default" onClick={() => answer(id)} disabled={busy}>
                  {label}
                </Button>
              ))}
          </Group>
        </>
      ) : (
        <Text size="sm" c="dimmed" mt="md">A manager records the result.</Text>
      )}
    </Card>
  )
}

function StepRow({ view, r, index, selected, onClick }: { view: CaseView; r: Ranked; index: number; selected: boolean; onClick: () => void }) {
  const a = r.action
  const extra = a.kind === 'test' ? `${r.infoBits!.toFixed(2)} bits` : a.final ? '' : `${pct(r.pWorks!)} ${view.st.stage === 2 ? 'removes the cause' : 'fixes'}`
  return (
    <UnstyledButton className={classes.stepRow} data-selected={selected || undefined} onClick={onClick}>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Box style={{ minWidth: 0 }}>
          <Text size="sm">{a.label}</Text>
          <Text size="xs" c="dimmed">
            {kindOf(a)}
            {a.stopgap ? ' (stopgap)' : ''} · {mins(a.cost)} effort{extra ? ` · ${extra}` : ''}
            {a.parts.length > 0 ? ` · ${a.euros ? `part €${a.euros}` : 'part on hand'}` : ''} <SourceMark model={view.model} itemKey={`step:${a.id}`} />
          </Text>
        </Box>
        <Text size="xs" ta="right" style={{ whiteSpace: 'nowrap' }} fw={index === 0 ? 600 : 400}>
          {index === 0 && <>Suggested<br /></>}~{mins(r.expectedCost)}
        </Text>
      </Group>
    </UnstyledButton>
  )
}

function DoneList({ view }: { view: CaseView }) {
  const { model, st } = view
  const rows = [...view.log, ...view.answers].reverse()
  if (!rows.length) return <Text size="sm" c="dimmed">Nothing yet.</Text>
  return (
    <Stack gap={6}>
      {rows.map((e, k) => {
        const t = st.trace.find((x) => x.evidence === e)
        const a = t?.action ?? model.actions[model.aIndex.get(e.action)!]
        const o = a?.outcomes.find((x) => x.id === e.outcome)
        const label = t?.stage === 'stopgap' ? 'Working again (stopgap: the cause may still be there)' : o?.label ?? NO_RESULT[e.outcome as 'unsure'] ?? e.outcome
        const moves = oddsMoves(model, t, st.trace)
        return (
          <Box key={k} className={classes.doneRow}>
            <Text size="sm">
              {a?.label ?? e.action}: <b>{label}</b>
            </Text>
            {e.note && <Text size="xs" c="dimmed">{String(e.note)}</Text>}
            <Text size="xs" c="dimmed">{'fromLog' in e ? `From the log${e.source ? ` (${e.source})` : ''}` : 'Answered here'}</Text>
            {t && (
              <details className={classes.doneDetails}>
                <summary>How this changed the odds</summary>
                {a?.howto && <Text size="xs" c="dimmed" mb={4}>{a.howto}</Text>}
                {t.verified && <Text size="xs" c="dimmed" mb={4}>Together with the fix it checked:</Text>}
                {moves === null ? (
                  <Text size="xs" c="dimmed">The problem seemed gone; the test print decided, and shows how the odds moved.</Text>
                ) : moves.length ? (
                  <List size="xs" spacing={2}>
                    {moves.map((m) => (
                      <List.Item key={m.h.id}>
                        {m.h.label}: {pct(m.before)} → <b style={{ color: m.after > m.before ? 'var(--mantine-color-green-text)' : 'var(--mantine-color-red-text)' }}>{pct(m.after)}</b>
                      </List.Item>
                    ))}
                  </List>
                ) : (
                  <Text size="xs" c="dimmed">The odds didn’t change{e.outcome in NO_RESULT ? ' (no result given)' : ''}.</Text>
                )}
              </details>
            )}
          </Box>
        )
      })}
    </Stack>
  )
}
