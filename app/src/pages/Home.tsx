import { Alert, Anchor, Badge, Group, Stack, Text, Title } from '@mantine/core'
import { IconInbox } from '@tabler/icons-react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { InstallCard } from '../components/InstallCard'
import { PrinterGrid } from '../features/printers/PrinterGrid'
import { usePrinters } from '../features/printers/api'
import { useInboxCount } from '../features/reports/api'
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

/** Managers: what waits in the inbox, if anything. */
function InboxNote() {
  const count = useInboxCount()
  if (!count.data) return null
  const { reports, feedback } = count.data
  if (!reports && !feedback) return null
  const parts = [
    reports && `${reports} new ${reports === 1 ? 'report' : 'reports'}`,
    feedback && `${feedback} new feedback`,
  ].filter(Boolean)
  return (
    <Alert color="orange" icon={<IconInbox size={18} />} maw={640}>
      <Anchor component={Link} to="/inbox" fw={500} py={6} display="inline-block">
        {parts.join(' and ')} in the inbox
      </Anchor>
    </Alert>
  )
}

export function Home() {
  const printers = usePrinters()
  return (
    <Stack gap="md">
      <Title order={2}>Welcome to the lab</Title>
      <Text c="dimmed" maw={640}>
        Printer status at a glance. Announcements and your bookings will appear here later.
      </Text>
      <InboxNote />
      <Stack maw={640}>
        <InstallCard dismissible />
      </Stack>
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
