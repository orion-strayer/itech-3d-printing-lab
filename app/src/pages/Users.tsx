import { Alert, Badge, Button, Card, Group, Loader, Modal, Stack, Text, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAuth, useProfile, type Role } from '../lib/auth'
import { supabase } from '../lib/supabase'

type UserRow = { id: string; name: string; email: string | null; role: Role; created_at: string }

const roleLabel: Record<Role, string> = { manager: 'Manager', user: 'Lab user' }

function useUsers(enabled: boolean) {
  return useQuery({
    queryKey: ['users'],
    enabled: enabled && supabase !== null,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('list_users')
      if (error) throw error
      return data as UserRow[]
    },
  })
}

function useSetRole() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, role }: { id: string; role: Role }) => {
      const { error } = await supabase!.rpc('set_user_role', { target: id, new_role: role })
      if (error) throw error
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] })
      void queryClient.invalidateQueries({ queryKey: ['profile'] })
    },
  })
}

const joined = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function Users() {
  const { loading, session } = useAuth()
  const profile = useProfile()
  const isManager = profile.data?.role === 'manager'
  const users = useUsers(isManager)
  const setRole = useSetRole()
  const [pending, setPending] = useState<{ user: UserRow; role: Role } | null>(null)

  const header = (
    <>
      <Title order={2}>Users</Title>
      <Text c="dimmed">
        Everyone who has signed in. Managers can write in the troubleshooting log and handle reports.
      </Text>
    </>
  )

  if (loading || (session && profile.isPending)) {
    return (
      <Stack gap="md" maw={640}>
        {header}
        <Loader size="sm" />
      </Stack>
    )
  }

  if (!isManager) {
    return (
      <Stack gap="md" maw={640}>
        {header}
        <Alert color="gray">
          {session ? 'Only managers can see this page.' : 'Sign in as a manager to see this page.'}
        </Alert>
      </Stack>
    )
  }

  const confirm = () => {
    if (!pending) return
    setRole.mutate({ id: pending.user.id, role: pending.role }, { onSettled: () => setPending(null) })
  }

  return (
    <Stack gap="md" maw={640}>
      {header}
      <Text size="sm" c="dimmed">
        New people appear here after their first sign-in. While Google sign-in is in Testing mode,
        add them under Google Auth Platform → Audience → Test users first.
      </Text>

      {setRole.isError && (
        <Alert color="red" title="Couldn't change the role" withCloseButton onClose={() => setRole.reset()}>
          {setRole.error.message}
        </Alert>
      )}
      {users.isError && <Alert color="red">Couldn't load users: {users.error.message}</Alert>}
      {users.isPending && <Loader size="sm" />}

      {users.data?.map((user) => {
        const isMe = user.id === session?.user.id
        const nextRole: Role = user.role === 'manager' ? 'user' : 'manager'
        return (
          <Card key={user.id} withBorder padding="md">
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Stack gap={2} style={{ minWidth: 0 }}>
                <Text fw={500} truncate>
                  {user.name || '(no name)'} {isMe && <Text span c="dimmed">(you)</Text>}
                </Text>
                <Text size="sm" c="dimmed" truncate>
                  {user.email}
                </Text>
                <Text size="sm" c="dimmed">
                  Joined {joined(user.created_at)}
                </Text>
              </Stack>
              <Badge color={user.role === 'manager' ? 'blue' : 'gray'} variant="light" style={{ flexShrink: 0 }}>
                {roleLabel[user.role]}
              </Badge>
            </Group>
            {!isMe && (
              <Button
                variant="default"
                h={44}
                mt="sm"
                fullWidth
                onClick={() => setPending({ user, role: nextRole })}
              >
                {nextRole === 'manager' ? 'Make manager' : 'Make lab user'}
              </Button>
            )}
          </Card>
        )
      })}

      <Modal
        opened={pending !== null}
        onClose={() => setPending(null)}
        title={pending?.role === 'manager' ? 'Make manager?' : 'Make lab user?'}
        centered
      >
        <Text mb="md">
          {pending?.role === 'manager'
            ? `${pending.user.name || pending.user.email} will be able to edit printers, write in the log, handle reports and change roles.`
            : `${pending?.user.name || pending?.user.email} will no longer be able to edit the log or handle reports.`}
        </Text>
        <Group justify="flex-end">
          <Button variant="default" h={44} onClick={() => setPending(null)}>
            Cancel
          </Button>
          <Button h={44} color={pending?.role === 'manager' ? undefined : 'red'} loading={setRole.isPending} onClick={confirm}>
            {pending?.role === 'manager' ? 'Make manager' : 'Make lab user'}
          </Button>
        </Group>
      </Modal>
    </Stack>
  )
}
