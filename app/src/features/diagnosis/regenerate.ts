// Builds an issue's troubleshooting graph in the browser: the shared pipeline (pipeline.mjs) runs
// here, and every call that needs a key or a page from another site goes through the graph-step
// Edge Function, one short call at a time.
import { supabase } from '../../lib/supabase'
import type { CaseSpec } from './engine.mjs'
import { buildGraph, loadCase, parseJson, type PipelineIo } from './pipeline.mjs'
import { htmlToText } from './sources.mjs'

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

export type BuildProgress = {
  step: number
  total: number
  label: string
  lines: string[]
  /** The assistant's requests left today (of 800), after the last model call. */
  remaining: number | null
}

export class BuildError extends Error {}

async function token() {
  const { data } = await supabase!.auth.getSession()
  if (!data.session) throw new BuildError('Sign in as a manager to build graphs.')
  return data.session.access_token
}

/** Runs the whole build. Throws BuildError with a readable message; `signal` cancels it. */
export async function regenerateGraph(
  issueId: string,
  { signal, onProgress }: { signal: AbortSignal; onProgress: (p: BuildProgress) => void },
): Promise<CaseSpec> {
  const progress: BuildProgress = { step: 0, total: 4, label: 'Starting', lines: [], remaining: null }
  const emit = () => onProgress({ ...progress, lines: [...progress.lines] })
  const log = (line: string) => {
    progress.lines.push(line)
    emit()
  }

  const call = async (body: Record<string, unknown>) => {
    signal.throwIfAborted()
    const res = await fetch(`${URL_BASE}/functions/v1/graph-step`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${await token()}` },
      body: JSON.stringify(body),
      signal,
    })
    let data: Record<string, unknown> = {}
    try {
      data = await res.json()
    } catch {
      // no body
    }
    return { status: res.status, data }
  }

  const get = async (path: string) => {
    signal.throwIfAborted()
    const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${await token()}` }, signal })
    if (!res.ok) throw new BuildError(`Couldn’t read the issue (${res.status}).`)
    return res.json()
  }

  const io: PipelineIo = {
    // Models are tried in order. A call that runs out of time, or an answer that isn't JSON, moves on
    // to the next model; each try counts against the assistant's limits.
    async chat(system, user) {
      let from = 0
      for (let attempt = 0; attempt < 4; attempt++) {
        const { status, data } = await call({ op: 'chat', issue_id: issueId, system, user, from })
        if (typeof data.remaining === 'number') progress.remaining = data.remaining
        if (status === 429) throw new BuildError(String(data.message ?? 'The assistant has reached its limit.'))
        if (status === 403) throw new BuildError(String(data.error))
        if (status === 200) {
          try {
            const json = parseJson(String(data.text))
            log(`${data.model} answered`)
            return { json, model: String(data.model) }
          } catch {
            log(`${data.model} gave an answer that isn’t a graph; trying the next model`)
          }
        } else if (status === 504) {
          log('The model took too long; trying the next one')
        } else {
          const errors = Array.isArray(data.errors) ? data.errors.join('; ') : ''
          throw new BuildError(`No model answered.${errors ? ` ${errors}` : ` (${status} ${String(data.error ?? '')})`}`)
        }
        if (typeof data.next !== 'number') break
        from = data.next
      }
      throw new BuildError('No model gave a usable answer. Try again later.')
    },
    async search(query) {
      const { data } = await call({ op: 'search', query })
      return Array.isArray(data.hits) ? (data.hits as { title: string; url: string; content: string }[]) : []
    },
    async pageText(url) {
      const { data } = await call({ op: 'page', url })
      if (!data.ok) throw new Error(`HTTP ${String(data.status ?? '?')}`)
      return htmlToText(String(data.html ?? ''))
    },
    async linkLoads(url) {
      const { data } = await call({ op: 'loads', url })
      return data.loads === true
    },
    log,
    step(n, total, label) {
      Object.assign(progress, { step: n, total, label })
      emit()
    },
  }

  try {
    log('Reading the issue, its log and the lab’s history')
    const kase = await loadCase(get, issueId, URL_BASE)
    const graph = await buildGraph(kase, io, { tool: 'the app' })
    if (!graph) throw new BuildError('The build stopped without a graph.')
    return graph
  } catch (e) {
    if (signal.aborted) throw new BuildError('Cancelled.')
    if (e instanceof BuildError) throw e
    throw new BuildError(e instanceof Error ? e.message : String(e))
  }
}
