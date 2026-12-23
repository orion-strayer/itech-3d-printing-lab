import { useCallback, useEffect, useRef, useState } from 'react'
import { useSaveGraph } from './api'
import { BuildError, regenerateGraph, type BuildProgress } from './regenerate'

/** Runs a graph build in this tab and saves the result to the issue. */
export function useBuildGraph(issueId: string) {
  const save = useSaveGraph(issueId)
  const [progress, setProgress] = useState<BuildProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  const running = progress !== null

  const start = useCallback(async () => {
    controller.current?.abort()
    const c = new AbortController()
    controller.current = c
    setError(null)
    setProgress({ step: 0, total: 4, label: 'Starting', lines: [], remaining: null })
    try {
      const graph = await regenerateGraph(issueId, { signal: c.signal, onProgress: setProgress })
      await save.mutateAsync(graph)
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof BuildError || e instanceof Error ? e.message : String(e))
    } finally {
      if (controller.current === c) {
        controller.current = null
        setProgress(null)
      }
    }
  }, [issueId, save])

  const cancel = useCallback(() => {
    controller.current?.abort()
    controller.current = null
    setProgress(null)
  }, [])

  // Leaving the page stops the build; warn before closing the tab.
  useEffect(() => {
    if (!running) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])
  useEffect(() => () => controller.current?.abort(), [])

  return { start, cancel, progress, running, error, clearError: () => setError(null) }
}

export type BuildState = ReturnType<typeof useBuildGraph>
