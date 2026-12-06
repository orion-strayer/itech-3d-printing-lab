import { Alert, Avatar, Badge, Button, Indicator, Menu, Text, UnstyledButton } from '@mantine/core'
import { IconBrandGoogle, IconInbox, IconLogout, IconUsers } from '@tabler/icons-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { signInWithGoogle, signOut, useAuth, useProfile } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useInboxCount } from '../features/reports/api'

/** Header corner: "Sign in" when signed out, an avatar menu when signed in. */
export function AccountMenu() {
  const { loading, session } = useAuth()
  const profile = useProfile()
  const inbox = useInboxCount()
  const waiting = (inbox.data?.reports ?? 0) + (inbox.data?.feedback ?? 0)
  const [redirecting, setRedirecting] = useState(false)

  if (!supabase || loading) return null

  if (!session) {
    return (
      <Button
        variant="default"
        h={44}
        leftSection={<IconBrandGoogle size={18} stroke={1.6} />}
        loading={redirecting}
        onClick={() => {
          setRedirecting(true)
          signInWithGoogle().catch(() => setRedirecting(false))
        }}
      >
        Sign in
      </Button>
    )
  }

  const user = session.user
  const name = profile.data?.name || (user.user_metadata.full_name as string | undefined) || user.email || ''
  const roleLabel = profile.data?.role === 'manager' ? 'Manager' : 'Lab user'

  return (
    <Menu position="bottom-end" width={240} shadow="md">
      <Menu.Target>
        <UnstyledButton aria-label="Account menu" w={44} h={44} display="flex" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <Indicator disabled={!waiting} color="orange" size={12} offset={4} withBorder>
            <Avatar name={name} color="initials" size={36} />
          </Indicator>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          <Text size="sm" fw={500} c="var(--mantine-color-text)" truncate>
            {name}
          </Text>
          <Text size="xs" c="dimmed" truncate>
            {user.email}
          </Text>
          <Text size="xs" c="dimmed">
            {profile.isPending ? '…' : roleLabel}
          </Text>
        </Menu.Label>
        <Menu.Divider />
        {profile.data?.role === 'manager' && (
          <>
            <Menu.Item
              component={Link}
              to="/inbox"
              leftSection={<IconInbox size={18} stroke={1.6} />}
              rightSection={waiting > 0 && <Badge size="sm" color="orange">{waiting}</Badge>}
            >
              Inbox
            </Menu.Item>
            <Menu.Item component={Link} to="/users" leftSection={<IconUsers size={18} stroke={1.6} />}>
              Users
            </Menu.Item>
          </>
        )}
        <Menu.Item leftSection={<IconLogout size={18} stroke={1.6} />} onClick={() => void signOut()}>
          Sign out
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}

/** Shows a sign-in error that came back from Google or Supabase. */
export function AuthErrorAlert() {
  const { error, clearError } = useAuth()
  if (!error) return null
  return (
    <Alert color="red" title="Couldn't sign in" withCloseButton onClose={clearError} mb="md" maw={640}>
      {error}
    </Alert>
  )
}
