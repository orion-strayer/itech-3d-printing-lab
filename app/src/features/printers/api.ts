import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleX,
  IconTool,
  type Icon,
} from '@tabler/icons-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

export type PrinterStatus = 'ok' | 'degraded' | 'down' | 'maintenance'

export type Printer = {
  id: string
  name: string
  model: string
  location: string
  status: PrinterStatus
  notes: string
  archived: boolean
  created_at: string
  updated_at: string
}

export type PrinterWithCounts = Printer & { open_issues: number }

export type PrinterInput = Pick<Printer, 'name' | 'model' | 'location' | 'status' | 'notes'>

/** Status is never shown by colour alone: always word + icon (graphic_design.md). */
export const statusMeta: Record<PrinterStatus, { label: string; color: string; icon: Icon }> = {
  ok: { label: 'OK', color: 'green', icon: IconCircleCheck },
  degraded: { label: 'Degraded', color: 'orange', icon: IconAlertTriangle },
  down: { label: 'Down', color: 'red', icon: IconCircleX },
  maintenance: { label: 'Maintenance', color: 'stone', icon: IconTool },
}

export const statusOrder: PrinterStatus[] = ['ok', 'degraded', 'down', 'maintenance']

const COLUMNS = 'id, name, model, location, status, notes, archived, created_at, updated_at'

type Row = Printer & { issues: { count: number }[] }

export const printerKeys = {
  all: ['printers'] as const,
  list: (archived: boolean) => ['printers', 'list', { archived }] as const,
  one: (id: string) => ['printers', 'one', id] as const,
}

/** Printers sorted by name, each with its number of open issues. */
export function usePrinters({ archived = false } = {}) {
  return useQuery({
    queryKey: printerKeys.list(archived),
    enabled: supabase !== null,
    queryFn: async (): Promise<PrinterWithCounts[]> => {
      const { data, error } = await supabase!
        .from('printers')
        .select(`${COLUMNS}, issues(count)`)
        .eq('archived', archived)
        .eq('issues.status', 'open')
        .order('name')
      if (error) throw error
      return (data as Row[]).map(({ issues, ...printer }) => ({
        ...printer,
        open_issues: issues[0]?.count ?? 0,
      }))
    },
  })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function usePrinter(id: string) {
  return useQuery({
    queryKey: printerKeys.one(id),
    enabled: supabase !== null,
    queryFn: async (): Promise<Printer | null> => {
      if (!UUID.test(id)) return null
      const { data, error } = await supabase!.from('printers').select(COLUMNS).eq('id', id).maybeSingle()
      if (error) throw error
      return data as Printer | null
    },
  })
}

function useInvalidatePrinters() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: printerKeys.all })
}

export function useCreatePrinter() {
  const invalidate = useInvalidatePrinters()
  return useMutation({
    mutationFn: async (input: PrinterInput) => {
      const { data, error } = await supabase!.from('printers').insert(input).select('id').single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: invalidate,
  })
}

export function useUpdatePrinter(id: string) {
  const invalidate = useInvalidatePrinters()
  return useMutation({
    mutationFn: async (changes: Partial<PrinterInput & { archived: boolean }>) => {
      const { error } = await supabase!.from('printers').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeletePrinter(id: string) {
  const invalidate = useInvalidatePrinters()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase!.from('printers').delete().eq('id', id)
      // 23503: foreign key; the printer still has issues.
      if (error?.code === '23503') throw new Error('This printer has issues in its log, so it can only be archived.')
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
