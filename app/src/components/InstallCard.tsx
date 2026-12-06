import { Button, Card, CloseButton, Group, Image, Stack, Text } from '@mantine/core'
import { IconDownload } from '@tabler/icons-react'
import { useEffect, useState } from 'react'

/** Chrome / Edge / Samsung Internet hand this event over when the app can be installed. */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let saved: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  // Caught at startup: the event fires once, often before this card is on screen.
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    saved = event as InstallPromptEvent
    listeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    saved = null
    listeners.forEach((l) => l())
  })
}

const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const DISMISSED = 'install-card-dismissed'

/**
 * "Add the app to your home screen", with an Install button where the browser offers one.
 * `dismissible`: shows a close button and stays hidden on this device once closed.
 */
export function InstallCard({ dismissible }: { dismissible?: boolean }) {
  const [prompt, setPrompt] = useState(saved)
  const [dismissed, setDismissed] = useState(() => dismissible === true && localStorage.getItem(DISMISSED) === '1')
  useEffect(() => {
    const update = () => setPrompt(saved)
    listeners.add(update)
    return () => void listeners.delete(update)
  }, [])

  if (dismissed || standalone()) return null
  const ios = isIos()
  if (!prompt && !ios) return null // e.g. desktop Firefox: no way to install, so say nothing

  return (
    <Card withBorder padding="md">
      <Group wrap="nowrap" align="flex-start" gap="md">
        <Image src="/icons/pwa-64x64.png" alt="" w={44} h={44} />
        <Stack gap={6} style={{ flex: 1 }}>
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Text fw={500}>Put the lab on your home screen</Text>
            {dismissible && (
              <CloseButton
                size="lg"
                aria-label="Hide"
                onClick={() => {
                  localStorage.setItem(DISMISSED, '1')
                  setDismissed(true)
                }}
              />
            )}
          </Group>
          {prompt ? (
            <>
              <Text size="sm" c="dimmed">
                Opens full screen like an app. Nothing to download from a store.
              </Text>
              <Button
                h={44}
                leftSection={<IconDownload size={18} stroke={1.6} />}
                onClick={() => {
                  void prompt.prompt()
                  void prompt.userChoice.finally(() => {
                    saved = null
                    setPrompt(null)
                  })
                }}
              >
                Install app
              </Button>
            </>
          ) : (
            <Text size="sm" c="dimmed">
              In Safari, tap the Share button, then <b>Add to Home Screen</b>.
            </Text>
          )}
        </Stack>
      </Group>
    </Card>
  )
}
