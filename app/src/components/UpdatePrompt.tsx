import { Button, Group, Paper, Text } from '@mantine/core'
import { useRegisterSW } from 'virtual:pwa-register/react'
import classes from './UpdatePrompt.module.css'

const HOUR = 60 * 60 * 1000

/**
 * Registers the service worker (installable app, offline app shell). When a new version is
 * deployed it asks before reloading, so a half-typed report or log entry isn't lost.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      // Phones keep the app open for days: look for a new version hourly and on return.
      const check = () => void registration.update().catch(() => undefined)
      setInterval(check, HOUR)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })

  if (!needRefresh) return null
  return (
    <Paper className={classes.prompt} shadow="md" withBorder p="sm" role="status">
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Text size="sm">A new version of the app is ready.</Text>
        <Group gap="xs" wrap="nowrap">
          <Button variant="subtle" color="gray" h={44} onClick={() => setNeedRefresh(false)}>
            Later
          </Button>
          <Button h={44} onClick={() => void updateServiceWorker(true)}>
            Reload
          </Button>
        </Group>
      </Group>
    </Paper>
  )
}
