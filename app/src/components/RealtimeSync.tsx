import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

/** Which cached queries each table's changes can affect. */
const affects: Record<string, QueryKey[]> = {
  printers: [['printers'], ['issues']], // issue pages show the printer's status
  issues: [['issues'], ['printers'], ['search']], // printer cards count open issues
  entries: [['entries'], ['issues'], ['search']], // issue cards count entries
  reports: [['reports'], ['inbox-count']],
  feedback: [['feedback'], ['inbox-count']],
  diagnoses: [['diagnoses']],
}

/**
 * Live updates: when anyone changes the log, refetch what's on screen (Supabase Realtime,
 * filtered by row-level security). Changes are batched for a moment so a burst of writes
 * (e.g. accepting a report) causes one refetch. After a reconnect, e.g. when a phone wakes up,
 * everything is refetched to catch what was missed. Renders nothing.
 */
export function RealtimeSync() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    const pending = new Set<string>()
    let timer: ReturnType<typeof setTimeout> | undefined
    let joinedBefore = false

    const flush = () => {
      const keys = new Map<string, QueryKey>()
      for (const table of pending) for (const key of affects[table] ?? []) keys.set(JSON.stringify(key), key)
      pending.clear()
      for (const key of keys.values()) void queryClient.invalidateQueries({ queryKey: key })
    }

    let channel = client.channel('lab-changes')
    for (const table of Object.keys(affects)) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        pending.add(table)
        clearTimeout(timer)
        timer = setTimeout(flush, 300)
      })
    }
    channel.subscribe((status) => {
      if (status !== 'SUBSCRIBED') return
      if (joinedBefore) void queryClient.invalidateQueries()
      joinedBefore = true
    })

    return () => {
      clearTimeout(timer)
      void client.removeChannel(channel)
    }
    // Re-subscribe when the signed-in user changes, so row-level security sees the right person.
  }, [queryClient, userId])

  return null
}
