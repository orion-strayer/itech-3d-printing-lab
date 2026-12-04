import { Anchor, List, Stack, Text, Title } from '@mantine/core'

// Contact for privacy questions and deletion requests. Also linked from Google sign-in branding.
const CONTACT_EMAIL = 'st198561@stud.uni-stuttgart.de'
const LAST_UPDATED = '5 December 2026'

export function Privacy() {
  return (
    <Stack gap="md" maw={640}>
      <Title order={2}>Privacy</Title>
      <Text c="dimmed" size="sm">
        Last updated {LAST_UPDATED}
      </Text>

      <Text>
        This site helps run the ITECH 3D Printing Lab: it keeps a log of printer problems and fixes,
        and lets anyone report a problem with a printer. It is run by the lab's managers. This page
        explains what it stores about you and who can see it.
      </Text>

      <Title order={3}>What is stored</Title>
      <List spacing="xs">
        <List.Item>
          <b>If you sign in with Google:</b> your name, email address and Google account ID, and
          whether you are a lab user or a manager. You don't need to sign in to read the printer
          logs or report a problem.
        </List.Item>
        <List.Item>
          <b>Problem reports:</b> what you write, the name you give (optional) and any photos you
          add.
        </List.Item>
        <List.Item>
          <b>Feedback:</b> your message, the page you sent it from and your browser type, so we can
          reproduce problems.
        </List.Item>
        <List.Item>
          <b>Troubleshooting log (managers):</b> the notes, photos and videos managers add, with the
          writer's name.
        </List.Item>
      </List>
      <Text>
        There are no ads, analytics or tracking cookies. When you sign in, your browser keeps a
        sign-in token in its local storage so you stay signed in.
      </Text>

      <Title order={3}>Who can see it</Title>
      <List spacing="xs">
        <List.Item>
          <b>Everyone:</b> printers, the troubleshooting log, problem reports (including the name
          you give and photos).
        </List.Item>
        <List.Item>
          <b>Signed-in users:</b> also see the names of people who wrote log entries.
        </List.Item>
        <List.Item>
          <b>Managers only:</b> email addresses and feedback messages.
        </List.Item>
      </List>

      <Title order={3}>Where it is kept</Title>
      <Text>
        The data is stored with Supabase (database, sign-in and file storage). The site is served by
        Vercel. Google handles the sign-in itself; this site only receives your name and email
        address from Google.
      </Text>

      <Title order={3}>How long, and your rights</Title>
      <Text>
        Data is kept until it is no longer needed for running the lab, or until you ask for it to be
        removed. You can ask to see, correct or delete what is stored about you, including your
        account, by emailing{' '}
        <Anchor href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</Anchor>.
      </Text>
    </Stack>
  )
}
