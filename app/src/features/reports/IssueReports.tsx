import { Alert, Stack, Text } from '@mantine/core'
import { ReportCard } from './ReportCard'
import { useIssueReports } from './api'

/** Reports that lab users added to this issue and a manager hasn't put in the log yet. */
export function IssueReports({ issueId }: { issueId: string }) {
  const reports = useIssueReports(issueId)
  if (reports.error) return <Alert color="red">Couldn't load reports: {reports.error.message}</Alert>
  if (!reports.data?.length) return null
  return (
    <Stack gap="sm">
      <Text size="sm" fw={500}>
        Waiting to be added to the log
      </Text>
      {reports.data.map((report) => (
        <ReportCard key={report.id} report={report} quickAdd />
      ))}
    </Stack>
  )
}
