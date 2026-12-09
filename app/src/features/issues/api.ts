import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { removeAttachments, type Attachment } from '../../lib/media'
import { supabase } from '../../lib/supabase'
import { printerKeys, type PrinterStatus } from '../printers/api'

export type IssueStatus = 'open' | 'resolved'
export type EntryKind = 'note' | 'tried' | 'result' | 'fix' | 'ai'


/** `author` is null for visitors who aren't signed in (profiles are hidden from them). */
type Author = { name: string } | null

export type Issue = {
  id: string
  printer_id: string
  title: string
  description: string
  status: IssueStatus
  resolution: string
  created_by: string | null
  created_at: string
  updated_at: string
  resolved_at: string | null
  author: Author
}

export type IssueSummary = Issue & { entry_count: number }
export type IssueWithPrinter = Issue & { printer: { id: string; name: string; status: PrinterStatus } }

export type Entry = {
  id: string
  issue_id: string
  kind: EntryKind
  body: string
  attachments: Attachment[]
  created_by: string | null
  created_at: string
  updated_at: string
  author: Author
}

/** Entry kinds: colours from graphic_design.md, always shown with the word. */
export const entryKindMeta: Record<EntryKind, { label: string; color: string }> = {
  note: { label: 'Note', color: 'gray' },
  tried: { label: 'Tried', color: 'blue' },
  result: { label: 'Result', color: 'violet' },
  fix: { label: 'Fix', color: 'green' },
  ai: { label: 'AI suggestion', color: 'cyan' },
}

/** Kinds people can add by hand (AI entries come from the assistant). */
export const manualKinds: EntryKind[] = ['note', 'tried', 'result', 'fix']

const ISSUE_COLUMNS =
  'id, printer_id, title, description, status, resolution, created_by, created_at, updated_at, resolved_at, author:profiles(name)'
const ENTRY_COLUMNS = 'id, issue_id, kind, body, attachments, created_by, created_at, updated_at, author:profiles(name)'

export const issueKeys = {
  all: ['issues'] as const,
  forPrinter: (printerId: string) => ['issues', 'printer', printerId] as const,
  one: (id: string) => ['issues', 'one', id] as const,
}
export const entryKeys = {
  all: ['entries'] as const,
  forIssue: (issueId: string) => ['entries', issueId] as const,
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A printer's issues, most recently updated first, each with its entry count. */
export function usePrinterIssues(printerId: string) {
  return useQuery({
    queryKey: issueKeys.forPrinter(printerId),
    enabled: supabase !== null,
    queryFn: async (): Promise<IssueSummary[]> => {
      const { data, error } = await supabase!
        .from('issues')
        .select(`${ISSUE_COLUMNS}, entries(count)`)
        .eq('printer_id', printerId)
        .order('updated_at', { ascending: false })
      if (error) throw error
      return (data as unknown as (Issue & { entries: { count: number }[] })[]).map(({ entries, ...issue }) => ({
        ...issue,
        entry_count: entries[0]?.count ?? 0,
      }))
    },
  })
}

export function useIssue(id: string) {
  return useQuery({
    queryKey: issueKeys.one(id),
    enabled: supabase !== null,
    queryFn: async (): Promise<IssueWithPrinter | null> => {
      if (!UUID.test(id)) return null
      const { data, error } = await supabase!
        .from('issues')
        .select(`${ISSUE_COLUMNS}, printer:printers(id, name, status)`)
        .eq('id', id)
        .maybeSingle()
      if (error) throw error
      return data as unknown as IssueWithPrinter | null
    },
  })
}

/** An issue's entries, newest first (the add form sits above them). */
export function useEntries(issueId: string) {
  return useQuery({
    queryKey: entryKeys.forIssue(issueId),
    enabled: supabase !== null,
    queryFn: async (): Promise<Entry[]> => {
      const { data, error } = await supabase!
        .from('entries')
        .select(ENTRY_COLUMNS)
        .eq('issue_id', issueId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as unknown as Entry[]
    },
  })
}

/** Issues and entries change printer cards (open counts) too, so refresh all three. */
function useInvalidateLog() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: issueKeys.all }),
      queryClient.invalidateQueries({ queryKey: entryKeys.all }),
      queryClient.invalidateQueries({ queryKey: printerKeys.all }),
    ])
}

export type NewIssue = { printer_id: string; title: string; description: string; printerStatus?: PrinterStatus }

export function useCreateIssue() {
  const invalidate = useInvalidateLog()
  return useMutation({
    mutationFn: async ({ printerStatus, ...issue }: NewIssue) => {
      const { data, error } = await supabase!.from('issues').insert(issue).select('id').single()
      if (error) throw error
      if (printerStatus) {
        const { error: statusError } = await supabase!
          .from('printers')
          .update({ status: printerStatus })
          .eq('id', issue.printer_id)
        if (statusError) throw statusError
      }
      return data.id as string
    },
    onSuccess: invalidate,
  })
}

export type IssueChanges = Partial<Pick<Issue, 'title' | 'description' | 'status' | 'resolution' | 'resolved_at'>>

export function useUpdateIssue(id: string) {
  const invalidate = useInvalidateLog()
  return useMutation({
    mutationFn: async (changes: IssueChanges) => {
      const { error } = await supabase!.from('issues').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteIssue(id: string) {
  const invalidate = useInvalidateLog()
  return useMutation({
    mutationFn: async () => {
      const { data: entries } = await supabase!.from('entries').select('attachments').eq('issue_id', id)
      const { error } = await supabase!.from('issues').delete().eq('id', id)
      if (error) throw error
      await removeAttachments((entries ?? []).flatMap((e) => e.attachments as Attachment[]))
    },
    onSuccess: invalidate,
  })
}

export function useAddEntry(issueId: string) {
  const invalidate = useInvalidateLog()
  return useMutation({
    mutationFn: async (entry: { kind: EntryKind; body: string; attachments?: Attachment[] }) => {
      const { error } = await supabase!.from('entries').insert({ issue_id: issueId, ...entry })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateEntry() {
  const invalidate = useInvalidateLog()
  return useMutation({
    mutationFn: async ({ id, ...changes }: { id: string; kind?: EntryKind; body?: string; created_at?: string }) => {
      const { error } = await supabase!.from('entries').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteEntry() {
  const invalidate = useInvalidateLog()
  return useMutation({
    mutationFn: async (entry: Pick<Entry, 'id' | 'attachments'>) => {
      const { error } = await supabase!.from('entries').delete().eq('id', entry.id)
      if (error) throw error
      await removeAttachments(entry.attachments)
    },
    onSuccess: invalidate,
  })
}
