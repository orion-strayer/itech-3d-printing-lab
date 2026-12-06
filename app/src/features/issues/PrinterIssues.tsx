import { Alert, Button, Card, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { IconPlus } from '@tabler/icons-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useIsManager } from '../../lib/auth'
import { formatDate, formatWhen } from '../../lib/format'
import type { Printer } from '../printers/api'
import { IssueStatusBadge } from './IssueStatusBadge'
import { NewIssueModal } from './NewIssueModal'
import { usePrinterIssues, type IssueSummary } from './api'

function IssueCard({ issue }: { issue: IssueSummary }) {
  const resolved = issue.status === 'resolved'
  return (
    <Card component={Link} to={`/issues/${issue.id}`} withBorder padding="md">
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Text fw={500} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {issue.title}
        </Text>
        <IssueStatusBadge status={issue.status} />
      </Group>
      {resolved && issue.resolution && (
        <Text size="sm" mt={4} lineClamp={2}>
          {issue.resolution}
        </Text>
      )}
      <Text size="sm" c="dimmed" mt={4}>
        {resolved && issue.resolved_at
          ? `Resolved ${formatDate(issue.resolved_at)}`
          : `Updated ${formatWhen(issue.updated_at)}`}
        {' · '}
        {issue.entry_count} {issue.entry_count === 1 ? 'entry' : 'entries'}
      </Text>
    </Card>
  )
}

/** A printer's open issues (with "New issue" for managers), or its resolved history. */
export function PrinterIssues({ printer, part }: { printer: Printer; part: 'open' | 'history' }) {
  const isManager = useIsManager()
  const issues = usePrinterIssues(printer.id)
  const [adding, setAdding] = useState(false)

  const open = issues.data?.filter((i) => i.status === 'open') ?? []
  const resolved = issues.data?.filter((i) => i.status === 'resolved') ?? []

  if (part === 'history') {
    if (resolved.length === 0) return null
    return (
      <Stack gap="sm">
        <Title order={3}>History</Title>
        {resolved.map((issue) => (
          <IssueCard key={issue.id} issue={issue} />
        ))}
      </Stack>
    )
  }

  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Title order={3}>Open issues</Title>
        {isManager && (
          <Button h={44} leftSection={<IconPlus size={18} stroke={1.6} />} onClick={() => setAdding(true)}>
            New issue
          </Button>
        )}
      </Group>

      {issues.error && <Alert color="red">Couldn't load issues: {issues.error.message}</Alert>}
      {issues.isPending && <Loader size="sm" />}
      {issues.data && open.length === 0 && <Text c="dimmed">No open issues.</Text>}
      {open.map((issue) => (
        <IssueCard key={issue.id} issue={issue} />
      ))}


      {adding && <NewIssueModal printer={printer} onClose={() => setAdding(false)} />}
    </Stack>
  )
}
