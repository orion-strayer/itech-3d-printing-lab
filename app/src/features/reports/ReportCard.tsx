import { Alert, Anchor, Badge, Button, Card, Group, Modal, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconCheck, IconTrash, IconX } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { AttachmentGallery } from '../../components/AttachmentGallery'
import { useIsManager } from '../../lib/auth'
import { formatDateTime, formatWhen } from '../../lib/format'
import { usePrinterIssues } from '../issues/api'
import { statusMeta, statusOrder, usePrinter, type PrinterStatus } from '../printers/api'
import { useAcceptReport, useDeleteReport, useSetReportStatus, type Report, type ReportWithPrinter } from './api'

const statusBadge = {
  new: { label: 'New', color: 'orange' },
  accepted: { label: 'Accepted', color: 'green' },
  dismissed: { label: 'Dismissed', color: 'gray' },
} as const

type CardProps = {
  report: Report | ReportWithPrinter
  /** Inbox: show which printer (and issue) the report is about. */
  showPrinter?: boolean
  /** Issue page: managers add the report to this issue's log in one tap. */
  quickAdd?: boolean
}

/** One report. Managers get Accept / Dismiss (new) or Back to new / Delete (dismissed). */
export function ReportCard({ report, showPrinter, quickAdd }: CardProps) {
  const isManager = useIsManager()
  const setStatus = useSetReportStatus()
  const remove = useDeleteReport()
  const add = useAcceptReport()
  const [accepting, setAccepting] = useState(false)
  const printer = 'printer' in report ? report.printer : null
  const issue = 'issue' in report ? report.issue : null
  const badge = statusBadge[report.status]
  const error = setStatus.error ?? remove.error ?? add.error

  return (
    <Card withBorder padding="md">
      <Group justify="space-between" wrap="nowrap" mb={6} align="flex-start">
        <Text size="sm" c="dimmed" title={formatDateTime(report.created_at)} style={{ minWidth: 0 }}>
          {showPrinter && printer && (
            <>
              <Anchor component={Link} to={`/printers/${printer.id}`} size="sm" fw={500}>
                {printer.name}
              </Anchor>
              {' · '}
            </>
          )}
          {formatWhen(report.created_at)}
          {report.reporter_name ? ` · ${report.reporter_name}` : ''}
        </Text>
        {report.status !== 'new' && (
          <Badge color={badge.color} variant="light" style={{ flexShrink: 0 }}>
            {badge.label}
          </Badge>
        )}
      </Group>
      {showPrinter && issue && report.status === 'new' && (
        <Text size="sm" mb={4}>
          About{' '}
          <Anchor component={Link} to={`/issues/${issue.id}`} size="sm">
            {issue.title}
          </Anchor>
        </Text>
      )}
      <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{report.description}</Text>
      <AttachmentGallery attachments={report.attachments} />

      {report.status === 'accepted' && report.issue_id && (
        <Anchor component={Link} to={`/issues/${report.issue_id}`} size="sm" mt="sm" display="inline-block" py={6}>
          Open the issue
        </Anchor>
      )}

      {isManager && report.status === 'new' && (
        <Group gap="sm" grow mt="md">
          <Button
            variant="default"
            h={44}
            leftSection={<IconX size={18} stroke={1.6} />}
            loading={setStatus.isPending}
            onClick={() => setStatus.mutate({ id: report.id, status: 'dismissed' })}
          >
            Dismiss
          </Button>
          {quickAdd && report.issue_id ? (
            <Button
              h={44}
              leftSection={<IconCheck size={18} stroke={1.6} />}
              loading={add.isPending}
              onClick={() => add.mutate({ report, target: { kind: 'existing', issueId: report.issue_id! } })}
            >
              Add to log
            </Button>
          ) : (
            <Button h={44} leftSection={<IconCheck size={18} stroke={1.6} />} onClick={() => setAccepting(true)}>
              Accept
            </Button>
          )}
        </Group>
      )}
      {isManager && report.status === 'dismissed' && (
        <Group gap="sm" grow mt="md">
          <Button
            variant="default"
            h={44}
            loading={setStatus.isPending}
            onClick={() => setStatus.mutate({ id: report.id, status: 'new' })}
          >
            Back to new
          </Button>
          <Button
            variant="light"
            color="red"
            h={44}
            leftSection={<IconTrash size={18} stroke={1.6} />}
            loading={remove.isPending}
            onClick={() => {
              if (window.confirm('Delete this report and its photos? This can’t be undone.')) remove.mutate(report)
            }}
          >
            Delete
          </Button>
        </Group>
      )}
      {error && (
        <Alert color="red" mt="sm">
          {error.message}
        </Alert>
      )}

      {accepting && <AcceptReportModal report={report} onClose={() => setAccepting(false)} />}
    </Card>
  )
}

/** Accept a report into a new issue or one of the printer's open issues. Mount only while open. */
function AcceptReportModal({ report, onClose }: { report: Report; onClose: () => void }) {
  const isMobile = useMediaQuery('(max-width: 48em)', true)
  const navigate = useNavigate()
  const accept = useAcceptReport()
  const printer = usePrinter(report.printer_id)
  const issues = usePrinterIssues(report.printer_id)
  const open = issues.data?.filter((i) => i.status === 'open') ?? []

  const [choice, setChoice] = useState<'new' | 'existing' | null>(null)
  const [title, setTitle] = useState(() => report.description.split('\n')[0].slice(0, 120))
  const [picked, setPicked] = useState<string | null>(null)
  // The reporter's issue is preselected while it's still open.
  const suggested = open.some((i) => i.id === report.issue_id) ? report.issue_id : null
  const mode = choice ?? (suggested ? 'existing' : 'new')
  const issueId = picked ?? suggested
  const [status, setStatus] = useState<PrinterStatus | null>(null)
  const current = printer.data?.status
  const chosenStatus = status ?? (current === 'ok' ? 'degraded' : current) ?? 'degraded'

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const target =
      mode === 'new'
        ? { kind: 'new' as const, title: title.trim(), printerStatus: chosenStatus === current ? undefined : chosenStatus }
        : { kind: 'existing' as const, issueId: issueId! }
    // mutateAsync, not mutate's onSuccess: the accepted report leaves the list and this card unmounts first.
    accept
      .mutateAsync({ report, target })
      .then((id) => navigate(`/issues/${id}`))
      .catch(() => undefined) // shown from accept.error
  }

  return (
    <Modal opened onClose={onClose} title="Accept report" fullScreen={isMobile} size="lg">
      <form onSubmit={submit}>
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            The report's text, name and photos are added to the issue's log as a note.
          </Text>
          <SegmentedControl
            fullWidth
            data={[
              { value: 'new', label: 'New issue' },
              { value: 'existing', label: 'Open issue', disabled: open.length === 0 },
            ]}
            value={mode}
            onChange={(m) => setChoice(m as 'new' | 'existing')}
          />
          {mode === 'new' ? (
            <>
              <TextInput
                label="Issue title"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.currentTarget.value)}
              />
              <Stack gap={4}>
                <Text size="sm" fw={500}>
                  Printer status
                </Text>
                <SegmentedControl
                  fullWidth
                  orientation={isMobile ? 'vertical' : 'horizontal'}
                  data={statusOrder.map((s) => ({ value: s, label: statusMeta[s].label }))}
                  value={chosenStatus}
                  onChange={(s) => setStatus(s as PrinterStatus)}
                />
              </Stack>
            </>
          ) : (
            <Select
              label="Add to"
              placeholder="Pick an open issue"
              required
              data={open.map((i) => ({ value: i.id, label: i.title }))}
              value={issueId}
              onChange={setPicked}
              allowDeselect={false}
              comboboxProps={{ withinPortal: true }}
            />
          )}
          {accept.error && <Alert color="red">Couldn't accept: {accept.error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" h={44} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              h={44}
              loading={accept.isPending}
              disabled={mode === 'new' ? !title.trim() || !printer.data : !issueId}
            >
              Accept
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
