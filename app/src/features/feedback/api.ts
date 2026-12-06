import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type FeedbackStatus = 'new' | 'done'

export type Feedback = {
  id: string
  message: string
  page_url: string
  user_agent: string
  status: FeedbackStatus
  created_at: string
  /** Null when sent by someone who wasn't signed in. */
  author: { name: string } | null
}

export const feedbackKeys = {
  all: ['feedback'] as const,
  list: (status: FeedbackStatus) => ['feedback', status] as const,
}

/** Anyone can send feedback; the page and browser come along so a bug can be found again. */
export function useSendFeedback() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (message: string) => {
      const { error } = await supabase!.from('feedback').insert({
        message,
        page_url: (location.pathname + location.search).slice(0, 500),
        user_agent: navigator.userAgent.slice(0, 500),
      })
      if (error) throw error
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: feedbackKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['inbox-count'] }),
      ]),
  })
}

/** Managers only (row-level security returns nothing to others). New: oldest first; done: newest 50. */
export function useFeedback(status: FeedbackStatus) {
  return useQuery({
    queryKey: feedbackKeys.list(status),
    enabled: supabase !== null,
    queryFn: async (): Promise<Feedback[]> => {
      const { data, error } = await supabase!
        .from('feedback')
        .select('id, message, page_url, user_agent, status, created_at, author:profiles(name)')
        .eq('status', status)
        .order('created_at', { ascending: status === 'new' })
        .limit(status === 'new' ? 500 : 50)
      if (error) throw error
      return data as unknown as Feedback[]
    },
  })
}

function useInvalidateFeedback() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: feedbackKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['inbox-count'] }),
    ])
}

export function useSetFeedbackStatus() {
  const invalidate = useInvalidateFeedback()
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: FeedbackStatus }) => {
      const { error } = await supabase!.from('feedback').update({ status }).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteFeedback() {
  const invalidate = useInvalidateFeedback()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase!.from('feedback').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
