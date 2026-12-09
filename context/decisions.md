# Decisions

One line each: date, decision, why.

- 2026-12-04: Host in the cloud (Vercel + Supabase), not on a lab PC. eduroam stops phones from reaching a PC on the same Wi-Fi; a cloud app only needs outgoing HTTPS.
- 2026-12-04: Stay on Supabase despite free-plan pausing; a daily Vercel Schedule pings the database. Cheaper than switching; the owner already knows Supabase.
- 2026-12-04: One Supabase project for development, previews and the live site; no local Docker database. The free plan allows 2 active projects and the owner's other app uses one. Safety comes from test-data rules, reviewed migrations and a weekly backup set up before the legacy import (see workflow.md).
- 2026-12-04: React + Vite SPA (not Next.js), Mantine UI, React Router, TanStack Query. Few moving parts; Mantine has mobile-friendly forms, dates and modals built in.
- 2026-12-04: App and its tool configs live in `app/`; no `config/` folder. npm, Vite, TypeScript and Vercel expect configs next to `package.json`. Vercel Root Directory = `app`.
- 2026-12-04: `CLAUDE.md` at the repo root, not in `context/`. Claude Code only auto-loads it from the root.
- 2026-12-04: `assets/` replaces `lib/` + `graphics/` and is Vite's public folder. In JS projects `lib/` usually means code.
- 2026-12-04: Diagnosis assistant uses free academic LLM APIs (Open SAIA, Blablador backup) through an OpenAI-compatible, provider-neutral client. Free; few calls; can swap providers by config.
- 2026-12-04: The assistant needs a real web search API (not just curated links); pick a free one in Phase 2. Troubleshooting depends on finding forum threads and guides users can open themselves.
- 2026-12-04: One request per diagnosis with the history packed in, rather than a multi-step agent. One printer's history fits easily; open models are less reliable at tool loops.
- 2026-12-04: Roboto (Light body) and a navy/blue/gray/white palette, chosen by the owner. Roboto is self-hosted via `@fontsource/roboto`, so no font request goes to Google and nothing extra lives in `assets/fonts/`.
- 2026-12-04: Keep the legacy entry kinds (Note / Tried / Result / Fix). They already work for the owner and map directly into the new database.
- 2026-12-04: Use Vercel Schedules (`schedules` in `app/vercel.json`), not the legacy Cron Jobs (`crons`). Vercel deprecated Cron Jobs; Schedules add run history and a Run button. Path target with GET, so the route and `CRON_SECRET` check are unchanged.
- 2026-12-05: Google sign-in (owner's choice). Works with any Google account, free, no email limits. Email/password sign-up is turned off in Supabase so Google is the only way in.
- 2026-12-05: Printers, issues and entries are readable without signing in (owner's choice), so a QR scan opens a printer's log instantly. Author names show only to signed-in users.
- 2026-12-05: Anyone can report a problem without signing in (owner's choice). Reports go to their own `reports` table, which managers turn into issues, so the log itself stays manager-written. Reports and their photos are visible to everyone (owner's choice), so people can see a problem was already reported. Report photos: images only, 10 MB.
- 2026-12-05: Migrations are tested in an in-memory Postgres (PGlite) with Supabase stubs before every push (`npm run test:db`), because the only database holds real data.
- 2026-12-05: Google sign-in stays in Testing mode for now (owner's choice): only listed test users can sign in, which is enough while only managers sign in. Publishing needs the /privacy page live with a contact email.
- 2026-12-05: Sign-in uses the PKCE flow and returns to the page it started from; the header shows initials, not the Google photo, so no image request goes to Google.
- 2026-12-05: Issue timeline shows newest entries first with the add form above them, so the phone quick-log needs no scrolling. A resolved issue's one-line summary is shown on the printer page's History so the next person finds the fix fast.
- 2026-12-05: An accepted report becomes a Note entry that points at the report's own photos in `report-photos` (no copy). Deleting that entry deletes the photos too, so the report then shows none; acceptable, since the issue is the record. Only dismissed reports can be deleted, so a delete never breaks an entry.
- 2026-12-06: New colours (owner's choice): white/black background, black/white text, gray structure, one blue accent; replaces the navy/off-white palette.
- 2026-12-06: Lab users add to an open issue through a report tied to it, not by writing log entries directly (owner's request): anyone can contribute without signing in, and a manager adds it to the log with one tap. Managers use the same "Report a problem" button to note an observation they'll sort later.
- 2026-12-06: Live updates only invalidate cached queries (one Realtime channel, batched for 300 ms) instead of patching data from the change events: simpler, and row-level security still decides what each person sees. Refetch on focus and reconnect covers what Realtime misses while a phone sleeps.
- 2026-12-06: Search sits in the header on every page rather than in the tab bar: the tab bar is full, and finding past fixes is the log's main use.
- 2026-12-06: The service worker caches only the app shell, never Supabase data, so nobody sees a stale printer status. New versions wait for a tap on Reload rather than reloading themselves, so a half-typed report isn't lost.
- 2026-12-06: New logo (owner's choice): a filament spool in black dots, replacing the navy printer-frame icon. Stored as SVG circles traced from the owner's image, so it's sharp at every size; a dots-only version follows light/dark mode in the header.
- 2026-12-09: Weekly backup goes to encrypted GitHub release assets (owner chose the weekly backup over a one-off dump). Release assets don't count against the free plan's 500 MB Actions artifact storage, and the files stay private with the repo. Storage files are listed from `storage.objects` over the same database connection and downloaded via public URLs, so the only secrets are the database password and the passphrase (no service-role key).
- 2026-12-09: Hand-off notes ("where we left off") live in `context/log.md`, dated, newest first; `todo.md` holds only tasks (owner's request).
