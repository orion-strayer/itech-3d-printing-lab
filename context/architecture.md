# Architecture

```
Phone / laptop browser (installable web app)
   │  HTTPS + WebSocket (Realtime) — works on eduroam and mobile data
   ▼
Vercel (free)            Supabase (free)
 app/dist  static SPA     Postgres + row-level security
 app/api   keep-alive fn  Auth (Google/Microsoft sign-in)
   │ daily ping ───────►  Storage (photos, videos)
                          Realtime (live sync)
                          Edge Functions ──► LLM API (SAIA / Blablador) + web search API
```

## Why this shape
- No server of our own: the browser talks to Supabase directly, and row-level security decides what each user may read or write.
- Anything secret (LLM keys, search API key) lives in Supabase Edge Functions, never in the browser.
- The free Supabase project pauses after 7 idle days; `app/api/keepalive.ts` runs daily (Vercel Schedule `supabase-keepalive`) and calls `public.ping()`.

## Folders
- `app/src/main.tsx`: providers (Mantine, TanStack Query, router).
- `app/src/router.tsx`: all routes. `app/src/nav.ts`: navigation items.
- `app/src/components/`: shared UI (e.g. `AppLayout`).
- `app/src/pages/`: one file per route until a section grows; then move it to `app/src/features/<section>/` (components, hooks and queries together).
- `app/src/features/diagnosis/`: the troubleshooter. `engine.mjs` and `sources.mjs` are plain JS with `.d.mts` types, shared with `prototypes/diagnosis-engine/` (its Node scripts and page re-export them). `pipeline.mjs` is the graph-building pipeline (prompts, quote checks), shared with `prototypes/diagnosis-engine/build-graph.mjs`; the app runs it in the manager's tab (`regenerate.ts`) and makes each model call, search and page fetch through the `graph-step` Edge Function. Dev-only page `/dev/troubleshooter` loads the prototype's case files from its server (port 5180) without the database.
- `app/src/lib/`: clients and helpers (`supabase.ts`).
- `app/api/`: Vercel functions (only the keep-alive so far).
- `supabase/migrations/`: every database change, in order. `supabase/functions/`: Edge Functions (Phase 2).
- `assets/`: web-ready fonts, graphics and icons, served from the site root (Vite `publicDir`).

## Data flow conventions
- Reads and writes go through TanStack Query hooks per feature; Realtime subscriptions invalidate the matching query keys.
- `supabase` is `null` when env vars are missing, so the app still renders without a database.
