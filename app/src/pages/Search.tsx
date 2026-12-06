import { Alert, Card, CloseButton, Group, Highlight, Loader, Stack, Text, TextInput, Title } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { IconSearch } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { IssueStatusBadge } from '../features/issues/IssueStatusBadge'
import { excerpt, useSearch, type SearchHit } from '../features/search/api'
import { formatWhen } from '../lib/format'

/** Search the troubleshooting log: issue titles, details, fixes and log entries. */
export function Search() {
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(() => params.get('q') ?? '')
  const [q] = useDebouncedValue(text.trim(), 300)
  const search = useSearch(q)

  // Keep ?q= in the address, so a search can be shared and survives going back.
  useEffect(() => {
    setParams(q ? { q } : {}, { replace: true })
  }, [q, setParams])

  return (
    <Stack gap="md" maw={640}>
      <Title order={2}>Search the log</Title>
      <TextInput
        type="search"
        size="md"
        aria-label="Search the log"
        placeholder="e.g. stringing, layer shift, nozzle"
        leftSection={<IconSearch size={18} stroke={1.6} />}
        rightSection={text && <CloseButton aria-label="Clear" onClick={() => setText('')} />}
        autoFocus
        enterKeyHint="search"
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
      />

      {q.length < 2 ? (
        <Text c="dimmed">Searches issue titles, details, fixes and every log entry. Type at least 2 letters.</Text>
      ) : search.error ? (
        <Alert color="red">Couldn't search: {search.error.message}</Alert>
      ) : search.isPending ? (
        <Loader size="sm" />
      ) : search.data.length === 0 ? (
        <Text c="dimmed">Nothing found for “{q}”. Try a shorter or different word.</Text>
      ) : (
        <>
          <Text size="sm" c="dimmed">
            {search.data.length === 50 ? 'The 50 most recent matches' : `${search.data.length} ${search.data.length === 1 ? 'issue' : 'issues'}`}
            {search.isFetching && ' · updating…'}
          </Text>
          {search.data.map((hit) => (
            <HitCard key={hit.id} hit={hit} q={q} />
          ))}
        </>
      )}
    </Stack>
  )
}

function HitCard({ hit, q }: { hit: SearchHit; q: string }) {
  // Show the text that matched: the fix, the details, or the log entry.
  const lower = q.toLowerCase()
  const snippet =
    [hit.resolution, hit.description].find((t) => t.toLowerCase().includes(lower)) ??
    hit.entry ??
    (hit.status === 'resolved' ? hit.resolution : hit.description)

  return (
    <Card component={Link} to={`/issues/${hit.id}`} withBorder padding="md">
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Highlight highlight={q} fw={500} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {hit.title}
        </Highlight>
        <IssueStatusBadge status={hit.status} />
      </Group>
      {snippet && (
        <Highlight highlight={q} size="sm" mt={4} style={{ overflowWrap: 'anywhere' }}>
          {(hit.entry === snippet ? 'Log: ' : hit.resolution === snippet && hit.status === 'resolved' ? 'Fix: ' : '') +
            excerpt(snippet, q)}
        </Highlight>
      )}
      <Text size="sm" c="dimmed" mt={4}>
        {hit.printer.name} · Updated {formatWhen(hit.updated_at)}
      </Text>
    </Card>
  )
}
