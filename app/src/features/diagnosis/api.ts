import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { entryKeys } from '../issues/api'
import type { CaseSpec } from './engine.mjs'
import type { Answer } from './useCase'

export type Diagnosis = { issue_id: string; graph: CaseSpec; answers: Answer[]; built_at: string; updated_at: string }

export const diagnosisKeys = {
  all: ['diagnoses'] as const,
  one: (issueId: string) => ['diagnoses', issueId] as const,
}

/** The issue's troubleshooting graph and answers, or null if none was loaded yet. */
export function useDiagnosis(issueId: string) {
  return useQuery({
    queryKey: diagnosisKeys.one(issueId),
    queryFn: async () => {
      const { data, error } = await supabase!.from('diagnoses').select('issue_id, graph, answers, built_at, updated_at').eq('issue_id', issueId).maybeSingle()
      if (error) throw error
      return data as Diagnosis | null
    },
    enabled: !!supabase,
  })
}

/** Load (or replace) the graph. A new graph starts with no answers; the log keeps what was done. */
export function useSaveGraph(issueId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (graph: CaseSpec) => {
      const { error } = await supabase!
        .from('diagnoses')
        .upsert({ issue_id: issueId, graph, answers: [], built_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: diagnosisKeys.one(issueId) }),
  })
}

type EntryKind = 'note' | 'tried' | 'result' | 'fix'

/**
 * Record an answer. A real result also goes into the log as an entry (so the log stays the record);
 * "Unsure" and "Can't do this" only change the troubleshooter.
 */
export function useAnswer(issueId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ answers, answer, entry }: { answers: Answer[]; answer: Answer; entry: { kind: EntryKind; body: string } | null }) => {
      let entryId: string | undefined
      if (entry) {
        const { data, error } = await supabase!.from('entries').insert({ issue_id: issueId, ...entry }).select('id').single()
        if (error) throw error
        entryId = data.id
      }
      const next = [...answers, { ...answer, ...(entryId ? { entry_id: entryId } : {}) }]
      const { error } = await supabase!.from('diagnoses').update({ answers: next, updated_at: new Date().toISOString() }).eq('issue_id', issueId)
      if (error) throw error
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: diagnosisKeys.one(issueId) })
      void queryClient.invalidateQueries({ queryKey: entryKeys.all })
    },
  })
}

/** Undo the last answer and remove its log entry. */
export function useUndoAnswer(issueId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (answers: Answer[]) => {
      const last = answers[answers.length - 1]
      if (!last) return
      const { error } = await supabase!.from('diagnoses').update({ answers: answers.slice(0, -1), updated_at: new Date().toISOString() }).eq('issue_id', issueId)
      if (error) throw error
      if (last.entry_id) await supabase!.from('entries').delete().eq('id', last.entry_id)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: diagnosisKeys.one(issueId) })
      void queryClient.invalidateQueries({ queryKey: entryKeys.all })
    },
  })
}
