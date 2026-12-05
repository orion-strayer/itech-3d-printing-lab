import { Badge, Group, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { PrinterGrid } from '../features/printers/PrinterGrid'
import { usePrinters } from '../features/printers/api'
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
  const printers = usePrinters()
  return (
    <Stack gap="md">
      <Title order={2}>Welcome to the lab</Title>
      <Text c="dimmed" maw={640}>
        Printer status at a glance. Announcements and your bookings will appear here later.
      </Text>
      <Title order={3}>Printers</Title>
      <PrinterGrid
        printers={printers.data}
        isPending={printers.isPending}
        error={printers.error}
        empty="No printers yet."
      />
      <Group mt="md">
        <DatabaseStatus />
      </Group>
    </Stack>
  )
}
