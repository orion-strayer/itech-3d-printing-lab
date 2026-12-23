import { Alert, Button, Card, Group, List, Modal, Progress, Stack, Text } from '@mantine/core'
import type { BuildState } from './useBuildGraph'

/** What the build is doing, with a way to stop it. */
export function BuildProgressCard({ build }: { build: BuildState }) {
  const p = build.progress
  if (!p) return null
  return (
    <Card withBorder padding="md">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={600}>
            {p.step ? `Step ${p.step} of ${p.total}: ` : ''}
            {p.label}…
          </Text>
          <Button variant="default" h={44} onClick={build.cancel}>
            Cancel
          </Button>
        </Group>
        <Progress value={Math.max(4, ((p.step - 0.5) / p.total) * 100)} animated aria-label="Build progress" />
        <Text size="sm" c="dimmed">
          This takes about 3–5 minutes. Keep this page open: leaving it stops the build.
        </Text>
        {p.lines.length > 0 && (
          <List size="sm" c="dimmed" spacing={2}>
            {p.lines.slice(-4).map((line, i) => (
              <List.Item key={`${p.lines.length - 4 + i}`}>{line}</List.Item>
            ))}
          </List>
        )}
        {p.remaining !== null && (
          <Text size="xs" c="dimmed">
            Assistant requests left today: {p.remaining} of 800
          </Text>
        )}
      </Stack>
    </Card>
  )
}

export function BuildFailed({ build }: { build: BuildState }) {
  if (!build.error) return null
  return (
    <Alert color="red" title="The graph wasn’t built" withCloseButton onClose={build.clearError}>
      {build.error}
    </Alert>
  )
}

/** Asks before replacing a graph that has answers. */
export function RegenerateConfirm({ opened, answered, onClose, onConfirm }: { opened: boolean; answered: number; onClose: () => void; onConfirm: () => void }) {
  return (
    <Modal opened={opened} onClose={onClose} title="Regenerate the troubleshooting graph?" centered>
      <Stack gap="sm">
        <Text size="sm">
          This reads the issue’s log again, searches the web and asks the AI model for a new graph. It takes about 3–5 minutes in this tab and uses
          about 3 of the assistant’s 800 requests a day.
        </Text>
        {answered > 0 && (
          <Text size="sm">
            The {answered} step{answered === 1 ? '' : 's'} answered here will be cleared from the troubleshooter. Their results stay in the log, and the
            new graph reads them from there.
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" h={44} onClick={onClose}>
            Keep this graph
          </Button>
          <Button h={44} onClick={onConfirm}>
            Regenerate
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
