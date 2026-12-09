import { Alert, Anchor, Badge, Button, Card, Group, List, Loader, Stack, Text, Title } from '@mantine/core'
import { IconDeviceFloppy, IconSparkles, IconX } from '@tabler/icons-react'
import { useMutation } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAddEntry } from './api'

type Result = {
  summary: string
  causes: { cause: string; evidence: string; likelihood: 'high' | 'medium' | 'low' }[]
  checks: string[]
  fixes: string[]
  links: { title: string; url: string; why: string }[]
}
type Answer = {
  result: Result
  remaining: number
  provider: string
  /** The AI provider's own daily budget, when it reports one (SAIA does). */
  providerLimit: { remaining: number; limit: number | null } | null
  searched: boolean
}

const likelihoodColor = { high: 'red', medium: 'orange', low: 'gray' } as const

async function askAssistant(issueId: string): Promise<Answer> {
  const { data, error } = await supabase!.functions.invoke('diagnose', { body: { issue_id: issueId } })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null)
      throw new Error(body?.message ?? body?.error ?? 'The assistant failed. Try again.')
    }
    throw new Error('Couldn’t reach the assistant. Check your connection and try again.')
  }
  return data as Answer
}

/** The answer as plain text with lists, for an `ai` entry (shown with RichText). */
function toEntryText({ result, provider }: Answer) {
  const lines: string[] = []
  if (result.summary) lines.push(result.summary, '')
  if (result.causes.length) {
    lines.push('Likely causes:')
    for (const c of result.causes) {
      lines.push(`- ${c.cause} (${c.likelihood})`)
      if (c.evidence) lines.push(`  - ${c.evidence}`)
    }
    lines.push('')
  }
  if (result.checks.length) lines.push('Checks, in order:', ...result.checks.map((c, i) => `${i + 1}. ${c}`), '')
  if (result.fixes.length) lines.push('Fixes:', ...result.fixes.map((f) => `- ${f}`), '')
  if (result.links.length) lines.push('Links:', ...result.links.map((l) => `- ${l.title}: ${l.url}`), '')
  lines.push(`(Assistant via ${provider}. Check before acting.)`)
  return lines.join('\n')
}

/** "Ask the assistant" for managers: likely causes from the log, checks, fixes, links; Save to log. */
export function Assistant({ issueId }: { issueId: string }) {
  const ask = useMutation({ mutationFn: () => askAssistant(issueId) })
  const save = useAddEntry(issueId)
  const [saved, setSaved] = useState(false)
  const answer = ask.data

  const start = () => {
    setSaved(false)
    save.reset()
    ask.mutate()
  }

  if (ask.isIdle) {
    return (
      <Button variant="light" h={44} leftSection={<IconSparkles size={18} stroke={1.6} />} onClick={start}>
        Ask the assistant
      </Button>
    )
  }

  return (
    <Card withBorder padding="md">
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs">
            <IconSparkles size={18} stroke={1.6} />
            <Text fw={600}>Assistant</Text>
          </Group>
          {!ask.isPending && (
            <Button variant="subtle" color="gray" size="compact-sm" leftSection={<IconX size={16} />} onClick={() => ask.reset()}>
              Close
            </Button>
          )}
        </Group>

        {ask.isPending && (
          <Group gap="sm">
            <Loader size="sm" />
            <Text c="dimmed" size="sm">
              Reading the log and searching the web… (up to a minute)
            </Text>
          </Group>
        )}
        {ask.error && (
          <>
            <Alert color="orange">{ask.error.message}</Alert>
            <Button variant="default" h={44} onClick={start}>
              Try again
            </Button>
          </>
        )}

        {answer && (
          <>
            {answer.result.summary && <Text>{answer.result.summary}</Text>}

            {answer.result.causes.length > 0 && (
              <Stack gap={6}>
                <Title order={4}>Likely causes</Title>
                {answer.result.causes.map((c, i) => (
                  <Stack key={i} gap={2}>
                    <Group gap="xs" wrap="nowrap" align="flex-start">
                      <Badge color={likelihoodColor[c.likelihood]} variant="light" style={{ flexShrink: 0 }} mt={2}>
                        {c.likelihood}
                      </Badge>
                      <Text fw={500}>{c.cause}</Text>
                    </Group>
                    {c.evidence && (
                      <Text size="sm" c="dimmed">
                        {c.evidence}
                      </Text>
                    )}
                  </Stack>
                ))}
              </Stack>
            )}

            {answer.result.checks.length > 0 && (
              <Stack gap={4}>
                <Title order={4}>Checks, in order</Title>
                <List type="ordered" spacing={4}>
                  {answer.result.checks.map((c, i) => (
                    <List.Item key={i}>{c}</List.Item>
                  ))}
                </List>
              </Stack>
            )}

            {answer.result.fixes.length > 0 && (
              <Stack gap={4}>
                <Title order={4}>Fixes</Title>
                <List spacing={4}>
                  {answer.result.fixes.map((f, i) => (
                    <List.Item key={i}>{f}</List.Item>
                  ))}
                </List>
              </Stack>
            )}

            {answer.result.links.length > 0 && (
              <Stack gap={4}>
                <Title order={4}>Links</Title>
                {answer.result.links.map((l) => (
                  <Text key={l.url} size="sm">
                    <Anchor href={l.url} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>
                      {l.title || l.url}
                    </Anchor>
                    {l.why ? ` · ${l.why}` : ''}
                  </Text>
                ))}
              </Stack>
            )}

            <Text size="xs" c="dimmed">
              AI suggestions via {answer.provider}
              {answer.searched ? ' with a web search' : ''}: check before acting. Lab limit: {answer.remaining} left today.
              {answer.providerLimit &&
                ` ${answer.provider.split(' ')[0]}: ${answer.providerLimit.remaining}${answer.providerLimit.limit != null ? ` of ${answer.providerLimit.limit}` : ''} left today.`}
            </Text>

            {save.error && <Alert color="red">Couldn't save: {save.error.message}</Alert>}
            <Group gap="sm" grow>
              <Button variant="default" h={44} onClick={start}>
                Ask again
              </Button>
              <Button
                h={44}
                leftSection={<IconDeviceFloppy size={18} stroke={1.6} />}
                loading={save.isPending}
                disabled={saved}
                onClick={() =>
                  save.mutate({ kind: 'ai', body: toEntryText(answer) }, { onSuccess: () => setSaved(true) })
                }
              >
                {saved ? 'Saved to log' : 'Save to log'}
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Card>
  )
}
