import { ActionIcon, Alert, Badge, Button, Card, Group, Menu, SegmentedControl, Stack, Text, Textarea } from '@mantine/core'
import { IconDots, IconPencil, IconTrash } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { AttachmentGallery } from '../../components/AttachmentGallery'
import { AttachmentPicker } from '../../components/AttachmentPicker'
import { useIsManager } from '../../lib/auth'
import { formatDateTime, formatWhen } from '../../lib/format'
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

function EntryCard({ entry }: { entry: Entry }) {
  const isManager = useIsManager()
  const update = useUpdateEntry()
  const remove = useDeleteEntry()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(entry.body)
  const [kind, setKind] = useState(entry.kind)
  const edited = new Date(entry.updated_at).getTime() - new Date(entry.created_at).getTime() > 60_000

  return (
    <Card withBorder padding="md">
      <Group justify="space-between" wrap="nowrap" mb={6}>
        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
          <KindBadge kind={entry.kind} />
          <Text size="sm" c="dimmed" title={formatDateTime(entry.created_at)} truncate>
            {formatWhen(entry.created_at)}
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
          {update.error && <Alert color="red">Couldn't save: {update.error.message}</Alert>}
          <Group justify="flex-end">
            <Button
              variant="default"
              h={44}
              onClick={() => {
                setEditing(false)
                setDraft(entry.body)
                setKind(entry.kind)
              }}
            >
              Cancel
            </Button>
            <Button
              h={44}
              loading={update.isPending}
              disabled={!draft.trim() && entry.attachments.length === 0}
              onClick={() =>
                update.mutate({ id: entry.id, kind, body: draft.trim() }, { onSuccess: () => setEditing(false) })
              }
            >
              Save
            </Button>
          </Group>
        </Stack>
      ) : (
        entry.body && <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{entry.body}</Text>
      )}
      <AttachmentGallery attachments={entry.attachments} />
      {remove.error && <Alert color="red" mt="sm">Couldn't delete: {remove.error.message}</Alert>}
    </Card>
  )
}

/** An issue's entries, newest first. */
export function Timeline({ issueId }: { issueId: string }) {
  const entries = useEntries(issueId)
  if (entries.error) return <Alert color="red">Couldn't load the log: {entries.error.message}</Alert>
  if (entries.isPending) return null
  if (entries.data.length === 0) return <Text c="dimmed">No entries yet.</Text>
  return (
    <Stack gap="sm">
      {entries.data.map((entry) => (
        <EntryCard key={entry.id} entry={entry} />
      ))}
    </Stack>
  )
}
