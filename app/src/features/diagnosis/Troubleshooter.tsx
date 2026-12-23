import { Alert, Box, Button, Group, Modal, Stack, Tabs, Text } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconBinaryTree, IconInfoCircle, IconListCheck, IconMap } from '@tabler/icons-react'
import { useState } from 'react'
import { stageAction } from './engine.mjs'
import { About } from './About'
import { CaseMap } from './CaseMap'
import { PlanTree } from './PlanTree'
import { StepsView, type AnswerFn } from './StepsView'
import { pct } from './format'
import type { CaseView } from './useCase'
import classes from './Troubleshooter.module.css'

/** The troubleshooter for one case: odds, suggested step, plan, map, settings. */
export function Troubleshooter({ view, onAnswer, onUndo, canAnswer, busy = false }: {
  view: CaseView
  onAnswer: AnswerFn
  onUndo: () => void
  canAnswer: boolean
  busy?: boolean
}) {
  const [tab, setTab] = useState<string | null>('steps')
  const [focus, setFocus] = useState<string | null>(null)
  const [mapOpen, setMapOpen] = useState(false)
  const wide = useMediaQuery('(min-width: 62em)', true)
  const { model, st } = view
  const done = st.solved ? stageAction(model, st, st.solved) : null
  const stopgap = st.stopgap ? model.actions[model.aIndex.get(st.stopgap)!] : null
  const status = done?.watch
    ? `Working again: ${stopgap?.label} (watching for it coming back)`
    : done && !done.final
      ? `Fixed: ${done.label}`
      : stopgap
        ? `Working again: ${stopgap.label}`
        : null

  const openStep = (id: string) => {
    setFocus(id)
    setTab('steps')
    setMapOpen(false)
  }

  return (
    <Stack gap="sm">
      {status && <Text fw={600}>{status}</Text>}
      {stopgap && !done && (
        <Box className={classes.causeOpen}>
          <Text size="sm">Stopgap: the underlying cause may still be there ({pct(st.pOpen)} chance). The steps below look for it.</Text>
        </Box>
      )}
      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Tabs.List style={{ flex: 1 }}>
            <Tabs.Tab value="steps" leftSection={<IconListCheck size={16} />}>Steps</Tabs.Tab>
            <Tabs.Tab value="plan" leftSection={<IconBinaryTree size={16} />}>Plan</Tabs.Tab>
            <Tabs.Tab value="about" leftSection={<IconInfoCircle size={16} />}>{wide ? 'Settings & how it works' : 'About'}</Tabs.Tab>
          </Tabs.List>
          {wide && (
            <Button variant="light" leftSection={<IconMap size={16} />} onClick={() => setMapOpen(true)}>
              Map
            </Button>
          )}
        </Group>
        <Tabs.Panel value="steps" pt="md">
          <StepsView view={view} focus={focus} setFocus={setFocus} onAnswer={(...args) => { setFocus(null); onAnswer(...args) }} onUndo={onUndo} canAnswer={canAnswer} busy={busy} />
        </Tabs.Panel>
        <Tabs.Panel value="plan" pt="md">
          <PlanTree view={view} setFocus={openStep} />
        </Tabs.Panel>
        <Tabs.Panel value="about" pt="md">
          <About model={model} />
        </Tabs.Panel>
      </Tabs>
      <Modal opened={mapOpen} onClose={() => setMapOpen(false)} fullScreen title={`Map: ${model.spec.case?.title ?? 'this case'}`} styles={{ body: { height: 'calc(100dvh - 76px)' } }}>
        {mapOpen && <CaseMap view={view} onOpenStep={openStep} />}
      </Modal>
    </Stack>
  )
}

export function GraphError({ message }: { message: string }) {
  return (
    <Alert color="red" title="This troubleshooting graph has problems">
      <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{message}</Text>
    </Alert>
  )
}
