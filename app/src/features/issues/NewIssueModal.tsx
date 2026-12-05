import { Alert, Button, Group, Modal, SegmentedControl, Stack, Text, TextInput, Textarea } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { statusMeta, statusOrder, type Printer, type PrinterStatus } from '../printers/api'
import { useCreateIssue } from './api'

/** Start a new issue on a printer, optionally changing the printer's status. Mount only while open. */
export function NewIssueModal({ printer, onClose }: { printer: Printer; onClose: () => void }) {
  const isMobile = useMediaQuery('(max-width: 48em)', true)
  const create = useCreateIssue()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<PrinterStatus>(printer.status === 'ok' ? 'degraded' : printer.status)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate(
      {
        printer_id: printer.id,
        title: title.trim(),
        description: description.trim(),
        printerStatus: status === printer.status ? undefined : status,
      },
      { onSuccess: (id) => void navigate(`/issues/${id}`) },
    )
  }

  return (
    <Modal opened onClose={onClose} title={`New issue · ${printer.name}`} fullScreen={isMobile} size="lg">
      <form onSubmit={submit}>
        <Stack gap="md">
          <TextInput
            label="What's wrong?"
            placeholder="e.g. Layer shift above 5 cm"
            required
            maxLength={200}
            data-autofocus
            value={title}
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
          <Textarea
            label="Details (optional)"
            placeholder="What you saw, which file, which filament…"
            autosize
            minRows={2}
            value={description}
            onChange={(e) => setDescription(e.currentTarget.value)}
          />
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Printer status
            </Text>
            <SegmentedControl
              fullWidth
              orientation={isMobile ? 'vertical' : 'horizontal'}
              data={statusOrder.map((s) => ({ value: s, label: statusMeta[s].label }))}
              value={status}
              onChange={(s) => setStatus(s as PrinterStatus)}
            />
          </Stack>
          {create.error && <Alert color="red">{create.error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" h={44} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" h={44} loading={create.isPending} disabled={!title.trim()}>
              Open issue
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
