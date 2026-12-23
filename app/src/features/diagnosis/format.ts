import type { Action, CaseSpec } from './engine.mjs'

export const pct = (p: number) => (p >= 0.995 ? '>99%' : p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)
export const mins = (m: number) => (m >= 90 ? `${(m / 60).toFixed(1)} h` : `${Math.round(m)} min`)

export const kindOf = (a: Action) => (a.watch ? 'Watch' : a.verify ? 'Test print' : a.final ? 'Outside help' : a.kind === 'test' ? 'Test' : 'Fix')

/** Where a fact comes from, named with this case's printer and model. */
export function scopeLabel(scope: string | undefined, spec: CaseSpec) {
  const k = spec.case ?? {}
  if (scope === 'case') return 'This case'
  if (scope === 'printer_history') return k.printer ? `${k.printer}’s history` : 'This printer’s history'
  if (scope === 'model') return k.model ? `All ${k.model} printers` : 'This printer model'
  if (scope === 'lab') return 'This lab'
  return scope ?? ''
}
