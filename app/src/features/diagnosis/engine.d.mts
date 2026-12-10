// Types for engine.mjs (plain JS, shared with the prototype and its Node scripts).

export type Cite = { source: string; quote: string; check?: { status: string; at?: string; via?: string } }
export type Source = { id: string; type: string; title?: string; url?: string; text?: string; check?: { status: string; at?: string } }
export type Symptom = { id: string; scope: string; text: string; origin?: string; presenting?: boolean; cites?: Cite[] }
export type Mechanism = { id: string; label: string; short?: string; why?: string; cites?: Cite[] }
export type Factor = { symptom: string; effect: string; why?: string }
export type Hypothesis = { id: string; label: string; short?: string; why?: string; prior: string; via?: string; factors?: Factor[]; cites?: Cite[] }
export type Outcome = { id: string; label: string }
export type Part = { name: string; euros: number; days: number | null; inStock: boolean }
export type Link = { title: string; url: string }
export type Action = {
  id: string
  kind: 'test' | 'fix'
  label: string
  short?: string
  howto?: string
  who?: string
  minutes?: number
  risk?: string
  links?: Link[]
  cites?: Cite[]
  final?: boolean
  watch?: boolean
  after_stopgap?: boolean
  parts: Part[]
  euros: number
  cost: number
  /** Minutes the printer stays down waiting for outside help (the hand-over step). */
  wait?: number
  /** The test print asked for once a fix seems to work (printer Down). */
  verify?: boolean
  outcomes: Outcome[]
  like?: number[][]
  r?: number[]
  cure?: number[]
  stopgap?: boolean
}
export type Evidence = { action: string; outcome: string; symptom?: string; source?: string; note?: string; at?: string; [key: string]: unknown }
export type CaseSpec = {
  case?: { id?: string; title?: string; printer?: string; model?: string; printer_status?: string; [key: string]: unknown }
  settings?: Partial<Settings>
  sources?: Source[]
  symptoms?: Symptom[]
  mechanisms?: Mechanism[]
  hypotheses?: Hypothesis[]
  actions?: unknown[]
  evidence?: Evidence[]
  author?: string
  [key: string]: unknown
}
export type Settings = { euroMinutes: number; depth: number; recurMinutes: number; verifyMinutes: number; outsideWaitHours: number }
export type CiteStatus = { status: 'checked' | 'unchecked' | 'not_found'; src?: Source; check?: { at?: string } } & Cite
export type Support = { status: 'checked' | 'unchecked' | 'not_found' | 'none' | 'exempt'; cites: CiteStatus[]; rejected: unknown[] }
export type Model = {
  spec: CaseSpec
  settings: Settings
  verify: { label: string; minutes: number } | null
  verifyAction: Action | null
  symptoms: Map<string, Symptom>
  hyps: Hypothesis[]
  hIndex: Map<string, number>
  mechanisms: Map<string, Mechanism>
  prior: number[]
  actions: Action[]
  aIndex: Map<string, number>
  stage2: { actions: Action[]; aIndex: Map<string, number> }
  sources: Map<string, Source>
  support: Map<string, Support>
  review: { kind: 'symptom' | 'cause' | 'step'; item: { id: string; label?: string; text?: string; kind?: string }; status: string }[]
}
export type TraceEntry = { evidence: Evidence; action: Action; before: number[]; after: number[]; stage?: 'stopgap'; verified?: string; pending?: boolean }
export type State = { belief: number[]; used: Set<string>; solved: string | null; stage: 1 | 2; stopgap: string | null; pOpen: number; trace: TraceEntry[]; verifying: string | null }
export type Ranked = {
  action: Action
  expectedCost: number
  pWorks: number | null
  infoBits: number | null
  outcomes: (Outcome & { p: number; belief: number[]; top: Hypothesis; topP: number })[]
}
export type Leading = { hyp: Hypothesis; p: number }
export type FixStep = { action: Action; pWorks: number; reach: number }
export type TreeNode =
  | { type: 'done'; reach: number }
  | { type: 'fixes'; steps: FixStep[]; cost: number; reach: number; leading: Leading }
  | {
      type: 'step'
      action: Action
      expectedCost: number
      alternatives: { action: Action; expectedCost: number }[]
      reach: number
      leading: Leading
      branches: { outcome: Outcome; p: number; leading: Leading; node: TreeNode }[]
    }

export const PRIOR: Record<string, number>
export const FACTOR: Record<string, number>
export const CHANCE: Record<string, number>
export const RESOLVES: Record<string, number>
export const RISK_MINUTES: Record<string, number>
export const SCOPES: string[]
export const ORDER_AHEAD: number
export const CAUSE_OPEN: number
export const NO_RESULT: Record<'unsure' | 'skipped', string>

export function compile(spec: CaseSpec): Model
export const VERIFY_ID: string
export function oddsMoves(model: Model, t: TraceEntry | undefined, trace?: TraceEntry[]): { h: Hypothesis; before: number; after: number }[] | null
export function replay(model: Model, evidence: Evidence[]): State
export function rank(model: Model, state: State, depth?: number): Ranked[]
export function explain(model: Model, state: State, ranked: Ranked[], i: number): string[]
export function planTree(model: Model, belief: number[], available: Action[], depth: number, reach?: number): TreeNode
export function stageActions(model: Model, state: State): Action[]
export function stageAction(model: Model, state: State, id: string): Action | undefined
export function orderAhead(model: Model, state: State): { action: Action; p: number }[]
export function partsText(a: Action): string
export function evidenceEffect(model: Model, action: Action, outcomeId: string): { hyp: Hypothesis; ratio: number }[]
export function closes(action: Action, outcomeId: string): boolean
