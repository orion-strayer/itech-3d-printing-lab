# Done

Newest first. One line per item, with the date.

## Phase 1: Troubleshooting log (in progress)
- 2026-12-05: Applied migration `20261205130000_storage_managers_read_objects.sql` (managers can select files in `media` and `report-photos`, which Storage needs before it deletes them). Checked in the app: deleting an entry now removes its photo from storage. Deleted the two leftover test files. Supabase's CDN can keep serving a deleted file's cached copy for a while.
- 2026-12-05: Photos and videos on entries: picker with removable previews (`components/AttachmentPicker.tsx`, up to 6 per entry), photos shrunk in the browser to 1600 px JPEG (`lib/media.ts`), videos over 50 MB refused, files at `media/<issue_id>/`, gallery in the timeline (tap a photo for full size, videos play inline). Deleting an entry or issue also deletes its files (needs migration `20261205130000`). Found that Storage deletes nothing without a select policy; added one for managers, tested in `test:db`.
- 2026-12-05: Issues (`app/src/features/issues/`): printer page lists open issues and resolved history; managers open an issue (optionally changing the printer's status), add Note / Tried / Result / Fix entries, edit or delete entries, resolve with a one-line summary (pre-filled from the latest Fix), reopen, edit and delete issues. Issue page at `/issues/:id`. Visitors read everything without author names (checked with the publishable key).
- 2026-12-05: Printers (`app/src/features/printers/`): list at `/printers` and a status grid on Home (status word + icon + colour, open-issue count), printer page at `/printers/:id`. Managers add, edit, change status from a menu, archive/unarchive ("Show archived printers") and delete printers with no issues. "TEST printer" exists in the live database for testing.
- 2026-12-05: `/users` page for managers (account menu → Users): everyone who signed in with email, join date and role; promote / demote with a confirm step; managers can't demote themselves. Phase 1 auth item done.
- 2026-12-05: Google sign-in in the app: "Sign in" button in the header (returns to the same page), avatar menu with name, email, role and Sign out, sign-in errors shown as a dismissible alert. `useAuth()`, `useProfile()` and `useIsManager()` in `app/src/lib/auth.ts`; `AuthProvider` refetches all queries on sign-in/out. Checked that the button reaches Google's account chooser; a full sign-in still needs the owner.
- 2026-12-05: Applied migration `20261205000000_troubleshooting_log.sql` to the live database: profiles (auto-created on sign-in), printers, issues, entries, reports, feedback, `search_issues()`, role functions, Realtime, and the `media` and `report-photos` storage buckets, all with row-level security. Checked against the live database with the publishable key.
- 2026-12-05: Added `npm run test:db`: runs all migrations in an in-memory Postgres (PGlite) and checks 44 access rules for visitors, lab users and managers. Runs in CI.
- 2026-12-05: Added the `/privacy` page (linked from the sidebar and the More page), needed before publishing Google sign-in.

## Phase 0: Setup
- 2026-12-04: Vercel Schedule `supabase-keepalive` deployed; a manual run succeeded. Phase 0 complete.
- 2026-12-04: Live at https://itech-3d-printing-lab.vercel.app: GitHub repo `orion-strayer/itech-3d-printing-lab`, Supabase project `ddbbsoxnvhfkzjglggxa` with the `ping()` migration pushed, Vercel env vars set. Home shows "Database: connected"; `/api/keepalive` is deployed and rejects requests without `CRON_SECRET`.
- 2026-12-04: Moved the local prototype (server.js, public/, start.bat) into `legacy/`; it still runs and reads the root `data/` folder.
- 2026-12-04: Scaffolded `app/` (Vite, React, TypeScript, Mantine, React Router, TanStack Query, Supabase client) with a responsive shell: sidebar on laptops, bottom tab bar on phones, placeholder pages for every section.
- 2026-12-04: Added `supabase/` with a `ping()` migration, and a daily Vercel Schedule (`supabase-keepalive` → `app/api/keepalive.ts`, moved from the deprecated Cron Jobs) that calls it so the free project never pauses.
- 2026-12-04: Added GitHub Actions CI (lint + typecheck + build).
- 2026-12-04: Applied the owner's design: Roboto (Light body), navy/blue/gray/white Mantine theme, navy-tinted dark mode, recoloured logo.
- 2026-12-04: Wrote README, CLAUDE.md and the context docs.
