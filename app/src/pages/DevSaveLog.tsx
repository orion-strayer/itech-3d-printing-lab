import { Alert, Anchor, Badge, Button, Card, Group, Stack, Text, Title } from '@mantine/core'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useIsManager } from '../lib/auth'
import { supabase } from '../lib/supabase'

// Development only (not in the built app): the prototype (localhost:5180) opens this page to save
// its answers as entries on the issue's real log, with this tab's sign-in. Answers arrive by
// postMessage from the prototype only; nothing is saved until the manager clicks Save.
const PROTOTYPE = 'http://localhost:5180'
const KINDS = ['note', 'tried', 'result', 'fix'] as const

type Entry = { at: string; kind: (typeof KINDS)[number]; body: string }
type Payload = { issueId: string; title?: string; printer?: string; entries: Entry[]; skipped: string[] }

function valid(d: unknown): d is Payload & { type: 'dx-save' } {
  const p = d as Payload & { type: string }
  return (
    p?.type === 'dx-save' &&
    /^[0-9a-f-]{36}$/i.test(String(p.issueId)) &&
    Array.isArray(p.entries) &&
    p.entries.every((e) => KINDS.includes(e.kind) && typeof e.body === 'string' && !Number.isNaN(Date.parse(e.at)))
  )
}

export default function DevSaveLog() {
  const isManager = useIsManager()
  const [payload, setPayload] = useState<Payload | null>(null)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== PROTOTYPE || ev.source !== window.opener || !valid(ev.data)) return
      setPayload(ev.data)
    }
    window.addEventListener('message', onMessage)
    window.opener?.postMessage({ type: 'dx-ready' }, PROTOTYPE)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const save = async () => {
    if (!payload) return
    setState('saving')
    setError(null)
    const rows = payload.entries.map((e) => ({ issue_id: payload.issueId, created_at: e.at, kind: e.kind, body: e.body }))
    const { error } = rows.length ? await supabase!.from('entries').insert(rows) : { error: null }
    if (error) {
      setError(error.message)
      setState('idle')
      return
    }
    // Answers with nothing to log (e.g. "Unsure" without a note) count as handled too.
    window.opener?.postMessage({ type: 'dx-saved', ats: [...payload.entries.map((e) => e.at), ...payload.skipped] }, PROTOTYPE)
    setState('saved')
  }

  return (
    <Stack gap="md" maw={640}>
      <Title order={2}>Save troubleshooter answers to the log</Title>
      {!window.opener && <Alert color="yellow">Open this page from the prototype’s “Save to the issue log” button.</Alert>}
      {!isManager && <Alert color="yellow">Sign in as a manager in this tab first, then press the button in the prototype again.</Alert>}
      {window.opener && !payload && <Text c="dimmed">Waiting for the answers from the prototype…</Text>}
      {payload && (
        <>
          <Text>
            {payload.printer}: {payload.title}.{' '}
            <Anchor component={Link} to={`/issues/${payload.issueId}`} target="_blank">
              Open the issue
            </Anchor>
          </Text>
          {payload.entries.length === 0 && <Text c="dimmed">Nothing to add to the log (only answers like “Unsure” without a note).</Text>}
          {payload.entries.map((e) => (
            <Card key={e.at} withBorder padding="sm">
              <Group gap="xs" mb={4}>
                <Badge variant="light">{e.kind}</Badge>
                <Text size="sm" c="dimmed">{new Date(e.at).toLocaleString()}</Text>
              </Group>
              <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{e.body}</Text>
            </Card>
          ))}
          {error && <Alert color="red">Couldn’t save: {error}</Alert>}
          {state === 'saved' ? (
            <Alert color="green">Saved to the log. You can close this window.</Alert>
          ) : (
            <Group>
              <Button h={44} onClick={save} loading={state === 'saving'} disabled={!isManager}>
                Save {payload.entries.length} entr{payload.entries.length === 1 ? 'y' : 'ies'} to the log
              </Button>
              <Button h={44} variant="default" onClick={() => window.close()}>
                Cancel
              </Button>
            </Group>
          )}
        </>
      )}
    </Stack>
  )
}
