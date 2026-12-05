import { Anchor, Box, SimpleGrid, Stack } from '@mantine/core'
import { publicUrl, type Attachment } from '../lib/media'

/** Photos as tappable thumbnails (open full size in a new tab), videos with controls. */
export function AttachmentGallery({ attachments }: { attachments: Attachment[] }) {
  if (!attachments.length) return null
  const images = attachments.filter((a) => a.type.startsWith('image/'))
  const videos = attachments.filter((a) => !a.type.startsWith('image/'))

  return (
    <Stack gap="xs" mt="sm">
      {images.length > 0 && (
        <SimpleGrid cols={{ base: 3, sm: 4 }} spacing="xs">
          {images.map((a) => (
            <Anchor key={a.path} href={publicUrl(a)} target="_blank" rel="noopener" aria-label={`Open ${a.name}`}>
              <Box style={{ aspectRatio: '1', borderRadius: 'var(--mantine-radius-sm)', overflow: 'hidden' }} bg="dark.6">
                <img
                  src={publicUrl(a)}
                  alt={a.name}
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </Box>
            </Anchor>
          ))}
        </SimpleGrid>
      )}
      {videos.map((a) => (
        <video
          key={a.path}
          src={publicUrl(a)}
          controls
          playsInline
          preload="metadata"
          style={{ width: '100%', maxHeight: 360, borderRadius: 'var(--mantine-radius-sm)', background: 'black' }}
        />
      ))}
    </Stack>
  )
}
