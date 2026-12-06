import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { IssueStatus } from '../issues/api'

export type SearchHit = {
  id: string
  title: string
  description: string
  status: IssueStatus
  resolution: string
  updated_at: string
  printer: { id: string; name: string }
  /** A log entry that contains the words, when the issue itself doesn't show them. */
  entry: string | null
}

export const searchKeys = { all: ['search'] as const, q: (q: string) => ['search', q] as const }

/** Issues whose title, details, resolution or log entries contain `q` (at least 2 characters). */
export function useSearch(q: string) {
  const term = q.trim()
  return useQuery({
    queryKey: searchKeys.q(term),
    enabled: supabase !== null && term.length >= 2,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<SearchHit[]> => {
      const { data, error } = await supabase!
        .rpc('search_issues', { q: term })
        .select('id, title, description, status, resolution, updated_at, printer:printers(id, name)')
      if (error) throw error
      const issues = data as unknown as Omit<SearchHit, 'entry'>[]
      if (!issues.length) return []

      // Find the matching entry for issues where the match is only in the log.
      const lower = term.toLowerCase()
      const inIssue = (i: Omit<SearchHit, 'entry'>) =>
        [i.title, i.description, i.resolution].some((t) => t.toLowerCase().includes(lower))
      const needEntry = issues.filter((i) => !inIssue(i)).map((i) => i.id)
      const entryFor = new Map<string, string>()
      if (needEntry.length) {
        const pattern = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
        const { data: entries } = await supabase!
          .from('entries')
          .select('issue_id, body')
          .in('issue_id', needEntry)
          .ilike('body', pattern)
          .order('created_at', { ascending: false })
        for (const e of entries ?? []) if (!entryFor.has(e.issue_id)) entryFor.set(e.issue_id, e.body)
      }

      // Open issues first, then most recently updated.
      return issues
        .map((i) => ({ ...i, entry: entryFor.get(i.id) ?? null }))
        .sort((a, b) => (a.status === b.status ? b.updated_at.localeCompare(a.updated_at) : a.status === 'open' ? -1 : 1))
    },
  })
}

/** About 160 characters of `text` around the first match, so the match is visible. */
export function excerpt(text: string, q: string, size = 160) {
  const flat = text.replace(/\s+/g, ' ').trim()
  const at = flat.toLowerCase().indexOf(q.trim().toLowerCase())
  if (at < 0 || flat.length <= size) return flat.length <= size ? flat : `${flat.slice(0, size)}…`
  const start = Math.max(0, at - Math.floor(size / 3))
  const end = Math.min(flat.length, start + size)
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}
