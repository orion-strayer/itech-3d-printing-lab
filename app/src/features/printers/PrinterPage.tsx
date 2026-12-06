import { Alert, Anchor, Button, Divider, Group, Loader, Menu, Modal, Stack, Text, Title } from '@mantine/core'
import { IconArchive, IconChevronLeft, IconPencil, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useIsManager } from '../../lib/auth'
import { PrinterIssues } from '../issues/PrinterIssues'
import { PrinterReports, ReportButton } from '../reports/PrinterReports'
import { PrinterFormModal } from './PrinterFormModal'
import { StatusBadge } from './StatusBadge'
import { statusMeta, statusOrder, useDeletePrinter, usePrinter, useUpdatePrinter, type Printer } from './api'

function BackLink() {
  return (
    <Anchor component={Link} to="/printers" size="sm" display="inline-flex" style={{ alignItems: 'center', gap: 4 }} py={6}>
      <IconChevronLeft size={16} /> Printers
    </Anchor>
  )
}

export function PrinterPage() {
  const { id = '' } = useParams()
  const printer = usePrinter(id)

  if (printer.isPending) return <Loader size="sm" />
  if (printer.error) return <Alert color="red">Couldn't load this printer: {printer.error.message}</Alert>
  if (!printer.data) {
    return (
      <Stack gap="md" maw={640}>
        <BackLink />
        <Title order={2}>Printer not found</Title>
        <Text c="dimmed">It may have been deleted, or the link is wrong.</Text>
      </Stack>
    )
  }
  return <PrinterDetails printer={printer.data} />
}

function PrinterDetails({ printer }: { printer: Printer }) {
  const isManager = useIsManager()
  const update = useUpdatePrinter(printer.id)
  const [editing, setEditing] = useState(false)

  return (
    <Stack gap="md" maw={640}>
      <BackLink />

      {printer.archived && (
        <Alert color="gray" icon={<IconArchive size={18} />}>
          This printer is archived: it's hidden from the printer list but its history is kept.
        </Alert>
      )}

      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Title order={2} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {printer.name}
          </Title>
          <StatusBadge status={printer.status} size="lg" mt={6} />
        </Group>
        {(printer.model || printer.location) && (
          <Text c="dimmed">{[printer.model, printer.location].filter(Boolean).join(' · ')}</Text>
        )}
      </Stack>

      {isManager && (
        <Group gap="sm" grow>
          <Menu position="bottom-start" width={220}>
            <Menu.Target>
              <Button variant="default" h={44} loading={update.isPending}>
                Change status
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {statusOrder.map((status) => {
                const meta = statusMeta[status]
                const Icon = meta.icon
                return (
                  <Menu.Item
                    key={status}
                    py="sm"
                    disabled={status === printer.status}
                    leftSection={<Icon size={18} stroke={1.6} color={`var(--mantine-color-${meta.color}-filled)`} />}
                    onClick={() => update.mutate({ status })}
                  >
                    {meta.label}
                  </Menu.Item>
                )
              })}
            </Menu.Dropdown>
          </Menu>
          <Button variant="default" h={44} leftSection={<IconPencil size={18} stroke={1.6} />} onClick={() => setEditing(true)}>
            Edit
          </Button>
        </Group>
      )}
      {update.error && !editing && <Alert color="red">Couldn't save: {update.error.message}</Alert>}

      {!printer.archived && <ReportButton printer={printer} />}

      {/* Open issues first: the quick log starts here. */}
      <PrinterIssues printer={printer} part="open" />
      <PrinterReports printer={printer} />

      {printer.notes && (
        <Stack gap={4}>
          <Title order={3}>Notes</Title>
          <Text style={{ whiteSpace: 'pre-wrap' }}>{printer.notes}</Text>
        </Stack>
      )}

      <PrinterIssues printer={printer} part="history" />

      {editing && (
        <PrinterFormModal
          opened
          onClose={() => {
            setEditing(false)
            update.reset()
          }}
          title="Edit printer"
          submitLabel="Save"
          initial={printer}
          saving={update.isPending}
          error={update.error}
          onSubmit={(values) => update.mutate(values, { onSuccess: () => setEditing(false) })}
          footer={<DangerZone printer={printer} onDone={() => setEditing(false)} />}
        />
      )}
    </Stack>
  )
}

/** Archive / unarchive and delete, at the bottom of the edit form. */
function DangerZone({ printer, onDone }: { printer: Printer; onDone: () => void }) {
  const archive = useUpdatePrinter(printer.id)
  const remove = useDeletePrinter(printer.id)
  const navigate = useNavigate()
  const [confirmDelete, setConfirmDelete] = useState(false)

  return (
    <>
      <Divider mt="md" />
      <Text size="sm" c="dimmed">
        Archive a printer that has left the lab: it disappears from the list, its history stays. Only a
        printer with no issues can be deleted.
      </Text>
      <Group gap="sm" grow>
        <Button
          variant="default"
          h={44}
          leftSection={<IconArchive size={18} stroke={1.6} />}
          loading={archive.isPending}
          onClick={() => archive.mutate({ archived: !printer.archived }, { onSuccess: onDone })}
        >
          {printer.archived ? 'Unarchive' : 'Archive'}
        </Button>
        <Button
          variant="light"
          color="red"
          h={44}
          leftSection={<IconTrash size={18} stroke={1.6} />}
          onClick={() => setConfirmDelete(true)}
        >
          Delete
        </Button>
      </Group>
      {archive.error && <Alert color="red">{archive.error.message}</Alert>}

      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete printer?" centered>
        <Stack gap="md">
          <Text>
            “{printer.name}” will be deleted for good. This can't be undone.
          </Text>
          {remove.error && <Alert color="red">{remove.error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" h={44} onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              color="red"
              h={44}
              loading={remove.isPending}
              onClick={() => remove.mutate(undefined, { onSuccess: () => void navigate('/printers') })}
            >
              Delete
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}
