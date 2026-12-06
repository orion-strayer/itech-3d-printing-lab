import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import { supabase } from './supabase'

export type Role = 'user' | 'manager'
export type Profile = { id: string; name: string; role: Role }

export type AuthState = {
  /** True until the stored session (or a sign-in redirect) has been read. */
  loading: boolean
  session: Session | null
  /** Set when Google or Supabase sent the user back with an error. */
  error: string | null
  clearError: () => void
}

export const AuthContext = createContext<AuthState>({
  loading: false,
  session: null,
  error: null,
  clearError: () => {},
})

export function useAuth() {
  return useContext(AuthContext)
}

/** The signed-in user's profile (name and role), or null when signed out. */
export function useProfile() {
  const { session } = useAuth()
  const userId = session?.user.id
  return useQuery({
    queryKey: ['profile', userId],
    enabled: supabase !== null && userId !== undefined,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase!
        .from('profiles')
        .select('id, name, role')
        .eq('id', userId!)
        .maybeSingle()
      if (error) throw error
      return data as Profile | null
    },
  })
}

export function useIsManager() {
  return useProfile().data?.role === 'manager'
}

/** Sends the browser to Google; Supabase brings it back to the current page. */
export async function signInWithGoogle() {
  if (!supabase) throw new Error('Database not configured')
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname },
  })
  if (error) throw error
}

export async function signOut() {
  await supabase?.auth.signOut()
}

const ERROR_PARAMS = ['error', 'error_code', 'error_description']

/**
 * Reads a sign-in error that Supabase put in the URL (query or hash) and removes it,
 * so a reload doesn't show it again. Returns a message for people, or null.
 */
export function takeAuthErrorFromUrl(): string | null {
  const url = new URL(window.location.href)
  const hash = new URLSearchParams(url.hash.slice(1))
  const read = (name: string) => url.searchParams.get(name) ?? hash.get(name)
  const code = read('error_code') ?? read('error')
  const description = read('error_description')
  if (!code && !description) return null

  for (const name of ERROR_PARAMS) {
    url.searchParams.delete(name)
    hash.delete(name)
  }
  url.hash = hash.toString()
  window.history.replaceState(window.history.state, '', url.toString())

  if (code === 'access_denied') return 'Sign-in was cancelled or blocked by Google.'
  return `Sign-in didn't work: ${description ?? code}`
}
