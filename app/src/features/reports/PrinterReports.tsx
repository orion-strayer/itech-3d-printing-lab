import { Alert, Button, Stack, Text, Title } from '@mantine/core'
import { IconMessageReport } from '@tabler/icons-react'
import { useState } from 'react'
import type { Printer } from '../printers/api'
import { ReportCard } from './ReportCard'
import { ReportModal } from './ReportModal'
import { usePrinterReports } from './api'

/** "Report a problem" for everyone, and the printer's reports that no manager has handled yet. */
export function PrinterReports({ printer }: { printer: Printer }) {
  const reports = usePrinterReports(printer.id)
  const [reporting, setReporting] = useState(false)

  return (
    <Stack gap="sm">
      <Button
        variant="light"
        color="orange"
        h={44}
        leftSection={<IconMessageReport size={18} stroke={1.6} />}
        onClick={() => setReporting(true)}
      >
        Report a problem
      </Button>

      {reports.error && <Alert color="red">Couldn't load reports: {reports.error.message}</Alert>}
      {reports.data && reports.data.length > 0 && (
        <>
          <Title order={3} mt="sm">
            New reports
          </Title>
          <Text size="sm" c="dimmed" mt={-6}>
            Reported by lab users. A manager will look at them.
          </Text>
          {reports.data.map((report) => (
            <ReportCard key={report.id} report={report} />
          ))}
        </>
      )}

      {reporting && <ReportModal printer={printer} onClose={() => setReporting(false)} />}
    </Stack>
  )
}
