# Done

Newest first. One line per item, with the date.

## Phase 0: Setup
- 2026-12-04: Moved the local prototype (server.js, public/, start.bat) into `legacy/`; it still runs and reads the root `data/` folder.
- 2026-12-04: Scaffolded `app/` (Vite, React, TypeScript, Mantine, React Router, TanStack Query, Supabase client) with a responsive shell: sidebar on laptops, bottom tab bar on phones, placeholder pages for every section.
- 2026-12-04: Added `supabase/` with a `ping()` migration, and a daily Vercel cron (`app/api/keepalive.ts`) that calls it so the free project never pauses.
- 2026-12-04: Added GitHub Actions CI (lint + typecheck + build).
- 2026-12-04: Applied the owner's design: Roboto (Light body), navy/blue/gray/white Mantine theme, navy-tinted dark mode, recoloured logo.
- 2026-12-04: Wrote README, CLAUDE.md and the context docs.
