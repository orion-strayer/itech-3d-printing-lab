import { Alert, Anchor, Button, Divider, Group, Loader, Menu, Modal, Stack, Tabs, Text, TextInput, Textarea, Title } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconChevronLeft, IconCircleCheck, IconDots, IconNotes, IconPencil, IconRotate, IconStethoscope, IconTrash } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useIsManager } from '../../lib/auth'
import { formatDate, formatDateTime, suggestTitle } from '../../lib/format'
import { StatusBadge } from '../printers/StatusBadge'
import { ReportButton } from '../reports/PrinterReports'
import { IssueReports } from '../reports/IssueReports'
import { SplitPane } from '../../components/SplitPane'
import { useDiagnosis } from '../diagnosis/api'
import { DiagnosisPanel } from '../diagnosis/DiagnosisPanel'
import { Assistant } from './Assistant'
import classes from './IssuePage.module.css'
import { IssueStatusBadge } from './IssueStatusBadge'
import { EntryComposer, Timeline } from './Timeline'
import { useDeleteIssue, useEntries, useIssue, useUpdateIssue, type IssueWithPrinter } from './api'

export function IssuePage() {
  const { id = '' } = useParams()
  const issue = useIssue(id)

  if (issue.isPending) return <Loader size="sm" />
  if (issue.error) return <Alert color="red">Couldn't load this issue: {issue.error.message}</Alert>
  if (!issue.data) {
    return (
      <Stack gap="md" maw={640}>
        <Anchor component={Link} to="/printers" size="sm">
          Printers
        </Anchor>
        <Title order={2}>Issue not found</Title>
        <Text c="dimmed">It may have been deleted, or the link is wrong.</Text>
      </Stack>
    )
  }
  return <IssueDetails issue={issue.data} />
}

function IssueDetails({ issue }: { issue: IssueWithPrinter }) {
  const isManager = useIsManager()
  const [dialog, setDialog] = useState<'resolve' | 'edit' | null>(null)
  const update = useUpdateIssue(issue.id)
  const resolved = issue.status === 'resolved'
  const diagnosis = useDiagnosis(issue.id)
  // Laptop: log and troubleshooter side by side under a shared header. Phone: one column.
  const wide = useMediaQuery('(min-width: 75em)', false)
  const hasTroubleshooter = isManager || !!diagnosis.data
  const [phoneTab, setPhoneTab] = useState('log')

  const header = (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap">
        <Anchor
          component={Link}
          to={`/printers/${issue.printer.id}`}
          size="sm"
          display="inline-flex"
          style={{ alignItems: 'center', gap: 4, minWidth: 0 }}
          py={6}
        >
          <IconChevronLeft size={16} style={{ flexShrink: 0 }} />
          <Text span inherit truncate>
            {issue.printer.name}
          </Text>
        </Anchor>
        <StatusBadge status={issue.printer.status} />
      </Group>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Title order={2} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {issue.title}
        </Title>
        <Group gap={4} wrap="nowrap" mt={4} style={{ flexShrink: 0 }}>
          <IssueStatusBadge status={issue.status} size="lg" />
          {isManager && (
            <Menu position="bottom-end">
              <Menu.Target>
                <Button variant="subtle" color="gray" w={44} h={44} p={0} aria-label="Issue actions">
                  <IconDots size={20} />
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item py="sm" leftSection={<IconPencil size={18} stroke={1.6} />} onClick={() => setDialog('edit')}>
                  Edit or delete issue
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      </Group>
      <Text size="sm" c="dimmed" title={formatDateTime(issue.created_at)}>
        Opened {formatDate(issue.created_at)}
        {issue.author?.name ? ` by ${issue.author.name}` : ''}
      </Text>
    </Stack>
  )

  const summary = (
    <>
      {issue.description && <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{issue.description}</Text>}

      {resolved && (
        <Alert color="green" icon={<IconCircleCheck size={20} />} title={`Resolved${issue.resolved_at ? ` ${formatDate(issue.resolved_at)}` : ''}`}>
          {issue.resolution}
        </Alert>
      )}

      {isManager &&
        (resolved ? (
          <Button
            variant="default"
            h={44}
            leftSection={<IconRotate size={18} stroke={1.6} />}
            loading={update.isPending}
            onClick={() => update.mutate({ status: 'open', resolved_at: null })}
          >
            Reopen issue
          </Button>
        ) : (
          <Button
            variant="light"
            color="green"
            h={44}
            leftSection={<IconCircleCheck size={18} stroke={1.6} />}
            onClick={() => setDialog('resolve')}
          >
            Resolve issue
          </Button>
        ))}
      {update.error && dialog === null && <Alert color="red">Couldn't save: {update.error.message}</Alert>}
    </>
  )

  const log = (
    <>
      <Title order={3}>Log</Title>
      {isManager && !resolved && <Assistant issueId={issue.id} />}
      {isManager && <EntryComposer issueId={issue.id} />}
      {/* Lab users add what they saw as a report; a manager adds it to the log with one tap. */}
      {!isManager && !resolved && <ReportButton printer={issue.printer} issue={issue} />}
      <IssueReports issueId={issue.id} />
      <Timeline issueId={issue.id} />
    </>
  )

  const troubleshooter = <DiagnosisPanel issueId={issue.id} printerStatus={issue.printer.status} isManager={isManager} />

  const dialogs = (
    <>
      {dialog === 'resolve' && <ResolveModal issue={issue} onClose={() => setDialog(null)} />}
      {dialog === 'edit' && <EditIssueModal issue={issue} onClose={() => setDialog(null)} />}
    </>
  )

  if (wide && hasTroubleshooter) {
    return (
      <Stack gap="md" className={classes.wide}>
        {header}
        <SplitPane
          storageKey="issue-split"
          leftLabel="log"
          rightLabel="troubleshooter"
          left={
            <Stack gap="md">
              {summary}
              <Divider />
              {log}
            </Stack>
          }
          right={troubleshooter}
        />
        {dialogs}
      </Stack>
    )
  }

  // Phone and narrow screens: switch between the log and the troubleshooter with tabs.
  if (hasTroubleshooter) {
    return (
      <Stack gap="md" maw={720}>
        {header}
        <Tabs value={phoneTab} onChange={(v) => setPhoneTab(v ?? 'log')}>
          <Tabs.List grow>
            <Tabs.Tab value="log" leftSection={<IconNotes size={18} stroke={1.6} />} h={44}>
              Log
            </Tabs.Tab>
            <Tabs.Tab value="troubleshooter" leftSection={<IconStethoscope size={18} stroke={1.6} />} h={44}>
              Troubleshooter
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="log" pt="md">
            <Stack gap="md">
              {summary}
              <Divider />
              {log}
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="troubleshooter" pt="md">
            {troubleshooter}
          </Tabs.Panel>
        </Tabs>
        {dialogs}
      </Stack>
    )
  }

  return (
    <Stack gap="md" maw={720}>
      {header}
      {summary}
      <Divider />
      {log}
      {dialogs}
    </Stack>
  )
}

/** Resolve with a one-line summary; suggests the latest Fix entry. Once fixed, the title by default
 *  names the fix (the symptoms stay in the description). */
function ResolveModal({ issue, onClose }: { issue: IssueWithPrinter; onClose: () => void }) {
  const entries = useEntries(issue.id)
  const update = useUpdateIssue(issue.id)
  const latestFix = entries.data?.find((e) => e.kind === 'fix')?.body.split('\n')[0] ?? ''
  const [summary, setSummary] = useState(issue.resolution || latestFix)
  const [editedTitle, setEditedTitle] = useState<string | null>(null)
  const title = editedTitle ?? (summary.trim() ? suggestTitle(summary) : issue.title)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    update.mutate(
      { status: 'resolved', resolution: summary.trim(), resolved_at: new Date().toISOString(), title: title.trim() || issue.title },
      { onSuccess: onClose },
    )
  }

  return (
    <Modal opened onClose={onClose} title="Resolve issue" centered>
      <form onSubmit={submit}>
        <Stack gap="md">
          <TextInput
            label="What fixed it? (one line)"
            description="Shown on the printer page so the next person finds it quickly."
            placeholder="e.g. Tightened the Y belt and re-ran the calibration"
            required
            data-autofocus
            value={summary}
            onChange={(e) => setSummary(e.currentTarget.value)}
          />
          <TextInput
            label="Title"
            description={`Now names the fix. Was: ${issue.title}`}
            maxLength={200}
            value={title}
            onChange={(e) => setEditedTitle(e.currentTarget.value)}
          />
          {issue.printer.status !== 'ok' && (
            <Text size="sm" c="dimmed">
              The printer is still marked {issue.printer.status === 'maintenance' ? 'Maintenance' : issue.printer.status === 'down' ? 'Down' : 'Degraded'}.
              Change it on the printer page if it's working again.
            </Text>
          )}
          {update.error && <Alert color="red">{update.error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" h={44} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" color="green" h={44} loading={update.isPending} disabled={!summary.trim()}>
              Resolve
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

function EditIssueModal({ issue, onClose }: { issue: IssueWithPrinter; onClose: () => void }) {
  const isMobile = useMediaQuery('(max-width: 48em)', true)
  const update = useUpdateIssue(issue.id)
  const remove = useDeleteIssue(issue.id)
  const navigate = useNavigate()
  const [title, setTitle] = useState(issue.title)
  const [description, setDescription] = useState(issue.description)
  const [resolution, setResolution] = useState(issue.resolution)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    update.mutate(
      {
        title: title.trim(),
        description: description.trim(),
        ...(issue.status === 'resolved' ? { resolution: resolution.trim() } : {}),
      },
      { onSuccess: onClose },
    )
  }

  const deleteIssue = () => {
    if (!window.confirm('Delete this issue and its whole log? This can’t be undone.')) return
    remove.mutate(undefined, { onSuccess: () => void navigate(`/printers/${issue.printer.id}`) })
  }

  return (
    <Modal opened onClose={onClose} title="Edit issue" fullScreen={isMobile} size="lg">
      <form onSubmit={submit}>
        <Stack gap="md">
          <TextInput label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
          <Textarea label="Details" autosize minRows={2} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
          {issue.status === 'resolved' && (
            <TextInput label="What fixed it?" value={resolution} onChange={(e) => setResolution(e.currentTarget.value)} />
          )}
          {(update.error || remove.error) && <Alert color="red">{(update.error ?? remove.error)?.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" h={44} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" h={44} loading={update.isPending} disabled={!title.trim()}>
              Save
            </Button>
          </Group>
          <Divider mt="md" />
          <Button
            variant="light"
            color="red"
            h={44}
            leftSection={<IconTrash size={18} stroke={1.6} />}
            loading={remove.isPending}
            onClick={deleteIssue}
          >
            Delete issue
          </Button>
        </Stack>
      </form>
    </Modal>
  )
}
