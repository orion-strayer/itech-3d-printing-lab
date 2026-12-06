import { Alert, Button, Stack, Text, Title } from '@mantine/core'
import { IconMessageReport } from '@tabler/icons-react'
import { useState } from 'react'
import type { Printer } from '../printers/api'
import { ReportCard } from './ReportCard'
import { ReportModal } from './ReportModal'
import { usePrinterReports } from './api'

/** "Report a problem": for everyone, managers included (a quick way to note an observation). */
export function ReportButton({ printer, issue }: { printer: Pick<Printer, 'id' | 'name'>; issue?: { id: string; title: string } }) {
  const [reporting, setReporting] = useState(false)
  return (
    <>
      <Button
        h={44}
        variant={issue ? 'default' : 'filled'}
        leftSection={<IconMessageReport size={18} stroke={1.6} />}
        onClick={() => setReporting(true)}
      >
        {issue ? 'Add what you saw' : 'Report a problem'}
      </Button>
      {reporting && <ReportModal printer={printer} issue={issue} onClose={() => setReporting(false)} />}
    </>
  )
}

/** A printer's reports that no manager has sorted yet (those not about a particular issue). */
export function PrinterReports({ printer }: { printer: Printer }) {
  const reports = usePrinterReports(printer.id)
  const loose = reports.data?.filter((r) => !r.issue_id) ?? []

  if (reports.error) return <Alert color="red">Couldn't load reports: {reports.error.message}</Alert>
  if (loose.length === 0) return null
  return (
    <Stack gap="sm">
      <Title order={3}>New reports</Title>
      <Text size="sm" c="dimmed" mt={-6}>
        Not sorted into an issue yet.
      </Text>
      {loose.map((report) => (
        <ReportCard key={report.id} report={report} />
      ))}
    </Stack>
  )
}
