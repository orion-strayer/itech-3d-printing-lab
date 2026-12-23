// Types for pipeline.mjs.
import type { CaseSpec } from './engine.mjs'

export type SearchHit = { title: string; url: string; content: string }
export type PipelineIo = {
  chat(system: string, user: string, opts?: { images?: string[] }): Promise<{ json: unknown; model: string } | null>
  search(query: string): Promise<SearchHit[]>
  pageText(url: string): Promise<string>
  linkLoads(url: string): Promise<boolean>
  log?(message: string): void
  step?(n: number, total: number, label: string): void
}
/** What loadCase reads about an issue. */
export type CaseInput = Record<string, unknown> & { id: string; issue_id: string; printer: string; model: string; title: string }

export const STEPS: number
export function symptomTitle(text?: string, max?: number): string
export function tidyTitle(title?: string, description?: string, max?: number): string
export function loadCase(get: (path: string) => Promise<any>, issueId: string, supabaseUrl?: string): Promise<CaseInput>
export function parseJson(text: string): unknown
export function buildGraph(kase: CaseInput, io: PipelineIo, opts?: { images?: string[]; tool?: string }): Promise<CaseSpec | null>
