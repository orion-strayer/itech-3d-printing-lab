import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { AuthContext, takeAuthErrorFromUrl } from '../lib/auth'
import { supabase } from '../lib/supabase'

// Read once at startup, before anything else rewrites the URL.
const initialError = typeof window === 'undefined' ? null : takeAuthErrorFromUrl()

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(supabase !== null)
  const [error, setError] = useState<string | null>(initialError)

  useEffect(() => {
    if (!supabase) return
    // Fires INITIAL_SESSION once the stored session or the ?code= redirect is read,
    // then SIGNED_IN / SIGNED_OUT / TOKEN_REFRESHED. Don't await Supabase calls here.
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      setLoading(false)
      // What a query returns can depend on who is signed in (e.g. author names).
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        void queryClient.invalidateQueries()
      }
    })
    return () => data.subscription.unsubscribe()
  }, [queryClient])

  return (
    <AuthContext.Provider value={{ loading, session, error, clearError: () => setError(null) }}>
      {children}
    </AuthContext.Provider>
  )
}
