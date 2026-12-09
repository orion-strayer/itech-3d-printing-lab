# To do

Phases are in priority order. Each ends with something usable. Tick items here, then move finished phases or items to `done.md`.

## Where we left off (2026-12-09)
- **Live:** Phase 1 (blocks 1–7) deployed to https://itech-3d-printing-lab.vercel.app on 2026-12-06 by merging PR https://github.com/orion-strayer/itech-3d-printing-lab/pull/1 into `main`. Start new work on a new branch from `main`.
- **Unpushed docs:** local branch `phase1-backup` = `main` + doc-only commits (test data cleanup, this note). Fold them into the next branch (branch from `phase1-backup`, or cherry-pick) so they reach `main`.
- **Database:** all three migrations are applied to the live database. Test data was deleted 2026-12-07; the live database held only the owner's profile.
- **Real data starts now (2026-12-09):** the owner is in the lab adding the printers (6 in use, 4 of them with problems; a 7th, mostly disassembled, may be skipped or added as Maintenance/archived) and logging a real troubleshooting session on one printer from their phone. **This data must be kept for the foreseeable future.** From here on, never delete or edit real printers, issues, entries or reports to test something; use a "TEST printer" and delete only that.
- **Backup is now urgent.** The free Supabase plan has no downloadable backups and this project is the only copy. The owner declined the weekly backup on 2026-12-07 ("Not now") while the database was empty; raise it again first thing. Stopgap if they still want to wait: a one-off local dump to a gitignored folder (`npx supabase db dump --data-only --linked` plus the `media` and `report-photos` buckets via `npx supabase storage cp -r ss:///<bucket> <dir> --experimental --linked`; check the exact flags with `--help` first).
- **Storage budget:** free plan = 1 GB storage, 500 MB database. Videos up to 50 MB each fill 1 GB fast; if real use shows lots of video, consider a lower cap or a warning.
- **Quick-log timing:** the owner's first phone test took 23 s (issues were at the bottom of the printer page; since fixed: open issues come first). Re-time it during real use; target under 15 s.
- **Diagnosis assistant (Phase 2) estimate, given to the owner 2026-12-09:** about 2–4 hours of Claude's work (Edge Function with the OpenAI-compatible client, web search step, prompt from the printer's log, result card with "Save to log", daily limit, `test:db` checks) plus about 20–30 min of the owner's time: check SAIA/Blablador terms, put the SAIA key (and Blablador as backup) into Supabase Edge Function secrets, sign up for a free search API key, approve one small migration (help links table, rate limit). No SAIA or search keys are in `app/.env.local` yet. Real log data makes the assistant more useful, so logging first is the right order.
- **Printer details, ready but on hold (owner: "save for later", 2026-12-09):** local branch `phase1-printer-details` (not pushed) adds nozzles (size + per-nozzle status, for the XL), one photo per printer, and hides location. Needs migration `20261209150000_printer_nozzles_and_photo.sql` applied **before** the app deploys, or the printer list breaks (it selects the new columns). The owner said no to applying it for now; ask again before pushing. Not yet checked in the browser. Afterwards the owner adds a nozzle size to each existing printer.
- **Next, in order:** backup (or stopgap dump) → help the owner with the real printers and log (answer questions, fix friction they report) → legacy import → QR sheet → Phase 2.
- **The browser pane is signed out** (Claude signed it out by mistake on 2026-12-05). Manager flows need the owner to sign in there again, or to test on the phone. Never enter passwords.
- **Notes for the next session:**
  - Agents running `npx supabase db push --remote` must add `--yes`, and only after the owner approves the migration; run `npm run test:db` first.
  - The report form must label the name field "Your name (optional, shown to everyone)": reports are public.
  - Embedding `profiles(name)` in entry queries works for visitors who aren't signed in (the name comes back null), so one query serves both.
  - The printer Delete button is still untested in the UI; don't test it on a real printer.
  - Self-demotion is blocked (`set_user_role`); the owner asked why. Relaxing it to "allowed if another manager exists" was offered, not requested.

## Phase 1: Troubleshooting log (replaces the legacy app)
- [x] Auth: Google sign-in; `profiles` with role `manager` | `user`; managers promote others in the app.
- [x] Row-level security for every table (see data_model.md).
- [x] Printers list and page: status (OK / Degraded / Down / Maintenance), model, location, notes.
- [x] Issues: open → resolved with a one-line summary; timeline of entries (Note / Tried / Result / Fix) with photos and videos.
- [x] Shrink photos in the browser before upload; cap videos at 50 MB.
- [ ] Quick-log flow on phones: printer → entry type → text → photo, in under 15 seconds.
- [x] Search across issues and entries.
- [x] Live sync with Supabase Realtime; refetch on window focus as a fallback.
- [x] Lab users can report a problem; managers sort reports into issues.
- [x] Feedback button on every page → `feedback` table; manager inbox page.
- [x] Installable on phones (vite-plugin-pwa, manifest, icons).
- [x] `/privacy` page: what's stored, who sees it, how to get it deleted (EU users, so GDPR applies).
- [ ] Publish the Google app (owner, later): Branding needs homepage `https://itech-3d-printing-lab.vercel.app` and privacy link `https://itech-3d-printing-lab.vercel.app/privacy`. Until then it stays in Testing mode: add each manager under Audience → Test users (max 100).
- [ ] Weekly database backup via GitHub Actions, set up **before** the legacy import (one project holds the only copy of real data; the free plan has no downloadable backups). Written 2026-12-09 on branch `phase1-weekly-backup` (`.github/workflows/backup.yml`); merged to `main`; first manual run succeeded 2026-12-09 (database still empty then, 0 Storage files). Left: re-run after the first real data, and the owner test-decrypts one release.
- [ ] `scripts/import-legacy.ts`: move `data/db.json` and `data/media/` into Supabase.
- [ ] QR sticker for each printer linking to its page (printable sheet).
- [ ] Done when: used on a phone over eduroam for a week.

## From the owner's feedback (2026-12-09, first real session)
Sent from an issue page while logging the first real issue. Marked done in the inbox once copied here.
- [ ] **Link Tried and Result:** a Result belongs to a Tried. Idea: one form with two side-by-side text fields (Tried | Result) saved as a pair.
- [ ] **Timeline view of the issue:** observations, tries and fixes organised as a timeline. Entries are already listed newest first; ask the owner what's missing (a visual timeline? Tried→Result pairs? oldest first?).
- [ ] **List formatting in entry text:** Tried (and probably all entry kinds) should support lists and sub-lists. Likely: render a small markdown subset (`-` bullets, indented sub-bullets) when showing entries.
- [ ] **Feedback form: Enter sends, Shift+Enter makes a new line.** (Think about phones: Enter on a phone keyboard usually means new line.)
- [ ] **Feedback form for non-managers: "Send anonymously" option, off by default.** Then `created_by` stays empty.
- [ ] **Plan / next steps on an issue:** a list of what to try next, added by a person or (Phase 2) the assistant.
- [ ] **Possible diagnoses on an issue:** candidate causes, each linked to the observations, tries and fixes that support or rule it out. Fits with the assistant's "likely causes with evidence".
- [ ] **Edit an entry's date:** for things logged after the fact. (Entries can't be edited at all yet; check what "edit" should cover.)
- [ ] **Paste an image from the clipboard** into an entry or report (paste event on the form, plus a "Paste" button where the browser allows it).
- [ ] **Feedback shows the page it was sent from, and the sender can change it:** the page is already saved (`feedback.page_url`); show it in the form as a tappable chip ("About: <page name>") to pick another page, and show it in the inbox as a link.
- [ ] **Ambitious, much later:** clickable, explorable 3D model of each printer (mark where a problem is).

## Phase 2: Diagnosis assistant
- [ ] Provider-neutral, OpenAI-compatible client in a Supabase Edge Function. Open SAIA first, Blablador as backup; base URL, key and model come from secrets/config, not code.
- [ ] Before building: check SAIA/Blablador terms allow use in a shared lab tool, that calls work from the Edge Function, and the rate limits.
- [ ] Web search API: pick a free one (candidates: Tavily, Brave Search API, Google Programmable Search; check current free tiers and terms). The function searches, then passes the results to the model.
- [ ] Prompt with the printer's full history, resolved issues on same-model printers and matching help links; photos only if the model supports images.
- [ ] Output: likely causes (with evidence from the log), checks in order, fixes, links. Check every link loads before showing it.
- [ ] "Save to log" adds the answer as an `ai` entry; managers only; daily request limit; friendly "busy" message on rate limits.
- [ ] Curated help-links table (model, symptom tags, URL, notes).

## Phase 3: Booking calendar
- [ ] Day/week views across printers; database constraint blocks overlapping bookings.
- [ ] Warning banner when booking a printer with open issues; confirm or block when it is Down.
- [ ] Warning badge on existing bookings when a new issue opens on that printer.

## Phase 4: Announcements, FAQ and lab rules
- [ ] Announcements with pinning and expiry, shown on Home.
- [ ] FAQ and rules as markdown pages managers edit in the app.

## Phase 5: Tutorials
- [ ] Sections: Slicing, Using the printer, Troubleshooting. Markdown + images stored in the database.
- [ ] Link resolved issues to troubleshooting tutorials.

## Phase 6: Wishlist and inventory
- [ ] Wishlist: item, link, cost, reason, votes, status (requested → approved → ordered → received).
- [ ] Inventory: filament (material, colour, amount), tools, parts; low-stock alerts.
- [ ] Received wishlist item → inventory item in one tap.

## Phase 7: Polish
- [ ] Dark mode review, accessibility pass.
- [ ] **Feedback rework (owner asked 2026-12-09):** the owner now uses the Feedback button to jot down todo items for the web app, so the inbox will hold their own notes.
  - Dropdown on the feedback form: Website / Printing lab / Other (exact options still to decide with the owner); the inbox filters by it. Needs a `category` column on `feedback`.
  - Inbox separates managers' feedback (notes to self, a todo list) from lab users' feedback. No migration needed for this part: `feedback.created_by` joined to `profiles.role` tells them apart.
- [ ] Move media to Cloudflare R2 if Supabase's 1 GB storage gets tight.
- [ ] Google's own sign-in button (Google Identity Services + `supabase.auth.signInWithIdToken`) on the live site and localhost, so Google's screen names our site instead of `ddbbsoxnvhfkzjglggxa.supabase.co`. Load Google's script only when someone taps Sign in. Owner adds `http://localhost`, `http://localhost:5173` and `https://itech-3d-printing-lab.vercel.app` to the OAuth client's Authorized JavaScript origins. Vercel previews keep the current redirect sign-in (their addresses change per deploy). Afterwards brand verification can show the app name. (A Supabase custom domain would also fix it but is paid.)

## Open questions for the owner
- Printer models in the lab (decides the assistant's trusted help sites)?
- How many managers besides the owner? (They can be promoted in the app.)
