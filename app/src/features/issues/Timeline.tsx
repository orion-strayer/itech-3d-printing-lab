import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Menu,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Textarea,
  Timeline as MantineTimeline,
} from '@mantine/core'
import { IconDots, IconPencil, IconTrash } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { AttachmentGallery } from '../../components/AttachmentGallery'
import { AttachmentPicker } from '../../components/AttachmentPicker'
import { RichText } from '../../components/RichText'
import { useIsManager } from '../../lib/auth'
import { formatDateTime, formatDay, formatTime, fromLocalInput, toLocalInput } from '../../lib/format'
import { MB, removeAttachments, uploadFiles } from '../../lib/media'
import {
  entryKindMeta,
  manualKinds,
  useAddEntry,
  useDeleteEntry,
  useEntries,
  useUpdateEntry,
  type Entry,
  type EntryKind,
} from './api'

const kindOptions = manualKinds.map((k) => ({ value: k, label: entryKindMeta[k].label }))

/** Add a Note / Tried / Result / Fix to an issue. Kept short for the phone quick-log. */
export function EntryComposer({ issueId }: { issueId: string }) {
  const add = useAddEntry(issueId)
  const [kind, setKind] = useState<EntryKind>('note')
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [preparing, setPreparing] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const busy = add.isPending || uploading !== null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setUploadError(null)
    let attachments: Awaited<ReturnType<typeof uploadFiles>> = []
    if (files.length) {
      setUploading(`Uploading 1 of ${files.length}…`)
      try {
        attachments = await uploadFiles('media', issueId, files, (done) =>
          setUploading(done < files.length ? `Uploading ${done + 1} of ${files.length}…` : 'Saving…'),
        )
      } catch (error) {
        setUploadError((error as Error).message)
        setUploading(null)
        return
      }
    }
    add.mutate(
      { kind, body: body.trim(), attachments },
      {
        onSuccess: () => {
          setBody('')
          setKind('note')
          setFiles([])
        },
        onError: () => void removeAttachments(attachments),
        onSettled: () => setUploading(null),
      },
    )
  }

  return (
    <Card withBorder padding="md">
      <form onSubmit={(e) => void submit(e)}>
        <Stack gap="sm">
          <SegmentedControl fullWidth data={kindOptions} value={kind} onChange={(k) => setKind(k as EntryKind)} />
          <Textarea
            aria-label="Entry text"
            placeholder={placeholders[kind]}
            description="Start lines with “- ” for a list; indent for a sub-list."
            autosize
            minRows={2}
            value={body}
            onChange={(e) => setBody(e.currentTarget.value)}
          />
          <AttachmentPicker files={files} onChange={setFiles} maxFiles={6} maxBytes={50 * MB} videos disabled={busy} onPreparingChange={setPreparing} />
          {(uploadError || add.error) && <Alert color="red">Couldn't save: {uploadError ?? add.error?.message}</Alert>}
          <Button type="submit" h={44} loading={busy} disabled={preparing || (!body.trim() && files.length === 0)}>
            Add {entryKindMeta[kind].label.toLowerCase()}
          </Button>
          {uploading && (
            <Text size="sm" c="dimmed" ta="center">
              {uploading}
            </Text>
          )}
        </Stack>
      </form>
    </Card>
  )
}

const placeholders: Record<EntryKind, string> = {
  note: 'What did you notice?',
  tried: 'What did you try?',
  result: 'What happened after?',
  fix: 'What fixed it?',
  ai: '',
}

export function KindBadge({ kind }: { kind: EntryKind }) {
  const meta = entryKindMeta[kind]
  return (
    <Badge color={meta.color} variant={kind === 'note' ? 'outline' : 'light'}>
      {meta.label}
    </Badge>
  )
}

function EntryBody({ entry }: { entry: Entry }) {
  const isManager = useIsManager()
  const update = useUpdateEntry()
  const remove = useDeleteEntry()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(entry.body)
  const [kind, setKind] = useState(entry.kind)
  const [when, setWhen] = useState(toLocalInput(entry.created_at))
  const edited = new Date(entry.updated_at).getTime() - new Date(entry.created_at).getTime() > 60_000

  return (
    <Box>
      <Group justify="space-between" wrap="nowrap" mb={6} mih={28}>
        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
          <KindBadge kind={entry.kind} />
          <Text size="sm" c="dimmed" title={formatDateTime(entry.created_at)} truncate>
            {formatTime(entry.created_at)}
            {entry.author?.name ? ` · ${entry.author.name}` : ''}
            {edited ? ' · edited' : ''}
          </Text>
        </Group>
        {isManager && !editing && (
          <Menu position="bottom-end">
            <Menu.Target>
              <ActionIcon variant="subtle" color="gray" size={44} aria-label="Entry actions" style={{ flexShrink: 0 }} m={-10}>
                <IconDots size={20} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item py="sm" leftSection={<IconPencil size={18} stroke={1.6} />} onClick={() => setEditing(true)}>
                Edit
              </Menu.Item>
              <Menu.Item
                py="sm"
                color="red"
                leftSection={<IconTrash size={18} stroke={1.6} />}
                onClick={() => {
                  if (window.confirm('Delete this entry and its photos? This can’t be undone.')) remove.mutate(entry)
                }}
              >
                Delete
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>

      {editing ? (
        <Stack gap="sm">
          {entry.kind !== 'ai' && (
            <SegmentedControl fullWidth data={kindOptions} value={kind} onChange={(k) => setKind(k as EntryKind)} />
          )}
          <Textarea aria-label="Entry text" autosize minRows={2} value={draft} onChange={(e) => setDraft(e.currentTarget.value)} />
          <TextInput
            type="datetime-local"
            label="Date and time"
            description="Change it for something that happened earlier."
            value={when}
            onChange={(e) => setWhen(e.currentTarget.value)}
          />
          {update.error && <Alert color="red">Couldn't save: {update.error.message}</Alert>}
          <Group justify="flex-end">
            <Button
              variant="default"
              h={44}
              onClick={() => {
                setEditing(false)
                setDraft(entry.body)
                setKind(entry.kind)
                setWhen(toLocalInput(entry.created_at))
              }}
            >
              Cancel
            </Button>
            <Button
              h={44}
              loading={update.isPending}
              disabled={(!draft.trim() && entry.attachments.length === 0) || !fromLocalInput(when)}
              onClick={() => {
                const createdAt = fromLocalInput(when)
                const dateChanged = createdAt && when !== toLocalInput(entry.created_at)
                update.mutate(
                  { id: entry.id, kind, body: draft.trim(), ...(dateChanged ? { created_at: createdAt } : {}) },
                  { onSuccess: () => setEditing(false) },
                )
              }}
            >
              Save
            </Button>
          </Group>
        </Stack>
      ) : (
        entry.body && (
          <Stack gap={4}>
            <RichText text={entry.body} />
          </Stack>
        )
      )}
      <AttachmentGallery attachments={entry.attachments} />
      {remove.error && <Alert color="red" mt="sm">Couldn't delete: {remove.error.message}</Alert>}
    </Box>
  )
}

/** An issue's entries as a timeline, newest first, grouped by day. */
export function Timeline({ issueId }: { issueId: string }) {
  const entries = useEntries(issueId)
  if (entries.error) return <Alert color="red">Couldn't load the log: {entries.error.message}</Alert>
  if (entries.isPending) return null
  if (entries.data.length === 0) return <Text c="dimmed">No entries yet.</Text>

  const days: { day: string; entries: Entry[] }[] = []
  for (const entry of entries.data) {
    const day = formatDay(entry.created_at)
    if (days.at(-1)?.day === day) days.at(-1)!.entries.push(entry)
    else days.push({ day, entries: [entry] })
  }

  return (
    <Stack gap="lg">
      {days.map(({ day, entries: dayEntries }) => (
        <Stack key={day} gap="sm">
          <Text fw={600} size="sm" tt="uppercase" c="dimmed">
            {day}
          </Text>
          <MantineTimeline bulletSize={16} lineWidth={2}>
            {dayEntries.map((entry) => (
              <MantineTimeline.Item
                key={entry.id}
                bullet={<Box w={8} h={8} bg={`${entryKindMeta[entry.kind].color}.6`} style={{ borderRadius: '50%' }} />}
                pb="sm"
              >
                <EntryBody entry={entry} />
              </MantineTimeline.Item>
            ))}
          </MantineTimeline>
        </Stack>
      ))}
    </Stack>
  )
}
