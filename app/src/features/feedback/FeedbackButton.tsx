import { Alert, Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconCircleCheck, IconMessageCircle } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import classes from './FeedbackButton.module.css'
import { useSendFeedback } from './api'

/** Floating "Feedback" button, bottom right on every page (above the tab bar on phones). */
export function FeedbackButton() {
  const [open, setOpen] = useState(false)
  if (!supabase) return null
  return (
    <>
      <Button
        className={classes.button}
        radius="xl"
        h={44}
        variant="default"
        leftSection={<IconMessageCircle size={18} stroke={1.6} />}
        onClick={() => setOpen(true)}
      >
        Feedback
      </Button>
      {open && <FeedbackModal onClose={() => setOpen(false)} />}
    </>
  )
}

function FeedbackModal({ onClose }: { onClose: () => void }) {
  const isMobile = useMediaQuery('(max-width: 48em)', true)
  const { session } = useAuth()
  const send = useSendFeedback()
  const [message, setMessage] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    send.mutate(message.trim())
  }

  return (
    <Modal opened onClose={onClose} title="Feedback on this app" fullScreen={isMobile} size="lg">
      {send.isSuccess ? (
        <Stack gap="md" align="center" ta="center" py="lg">
          <IconCircleCheck size={48} stroke={1.6} color="var(--mantine-color-green-filled)" />
          <Text fw={500}>Thanks, the lab managers will read it.</Text>
          <Button h={44} onClick={onClose}>
            Done
          </Button>
        </Stack>
      ) : (
        <form onSubmit={submit}>
          <Stack gap="md">
            <Textarea
              label="Something broken, confusing or missing?"
              description="For a problem with a printer, use “Report a problem” on its page instead."
              required
              autosize
              minRows={4}
              maxLength={5000}
              data-autofocus
              value={message}
              onChange={(e) => setMessage(e.currentTarget.value)}
            />
            <Text size="xs" c="dimmed">
              Only lab managers see feedback. It includes the page you're on and your browser type
              {session ? ', and your name because you are signed in' : ''}.
            </Text>
            {send.error && <Alert color="red">Couldn't send: {send.error.message}</Alert>}
            <Group justify="flex-end">
              <Button variant="default" h={44} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" h={44} loading={send.isPending} disabled={!message.trim()}>
                Send
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  )
}
