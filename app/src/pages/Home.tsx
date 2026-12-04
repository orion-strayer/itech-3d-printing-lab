import { Badge, Group, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

function DatabaseStatus() {
  const ping = useQuery({
    queryKey: ['ping'],
    enabled: supabase !== null,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('ping')
      if (error) throw error
      return data as string
    },
  })

  if (!supabase) return <Badge color="gray">Database: not configured</Badge>
  if (ping.isPending) return <Badge color="gray">Database: checking…</Badge>
  if (ping.isError) return <Badge color="red">Database: unreachable</Badge>
  return <Badge color="green">Database: connected</Badge>
}

export function Home() {
  return (
    <Stack gap="md" maw={640}>
      <Title order={2}>Welcome to the lab</Title>
      <Text c="dimmed">
        Announcements, printer status and your bookings will appear here.
      </Text>
      <Group>
        <DatabaseStatus />
      </Group>
    </Stack>
  )
}
