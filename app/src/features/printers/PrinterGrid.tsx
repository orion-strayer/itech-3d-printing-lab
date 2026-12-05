import { Alert, Card, Group, Loader, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router'
import { StatusBadge } from './StatusBadge'
import type { PrinterWithCounts } from './api'

type Props = {
  printers: PrinterWithCounts[] | undefined
  isPending: boolean
  error: Error | null
  empty: string
}

/** Tappable printer cards: name, status, model, location and open issues. */
export function PrinterGrid({ printers, isPending, error, empty }: Props) {
  if (error) return <Alert color="red">Couldn't load printers: {error.message}</Alert>
  if (isPending) return <Loader size="sm" />
  if (!printers?.length) return <Text c="dimmed">{empty}</Text>

  return (
    <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
      {printers.map((printer) => (
        <Card key={printer.id} component={Link} to={`/printers/${printer.id}`} withBorder padding="md">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Text fw={500} truncate>
                {printer.name}
              </Text>
              {(printer.model || printer.location) && (
                <Text size="sm" c="dimmed" truncate>
                  {[printer.model, printer.location].filter(Boolean).join(' · ')}
                </Text>
              )}
            </Stack>
            <StatusBadge status={printer.status} />
          </Group>
          <Text size="sm" mt="xs" c={printer.open_issues ? 'orange' : 'dimmed'} fw={printer.open_issues ? 500 : undefined}>
            {printer.open_issues === 0
              ? 'No open issues'
              : `${printer.open_issues} open issue${printer.open_issues === 1 ? '' : 's'}`}
          </Text>
        </Card>
      ))}
    </SimpleGrid>
  )
}
