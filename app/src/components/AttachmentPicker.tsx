import { ActionIcon, Alert, Box, Button, FileButton, Group, Loader, SimpleGrid, Text } from '@mantine/core'
import { IconCamera, IconClipboard, IconPlayerPlay, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { rejectReason, shrinkImage, type PickRules } from '../lib/media'

type Props = PickRules & {
  files: File[]
  onChange: (files: File[]) => void
  maxFiles: number
  label?: string
  disabled?: boolean
  /** True while picked photos are still being shrunk: keep the form from saving without them. */
  onPreparingChange?: (preparing: boolean) => void
}

/**
 * Pick photos (shrunk in the browser) and, if allowed, videos; shows removable previews.
 * Images pasted anywhere in the surrounding form are added too, and a Paste button reads the
 * clipboard where the browser allows it.
 */
export function AttachmentPicker({ files, onChange, maxFiles, label = 'Add photo or video', disabled, onPreparingChange, ...rules }: Props) {
  const [preparing, setPreparing] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  const pick = async (picked: File[]) => {
    if (!picked.length) return
    setPreparing(true)
    onPreparingChange?.(true)
    const problems: string[] = []
    const room = maxFiles - files.length
    if (picked.length > room) problems.push(`Up to ${maxFiles} files per entry.`)
    const ready: File[] = []
    for (const original of picked.slice(0, Math.max(room, 0))) {
      const file = await shrinkImage(original)
      const reason = rejectReason(file, rules)
      if (reason) problems.push(reason)
      else ready.push(file)
    }
    setErrors(problems)
    onChange([...files, ...ready])
    setPreparing(false)
    onPreparingChange?.(false)
  }

  const accept = rules.videos ? 'image/*,video/*' : 'image/*'

  // Paste anywhere in the form (e.g. into the text field). The ref keeps the listener on the latest `pick`.
  const boxRef = useRef<HTMLDivElement>(null)
  const pickRef = useRef(pick)
  useEffect(() => {
    pickRef.current = pick
  })
  useEffect(() => {
    const form = boxRef.current?.closest('form')
    if (!form) return
    const onPaste = (event: ClipboardEvent) => {
      const pasted = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (!pasted.length) return
      event.preventDefault()
      void pickRef.current(pasted)
    }
    form.addEventListener('paste', onPaste)
    return () => form.removeEventListener('paste', onPaste)
  }, [])

  const canReadClipboard = typeof navigator !== 'undefined' && typeof navigator.clipboard?.read === 'function'
  const pasteFromClipboard = async () => {
    try {
      const pasted: File[] = []
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (!type) continue
        const blob = await item.getType(type)
        pasted.push(new File([blob], `pasted-${Date.now()}.${type.split('/')[1]}`, { type }))
      }
      if (pasted.length) await pick(pasted)
      else setErrors(['There’s no image on the clipboard.'])
    } catch {
      setErrors(['Couldn’t read the clipboard. Long-press the text field and choose Paste instead.'])
    }
  }

  return (
    <Box ref={boxRef}>
      {files.length > 0 && (
        <SimpleGrid cols={{ base: 3, sm: 4 }} spacing="xs" mb="xs">
          {files.map((file, i) => (
            <Preview
              key={`${file.name}-${file.size}-${i}`}
              file={file}
              disabled={disabled}
              onRemove={() => onChange(files.filter((_, j) => j !== i))}
            />
          ))}
        </SimpleGrid>
      )}
      <Group gap="xs">
        <FileButton onChange={(f) => void pick(f)} accept={accept} multiple disabled={disabled || preparing}>
          {(props) => (
            <Button
              {...props}
              variant="default"
              h={44}
              leftSection={preparing ? <Loader size={16} /> : <IconCamera size={18} stroke={1.6} />}
              disabled={disabled || preparing || files.length >= maxFiles}
            >
              {preparing ? 'Preparing…' : label}
            </Button>
          )}
        </FileButton>
        {canReadClipboard && (
          <Button
            variant="default"
            h={44}
            leftSection={<IconClipboard size={18} stroke={1.6} />}
            disabled={disabled || preparing || files.length >= maxFiles}
            onClick={() => void pasteFromClipboard()}
          >
            Paste
          </Button>
        )}
        {rules.videos && (
          <Text size="xs" c="dimmed">
            Videos up to {rules.maxBytes / (1024 * 1024)} MB
          </Text>
        )}
      </Group>
      {errors.length > 0 && (
        <Alert color="orange" mt="xs" withCloseButton onClose={() => setErrors([])}>
          {errors.map((e) => (
            <div key={e}>{e}</div>
          ))}
        </Alert>
      )}
    </Box>
  )
}

function Preview({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled?: boolean }) {
  const [url, setUrl] = useState<string>()
  // Created in the effect (not useMemo) so StrictMode's extra mount can't revoke a URL still in use.
  useEffect(() => {
    const next = URL.createObjectURL(file)
    // oxlint-disable-next-line react/set-state-in-effect -- object URLs are an external resource with a cleanup
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  const video = file.type.startsWith('video/')

  return (
    <Box pos="relative" style={{ aspectRatio: '1', borderRadius: 'var(--mantine-radius-sm)', overflow: 'hidden' }} bg="dark.6">
      {video ? (
        <>
          <video src={url} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          <IconPlayerPlay size={28} color="white" style={{ position: 'absolute', inset: 0, margin: 'auto', pointerEvents: 'none' }} />
        </>
      ) : (
        <img src={url} alt={file.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      )}
      <ActionIcon
        onClick={onRemove}
        disabled={disabled}
        aria-label={`Remove ${file.name}`}
        variant="filled"
        color="dark"
        radius="xl"
        size={32}
        pos="absolute"
        top={4}
        right={4}
      >
        <IconX size={18} />
      </ActionIcon>
    </Box>
  )
}
