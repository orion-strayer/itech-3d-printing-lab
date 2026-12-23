import { Alert, Button, Card, FileButton, Group, Loader, Menu, Stack, Text, Title } from '@mantine/core'
import { IconDots, IconRefresh, IconSparkles, IconUpload } from '@tabler/icons-react'
import { useState } from 'react'
import type { CaseSpec } from './engine.mjs'
import { answerEntry } from './answerEntry'
import { GraphError, Troubleshooter } from './Troubleshooter'
import { useAnswer, useDiagnosis, useSaveGraph, useUndoAnswer } from './api'
import { BuildFailed, BuildProgressCard, RegenerateConfirm } from './BuildGraph'
import { useBuildGraph } from './useBuildGraph'
import { useCaseView, type Answer } from './useCase'

async function readGraph(file: File): Promise<CaseSpec> {
  const spec = JSON.parse(await file.text())
  if (!spec || typeof spec !== 'object' || !Array.isArray(spec.hypotheses)) throw new Error('This file isn’t a troubleshooting graph (no "hypotheses").')
  return spec
}

/** Troubleshooter on an issue page: the stored graph, answers saved for everyone, results into the log. */
export function DiagnosisPanel({ issueId, printerStatus, isManager }: { issueId: string; printerStatus: string; isManager: boolean }) {
  const diagnosis = useDiagnosis(issueId)
  const save = useSaveGraph(issueId)
  const answer = useAnswer(issueId)
  const undo = useUndoAnswer(issueId)
  const build = useBuildGraph(issueId)
  const [confirming, setConfirming] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const answers = diagnosis.data?.answers ?? NO_ANSWERS
  const { view, error } = useCaseView(diagnosis.data?.graph ?? null, answers, printerStatus)

  const load = async (file: File | null) => {
    if (!file) return
    setFileError(null)
    try {
      save.mutate(await readGraph(file))
    } catch (e) {
      setFileError(e instanceof Error ? e.message : String(e))
    }
  }
  const loadButton = (label: string) => (
    <FileButton onChange={load} accept="application/json">
      {(props) => (
        <Button {...props} variant="default" h={44} leftSection={<IconUpload size={18} />} loading={save.isPending}>
          {label}
        </Button>
      )}
    </FileButton>
  )

  if (diagnosis.isPending) return <Loader size="sm" />
  if (diagnosis.error) {
    return isManager ? <Alert color="yellow" title="Troubleshooter unavailable">{diagnosis.error.message}</Alert> : null
  }
  if (!diagnosis.data) {
    if (!isManager) return null
    return (
      <Card withBorder padding="md">
        <Title order={4}>Troubleshooter</Title>
        <Text size="sm" c="dimmed" mt={4}>
          No troubleshooting graph for this issue yet. Building one reads the log, searches the web and asks the AI model which causes and steps
          fit. It takes about 3–5 minutes in this tab.
        </Text>
        <Stack gap="sm" mt="sm">
          {build.running ? (
            <BuildProgressCard build={build} />
          ) : (
            <Group>
              <Button h={44} leftSection={<IconSparkles size={18} />} onClick={() => void build.start()}>
                Build troubleshooting graph
              </Button>
              {loadButton('Load graph file')}
            </Group>
          )}
          <BuildFailed build={build} />
          {(fileError || save.error) && <Alert color="red">{fileError ?? save.error?.message}</Alert>}
        </Stack>
      </Card>
    )
  }

  const record = (actionId: string, outcome: string, note: string) => {
    if (!view) return
    const entry = answerEntry(view, actionId, outcome, note)
    const item: Answer = { action: actionId, outcome, ...(note ? { note } : {}), at: new Date().toISOString() }
    answer.mutate({ answers, answer: item, entry })
  }

  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Title order={3}>Troubleshooter</Title>
        {isManager && (
          <Menu position="bottom-end">
            <Menu.Target>
              <Button variant="subtle" color="gray" w={44} h={44} p={0} aria-label="Troubleshooter actions">
                <IconDots size={20} />
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item py="sm" leftSection={<IconRefresh size={18} />} disabled={build.running} onClick={() => (answers.length ? setConfirming(true) : void build.start())}>
                Regenerate graph from the log
              </Menu.Item>
              <FileButton onChange={load} accept="application/json">
                {(props) => (
                  <Menu.Item {...props} py="sm" leftSection={<IconUpload size={18} />}>
                    Load a new graph file (clears answers here; the log keeps them)
                  </Menu.Item>
                )}
              </FileButton>
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      <RegenerateConfirm
        opened={confirming}
        answered={answers.length}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false)
          void build.start()
        }}
      />
      <BuildProgressCard build={build} />
      <BuildFailed build={build} />
      {(fileError || save.error) && <Alert color="red">{fileError ?? save.error?.message}</Alert>}
      {(answer.error || undo.error) && <Alert color="red">Couldn’t save: {(answer.error ?? undo.error)?.message}</Alert>}
      {error && <GraphError message={error} />}
      {view && (
        <Troubleshooter view={view} onAnswer={record} onUndo={() => undo.mutate(answers)} canAnswer={isManager} busy={answer.isPending || undo.isPending} />
      )}
    </Stack>
  )
}

const NO_ANSWERS: Answer[] = []
