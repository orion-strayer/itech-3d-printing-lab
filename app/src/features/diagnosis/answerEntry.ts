import { NO_RESULT, stageAction } from './engine.mjs'
import type { CaseView } from './useCase'

/** The log entry for an answer, so the log stays the record of what was done. */
export function answerEntry(view: CaseView, actionId: string, outcome: string, note: string) {
  if (outcome in NO_RESULT) return null
  const a = stageAction(view.model, view.st, actionId)
  if (!a) return null
  const label = a.outcomes.find((o) => o.id === outcome)?.label ?? outcome
  // Printer Down: "problem gone" is only a fix once the test print works.
  if (a.verify) {
    const fix = view.st.verifying ? stageAction(view.model, view.st, view.st.verifying) : undefined
    const fine = outcome === 'fine'
    const line = `${a.label}: ${label}.${fix ? (fine ? ` “${fix.label}” fixed it.` : ` So “${fix.label}” didn’t fix it after all.`) : ''}`
    return { kind: fine ? ('fix' as const) : ('result' as const), body: [line, note].filter(Boolean).join('\n') }
  }
  const pending = view.model.verify && view.st.stage === 1 && a.kind === 'fix' && !a.final && outcome === 'fixed'
  const kind: 'tried' | 'result' | 'fix' | 'note' = a.watch ? 'note' : a.final || pending ? 'tried' : a.kind === 'test' ? 'result' : outcome === 'fixed' ? 'fix' : 'tried'
  const line = a.watch ? 'Keeping the stopgap and watching for it coming back.' : a.final ? `${a.label}.` : `${a.label}: ${label}${pending ? ' (test print next)' : ''}.`
  return { kind, body: [line, note].filter(Boolean).join('\n') }
}
