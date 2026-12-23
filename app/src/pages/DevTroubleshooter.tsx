import { Alert, Anchor, Button, Group, Select, Stack, Tabs, Text, Title } from '@mantine/core'
import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useIsManager } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useLocalStorage, useMediaQuery } from '@mantine/hooks'
import { useEffect, useState } from 'react'
import { SplitPane } from '../components/SplitPane'
import { answerEntry } from '../features/diagnosis/answerEntry'
import type { CaseSpec } from '../features/diagnosis/engine.mjs'
import { GraphError, Troubleshooter } from '../features/diagnosis/Troubleshooter'
import { useCaseView, type Answer } from '../features/diagnosis/useCase'

// Development only (not in the built app): try the troubleshooter on the prototype's case files
// without the database. Needs the prototype server: node prototypes/diagnosis-engine/serve.mjs 5180
const PROTOTYPE = 'http://localhost:5180'

export default function DevTroubleshooter() {
  const [cases, setCases] = useState<{ file: string; title: string }[]>([])
  const [file, setFile] = useLocalStorage<string | null>({ key: 'dev:dx:file', defaultValue: null, getInitialValueInEffect: false })
  const [status, setStatus] = useState<string | null>(null)
  const [spec, setSpec] = useState<CaseSpec | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [answers, setAnswers] = useLocalStorage<Answer[]>({ key: `dev:dx:answers:${file}`, defaultValue: [], getInitialValueInEffect: false })
  const [logLines, setLogLines] = useState<string[]>([])

  useEffect(() => {
    fetch(`${PROTOTYPE}/cases/index.json`).then((r) => r.json()).then(setCases).catch(() => setLoadError(`Start the prototype server (${PROTOTYPE}).`))
  }, [])
  useEffect(() => {
    if (!file) return
    fetch(`${PROTOTYPE}/cases/${file}`).then((r) => r.json()).then(setSpec).catch((e) => setLoadError(String(e)))
  }, [file])

  const printerStatus = status ?? (spec?.case?.printer_status as string | undefined)
  const { view, error } = useCaseView(spec, answers, printerStatus)
  const wide = useMediaQuery('(min-width: 75em)', false)
  const isManager = useIsManager()
  const issueId = spec?.case?.issue_id as string | undefined
  // Save this graph to its real issue (replaces any graph there and clears its answers).
  const publish = useMutation({
    mutationFn: async () => {
      const now = new Date().toISOString()
      const { error } = await supabase!.from('diagnoses').upsert({ issue_id: issueId, graph: spec, answers: [], built_at: now, updated_at: now })
      if (error) throw error
    },
  })

  const logPane = (
    <Stack gap="xs">
      <Title order={3}>Log</Title>
      <Text size="sm" c="dimmed">On an issue page the log is here. Entries the troubleshooter would add:</Text>
      {logLines.map((l, k) => <Text key={k} size="sm" style={{ whiteSpace: 'pre-wrap' }}>{l}</Text>)}
    </Stack>
  )
  const troubleshooter = (v: NonNullable<typeof view>) => (
    <Troubleshooter
      view={v}
      canAnswer
      onAnswer={(action, outcome, note) => {
        const entry = answerEntry(v, action, outcome, note)
        if (entry) setLogLines((l) => [`[${entry.kind}] ${entry.body}`, ...l])
        setAnswers([...answers, { action, outcome, ...(note ? { note } : {}), at: new Date().toISOString() }])
      }}
      onUndo={() => setAnswers(answers.slice(0, -1))}
    />
  )

  return (
    <Stack gap="md" h={wide ? 'calc(100dvh - 88px)' : undefined}>
      <Group align="flex-end" wrap="wrap">
        <Title order={2} style={{ flex: 1 }}>Troubleshooter (dev)</Title>
        <Select label="Case" w={{ base: '100%', sm: 360 }} value={file} onChange={setFile} data={cases.map((c) => ({ value: c.file, label: c.title }))} />
        <Select label="Printer status" w={140} value={printerStatus ?? null} onChange={setStatus} data={['ok', 'degraded', 'down']} />
      </Group>
      {loadError && <Alert color="red">{loadError}</Alert>}
      {issueId && (
        <Group gap="sm">
          <Button variant="default" disabled={!isManager} loading={publish.isPending} onClick={() => publish.mutate()}>
            Save this graph to its issue
          </Button>
          {!isManager && <Text size="sm" c="dimmed">Sign in as a manager to save.</Text>}
          {publish.isSuccess && <Anchor component={Link} to={`/issues/${issueId}`} size="sm">Saved: open the issue</Anchor>}
          {publish.error && <Text size="sm" c="red">{publish.error.message}</Text>}
        </Group>
      )}
      {error && <GraphError message={error} />}
      {view && !wide && (
        <Tabs defaultValue="log">
          <Tabs.List grow>
            <Tabs.Tab value="log" h={44}>Log</Tabs.Tab>
            <Tabs.Tab value="troubleshooter" h={44}>Troubleshooter</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="log" pt="md">{logPane}</Tabs.Panel>
          <Tabs.Panel value="troubleshooter" pt="md">{troubleshooter(view)}</Tabs.Panel>
        </Tabs>
      )}
      {view && wide && <SplitPane storageKey="issue-split" leftLabel="log" rightLabel="troubleshooter" left={logPane} right={troubleshooter(view)} />}
    </Stack>
  )
}
