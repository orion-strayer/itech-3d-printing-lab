import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/** Null until VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are set (see app/.env.example). */
export const supabase = url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null
