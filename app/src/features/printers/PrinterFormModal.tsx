import { Alert, Button, Group, Modal, Select, Stack, TextInput, Textarea } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { useState, type FormEvent, type ReactNode } from 'react'
import { statusMeta, statusOrder, type PrinterInput, type PrinterStatus } from './api'

const empty: PrinterInput = { name: '', model: '', location: '', status: 'ok', notes: '' }

type Props = {
  opened: boolean
  onClose: () => void
  title: string
  submitLabel: string
  initial?: PrinterInput
  saving: boolean
  error: Error | null
  onSubmit: (values: PrinterInput) => void
  /** Extra actions under the form (archive, delete). */
  footer?: ReactNode
}

/** Add or edit a printer. Mount it only while open so it starts from `initial` each time. */
export function PrinterFormModal({ opened, onClose, title, submitLabel, initial, saving, error, onSubmit, footer }: Props) {
  const isMobile = useMediaQuery('(max-width: 48em)', true)
  const [values, setValues] = useState<PrinterInput>(initial ?? empty)
  const set = (field: keyof PrinterInput) => (value: string) => setValues((v) => ({ ...v, [field]: value }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({
      name: values.name.trim(),
      model: values.model.trim(),
      location: values.location.trim(),
      status: values.status,
      notes: values.notes.trim(),
    })
  }

  return (
    <Modal opened={opened} onClose={onClose} title={title} fullScreen={isMobile} size="lg">
      <form onSubmit={submit}>
        <Stack gap="md">
          <TextInput
            label="Name"
            placeholder="e.g. Prusa MK4 #2"
            required
            maxLength={100}
            data-autofocus
            value={values.name}
            onChange={(e) => set('name')(e.currentTarget.value)}
          />
          <TextInput
            label="Model"
            placeholder="e.g. Original Prusa MK4"
            value={values.model}
            onChange={(e) => set('model')(e.currentTarget.value)}
          />
          <TextInput
            label="Location"
            placeholder="e.g. Room 1.04, left bench"
            value={values.location}
            onChange={(e) => set('location')(e.currentTarget.value)}
          />
          <Select
            label="Status"
            allowDeselect={false}
            data={statusOrder.map((s) => ({ value: s, label: statusMeta[s].label }))}
            value={values.status}
            onChange={(s) => s && setValues((v) => ({ ...v, status: s as PrinterStatus }))}
          />
          <Textarea
            label="Notes"
            description="Settings, quirks, spare parts: anything worth knowing about this printer."
            autosize
            minRows={3}
            value={values.notes}
            onChange={(e) => set('notes')(e.currentTarget.value)}
          />
          {error && <Alert color="red">{error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" h={44} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" h={44} loading={saving} disabled={!values.name.trim()}>
              {submitLabel}
            </Button>
          </Group>
          {footer}
        </Stack>
      </form>
    </Modal>
  )
}
