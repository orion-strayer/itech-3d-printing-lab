import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useIsManager } from '../../lib/auth'
import { removeAttachments, uploadFiles, type Attachment } from '../../lib/media'
import { supabase } from '../../lib/supabase'
import { entryKeys, issueKeys } from '../issues/api'
import { printerKeys, type PrinterStatus } from '../printers/api'

export type ReportStatus = 'new' | 'accepted' | 'dismissed'

export type Report = {
  id: string
  printer_id: string
  description: string
  reporter_name: string
  attachments: Attachment[]
  status: ReportStatus
  issue_id: string | null
  created_at: string
}

export type ReportWithPrinter = Report & {
  printer: { id: string; name: string }
  issue: { id: string; title: string } | null
}

const COLUMNS = 'id, printer_id, description, reporter_name, attachments, status, issue_id, created_at'

export const reportKeys = {
  all: ['reports'] as const,
  forPrinter: (printerId: string) => ['reports', 'printer', printerId] as const,
  forIssue: (issueId: string) => ['reports', 'issue', issueId] as const,
  inbox: (handled: boolean) => ['reports', 'inbox', handled] as const,
}

/** New (not yet handled) reports on a printer, newest first. Public: anyone can read reports. */
export function usePrinterReports(printerId: string) {
  return useQuery({
    queryKey: reportKeys.forPrinter(printerId),
    enabled: supabase !== null,
    queryFn: async (): Promise<Report[]> => {
      const { data, error } = await supabase!
        .from('reports')
        .select(COLUMNS)
        .eq('printer_id', printerId)
        .eq('status', 'new')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as unknown as Report[]
    },
  })
}

/** New reports that someone added to this issue, oldest first (they read like a thread). */
export function useIssueReports(issueId: string) {
  return useQuery({
    queryKey: reportKeys.forIssue(issueId),
    enabled: supabase !== null,
    queryFn: async (): Promise<Report[]> => {
      const { data, error } = await supabase!
        .from('reports')
        .select(COLUMNS)
        .eq('issue_id', issueId)
        .eq('status', 'new')
        .order('created_at', { ascending: true })
      if (error) throw error
      return data as unknown as Report[]
    },
  })
}

/** Manager inbox: new reports (oldest first, to work through) or the 50 most recently filed handled ones. */
export function useInboxReports(handled: boolean) {
  return useQuery({
    queryKey: reportKeys.inbox(handled),
    enabled: supabase !== null,
    queryFn: async (): Promise<ReportWithPrinter[]> => {
      const query = supabase!.from('reports').select(`${COLUMNS}, printer:printers(id, name), issue:issues(id, title)`)
      const { data, error } = handled
        ? await query.neq('status', 'new').order('created_at', { ascending: false }).limit(50)
        : await query.eq('status', 'new').order('created_at', { ascending: true })
      if (error) throw error
      return data as unknown as ReportWithPrinter[]
    },
  })
}

/** How many reports and feedback messages wait in the inbox (managers only). */
export function useInboxCount() {
  const isManager = useIsManager()
  return useQuery({
    queryKey: ['inbox-count'],
    enabled: supabase !== null && isManager,
    queryFn: async () => {
      const [reports, feedback] = await Promise.all([
        supabase!.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'new'),
        supabase!.from('feedback').select('id', { count: 'exact', head: true }).eq('status', 'new'),
      ])
      if (reports.error) throw reports.error
      if (feedback.error) throw feedback.error
      return { reports: reports.count ?? 0, feedback: feedback.count ?? 0 }
    },
  })
}

function useInvalidateReports() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: reportKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['inbox-count'] }),
    ])
}

export type NewReport = {
  printer_id: string
  /** An open issue of the same printer the report is about, if any. */
  issue_id?: string
  description: string
  reporter_name: string
  files: File[]
}

/** Anyone, signed in or not, can file a report with up to 3 photos or videos. */
export function useFileReport() {
  const invalidate = useInvalidateReports()
  return useMutation({
    mutationFn: async ({ files, ...report }: NewReport) => {
      const attachments = files.length ? await uploadFiles('report-photos', report.printer_id, files) : []
      const { error } = await supabase!.from('reports').insert({ ...report, attachments })
      if (error) {
        await removeAttachments(attachments)
        throw error
      }
    },
    onSuccess: invalidate,
  })
}

export type AcceptTarget =
  | { kind: 'new'; title: string; printerStatus?: PrinterStatus }
  | { kind: 'existing'; issueId: string }

/**
 * Turns a report into a log entry: on a new issue or an open one. The entry keeps the report's
 * words, name and photos (the photos stay in `report-photos`). Returns the issue id.
 */
export function useAcceptReport() {
  const queryClient = useQueryClient()
  const invalidate = useInvalidateReports()
  return useMutation({
    mutationFn: async ({ report, target }: { report: Report; target: AcceptTarget }) => {
      let issueId: string
      if (target.kind === 'new') {
        const { data, error } = await supabase!
          .from('issues')
          .insert({ printer_id: report.printer_id, title: target.title, description: report.description })
          .select('id')
          .single()
        if (error) throw error
        issueId = data.id as string
        if (target.printerStatus) {
          const { error: statusError } = await supabase!
            .from('printers')
            .update({ status: target.printerStatus })
            .eq('id', report.printer_id)
          if (statusError) throw statusError
        }
      } else {
        issueId = target.issueId
      }
      const who = report.reporter_name.trim()
      const { error: entryError } = await supabase!.from('entries').insert({
        issue_id: issueId,
        kind: 'note',
        body: `Reported${who ? ` by ${who}` : ''}: ${report.description}`,
        attachments: report.attachments,
      })
      if (entryError) throw entryError
      const { error } = await supabase!
        .from('reports')
        .update({ status: 'accepted', issue_id: issueId })
        .eq('id', report.id)
      if (error) throw error
      return issueId
    },
    onSuccess: () =>
      Promise.all([
        invalidate(),
        queryClient.invalidateQueries({ queryKey: issueKeys.all }),
        queryClient.invalidateQueries({ queryKey: entryKeys.all }),
        queryClient.invalidateQueries({ queryKey: printerKeys.all }),
      ]),
  })
}

export function useSetReportStatus() {
  const invalidate = useInvalidateReports()
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'new' | 'dismissed' }) => {
      const { error } = await supabase!.from('reports').update({ status }).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

/** Deletes a dismissed report and its photos (accepted reports share their photos with a log entry). */
export function useDeleteReport() {
  const invalidate = useInvalidateReports()
  return useMutation({
    mutationFn: async (report: Report) => {
      const { error } = await supabase!.from('reports').delete().eq('id', report.id)
      if (error) throw error
      await removeAttachments(report.attachments)
    },
    onSuccess: invalidate,
  })
}
