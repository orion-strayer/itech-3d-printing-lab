import { ActionIcon, Alert, Badge, Card, Group, Loader, Menu, SegmentedControl, Stack, Tabs, Text, Title } from '@mantine/core'
import { IconCheck, IconDots, IconRotate, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { ReportCard } from '../features/reports/ReportCard'
import { useInboxCount, useInboxReports } from '../features/reports/api'
import {
  useDeleteFeedback,
  useFeedback,
  useSetFeedbackStatus,
  type Feedback,
  type FeedbackStatus,
} from '../features/feedback/api'
import { useAuth, useProfile } from '../lib/auth'
import { formatDateTime, formatWhen } from '../lib/format'

/** Managers: problem reports to sort into issues, and feedback on the app. */
export function Inbox() {
  const { loading, session } = useAuth()
  const profile = useProfile()
  const count = useInboxCount()
  const [tab, setTab] = useState<string | null>('reports')

  const header = <Title order={2}>Inbox</Title>
  if (loading || (session && profile.isPending)) {
    return (
      <Stack gap="md" maw={640}>
        {header}
        <Loader size="sm" />
      </Stack>
    )
  }
  if (profile.data?.role !== 'manager') {
    return (
      <Stack gap="md" maw={640}>
        {header}
        <Alert color="gray">Only lab managers can see the inbox.</Alert>
      </Stack>
    )
  }

  return (
    <Stack gap="md" maw={640}>
      {header}
      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Tabs.List grow>
          <Tabs.Tab value="reports" h={44} rightSection={<CountBadge n={count.data?.reports} />}>
            Reports
          </Tabs.Tab>
          <Tabs.Tab value="feedback" h={44} rightSection={<CountBadge n={count.data?.feedback} />}>
            Feedback
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="reports" pt="md">
          <ReportsInbox />
        </Tabs.Panel>
        <Tabs.Panel value="feedback" pt="md">
          <FeedbackInbox />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  )
}

function CountBadge({ n }: { n?: number }) {
  if (!n) return null
  return (
    <Badge size="sm" color="orange" circle={n < 10}>
      {n}
    </Badge>
  )
}

function ReportsInbox() {
  const [view, setView] = useState('new')
  const reports = useInboxReports(view === 'handled')
  return (
    <Stack gap="sm">
      <SegmentedControl
        fullWidth
        data={[
          { value: 'new', label: 'New' },
          { value: 'handled', label: 'Handled' },
        ]}
        value={view}
        onChange={setView}
      />
      {reports.error && <Alert color="red">Couldn't load reports: {reports.error.message}</Alert>}
      {reports.isPending && <Loader size="sm" />}
      {reports.data?.length === 0 && (
        <Text c="dimmed">{view === 'new' ? 'No new reports. All sorted.' : 'Nothing handled yet.'}</Text>
      )}
      {reports.data?.map((report) => (
        <ReportCard key={report.id} report={report} showPrinter />
      ))}
    </Stack>
  )
}

function FeedbackInbox() {
  const [status, setStatus] = useState<FeedbackStatus>('new')
  const feedback = useFeedback(status)
  return (
    <Stack gap="sm">
      <SegmentedControl
        fullWidth
        data={[
          { value: 'new', label: 'New' },
          { value: 'done', label: 'Done' },
        ]}
        value={status}
        onChange={(s) => setStatus(s as FeedbackStatus)}
      />
      {feedback.error && <Alert color="red">Couldn't load feedback: {feedback.error.message}</Alert>}
      {feedback.isPending && <Loader size="sm" />}
      {feedback.data?.length === 0 && (
        <Text c="dimmed">{status === 'new' ? 'No new feedback.' : 'Nothing marked done yet.'}</Text>
      )}
      {feedback.data?.map((item) => (
        <FeedbackCard key={item.id} item={item} />
      ))}
    </Stack>
  )
}

/** "Chrome on Android" style summary of a user agent; the full string is in the tooltip. */
function browserName(ua: string) {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser'
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : ''
  return os ? `${browser} on ${os}` : browser
}

function FeedbackCard({ item }: { item: Feedback }) {
  const setStatus = useSetFeedbackStatus()
  const remove = useDeleteFeedback()
  const done = item.status === 'done'
  const error = setStatus.error ?? remove.error

  return (
    <Card withBorder padding="md">
      <Group justify="space-between" wrap="nowrap" mb={6} align="flex-start">
        <Text size="sm" c="dimmed" title={formatDateTime(item.created_at)} style={{ minWidth: 0 }}>
          {formatWhen(item.created_at)} · {item.author?.name ?? 'Not signed in'}
        </Text>
        <Menu position="bottom-end">
          <Menu.Target>
            <ActionIcon variant="subtle" color="gray" size={44} aria-label="Feedback actions" m={-10} style={{ flexShrink: 0 }}>
              <IconDots size={20} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              py="sm"
              leftSection={done ? <IconRotate size={18} stroke={1.6} /> : <IconCheck size={18} stroke={1.6} />}
              onClick={() => setStatus.mutate({ id: item.id, status: done ? 'new' : 'done' })}
            >
              {done ? 'Back to new' : 'Mark done'}
            </Menu.Item>
            <Menu.Item
              py="sm"
              color="red"
              leftSection={<IconTrash size={18} stroke={1.6} />}
              onClick={() => {
                if (window.confirm('Delete this feedback? This can’t be undone.')) remove.mutate(item.id)
              }}
            >
              Delete
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.message}</Text>
      <Text size="xs" c="dimmed" mt="sm" title={item.user_agent} style={{ overflowWrap: 'anywhere' }}>
        {item.page_url || '/'} · {browserName(item.user_agent)}
      </Text>
      {error && (
        <Alert color="red" mt="sm">
          {error.message}
        </Alert>
      )}
    </Card>
  )
}
