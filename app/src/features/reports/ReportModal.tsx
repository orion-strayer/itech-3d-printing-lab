import { Alert, Button, Group, Modal, Stack, Text, TextInput, Textarea } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconCircleCheck } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { AttachmentPicker } from '../../components/AttachmentPicker'
import { MB } from '../../lib/media'
import type { Printer } from '../printers/api'
import { useFileReport } from './api'

const NAME_KEY = 'reporter-name'

type Props = {
  printer: Pick<Printer, 'id' | 'name'>
  /** Set when adding to an open issue rather than reporting a new problem. */
  issue?: { id: string; title: string }
  onClose: () => void
}

/** "Report a problem" (or "Add what you saw" on an issue) for anyone, signed in or not. Mount only while open. */
export function ReportModal({ printer, issue, onClose }: Props) {
  const isMobile = useMediaQuery('(max-width: 48em)', true)
  const file = useFileReport()
  const [description, setDescription] = useState('')
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [preparing, setPreparing] = useState(false)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const reporter_name = name.trim()
    localStorage.setItem(NAME_KEY, reporter_name)
    file.mutate({ printer_id: printer.id, issue_id: issue?.id, description: description.trim(), reporter_name, files })
  }

  return (
    <Modal opened onClose={onClose} title={issue ? `Add what you saw · ${issue.title}` : `Report a problem · ${printer.name}`} fullScreen={isMobile} size="lg">
      {file.isSuccess ? (
        <Stack gap="md" align="center" ta="center" py="lg">
          <IconCircleCheck size={48} stroke={1.6} color="var(--mantine-color-green-filled)" />
          <Text fw={500}>Thanks, your report is in.</Text>
          <Text c="dimmed">
            A lab manager will add it to the log. Until then it shows on this {issue ? 'issue' : "printer's page"}.
          </Text>
          <Button h={44} onClick={onClose}>
            Done
          </Button>
        </Stack>
      ) : (
        <form onSubmit={submit}>
          <Stack gap="md">
            <Textarea
              label={issue ? 'What did you see or try?' : "What's wrong?"}
              placeholder={issue ? 'e.g. Happened again on a PLA print' : 'What you saw, and what you were printing'}
              required
              autosize
              minRows={3}
              maxLength={2000}
              data-autofocus
              value={description}
              onChange={(e) => setDescription(e.currentTarget.value)}
            />
            <TextInput
              label="Your name (optional, shown to everyone)"
              maxLength={100}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
            />
            <AttachmentPicker
              files={files}
              onChange={setFiles}
              maxFiles={3}
              maxBytes={50 * MB}
              videos
              disabled={file.isPending}
              onPreparingChange={setPreparing}
            />
            {file.error && <Alert color="red">Couldn't send: {file.error.message}</Alert>}
            <Group justify="flex-end">
              <Button variant="default" h={44} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" h={44} loading={file.isPending} disabled={!description.trim() || preparing}>
                Send report
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  )
}
