import { Button, Group, Stack, Switch, Text, Title } from '@mantine/core'
import { IconPlus } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useIsManager } from '../../lib/auth'
import { PrinterFormModal } from './PrinterFormModal'
import { PrinterGrid } from './PrinterGrid'
import { useCreatePrinter, usePrinters } from './api'

export function PrinterList() {
  const isManager = useIsManager()
  const [showArchived, setShowArchived] = useState(false)
  const archived = isManager && showArchived
  const printers = usePrinters({ archived })
  const create = useCreatePrinter()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)

  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>{archived ? 'Archived printers' : 'Printers'}</Title>
        {isManager && !archived && (
          <Button h={44} leftSection={<IconPlus size={18} stroke={1.6} />} onClick={() => setAdding(true)}>
            Add printer
          </Button>
        )}
      </Group>
      {!archived && (
        <Text c="dimmed" maw={640}>
          Tap a printer to see its open issues and full troubleshooting history.
        </Text>
      )}

      <PrinterGrid
        printers={printers.data}
        isPending={printers.isPending}
        error={printers.error}
        empty={archived ? 'No archived printers.' : 'No printers yet.'}
      />

      {isManager && (
        <Switch
          label="Show archived printers"
          checked={showArchived}
          onChange={(e) => setShowArchived(e.currentTarget.checked)}
          size="md"
          mt="sm"
        />
      )}

      {adding && (
        <PrinterFormModal
          opened
          onClose={() => {
            setAdding(false)
            create.reset()
          }}
          title="Add printer"
          submitLabel="Add printer"
          saving={create.isPending}
          error={create.error}
          onSubmit={(values) =>
            create.mutate(values, { onSuccess: (id) => void navigate(`/printers/${id}`) })
          }
        />
      )}
    </Stack>
  )
}
