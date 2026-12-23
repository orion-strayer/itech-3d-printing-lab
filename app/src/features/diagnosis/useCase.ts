import { useLocalStorage } from '@mantine/hooks'
import { useMemo } from 'react'
import { compile, rank, replay, type CaseSpec, type Evidence, type Model, type Ranked, type Settings, type State } from './engine.mjs'

export type Answer = Evidence & { at: string; entry_id?: string }

export const DEFAULT_SETTINGS: Pick<Settings, 'depth' | 'euroMinutes' | 'verifyMinutes' | 'outsideWaitHours'> = { depth: 2, euroMinutes: 4, verifyMinutes: 60, outsideWaitHours: 48 }

/** Planner settings, per browser. */
export function useDiagnosisSettings() {
  const [stored, set] = useLocalStorage({ key: 'dx:settings', defaultValue: DEFAULT_SETTINGS, getInitialValueInEffect: false })
  // Settings saved before a setting existed get its default; 5 min per euro was the old default (now €15 an hour).
  const merged = { ...DEFAULT_SETTINGS, ...stored }
  if (merged.euroMinutes === 5) merged.euroMinutes = DEFAULT_SETTINGS.euroMinutes
  return [merged, set] as const
}

export type CaseView = {
  model: Model
  /** Results mapped from the log when the graph was built. */
  log: (Evidence & { fromLog: true })[]
  answers: Answer[]
  start: State
  st: State
  ranked: Ranked[]
}

/** Compile the graph with the settings and the printer's live status, then replay log + answers. */
export function useCaseView(spec: CaseSpec | null, answers: Answer[], printerStatus?: string) {
  const [settings] = useDiagnosisSettings()
  return useMemo((): { view: CaseView | null; error: string | null } => {
    if (!spec) return { view: null, error: null }
    try {
      const model = compile({
        ...spec,
        case: { ...spec.case, ...(printerStatus ? { printer_status: printerStatus } : {}) },
        settings: { ...(spec.settings ?? {}), ...settings },
      })
      const log = (spec.evidence ?? []).map((e) => ({ ...e, fromLog: true as const }))
      const start = replay(model, log)
      const st = replay(model, [...log, ...answers])
      return { view: { model, log, answers, start, st, ranked: st.solved ? [] : rank(model, st, settings.depth) }, error: null }
    } catch (e) {
      return { view: null, error: e instanceof Error ? e.message : String(e) }
    }
  }, [spec, answers, printerStatus, settings])
}
