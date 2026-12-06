# To do

Phases are in priority order. Each ends with something usable. Tick items here, then move finished phases or items to `done.md`.

## Where we left off (2026-12-05)
- **Branch:** `phase1-troubleshooting-log`, pushed; draft PR https://github.com/orion-strayer/itech-3d-printing-lab/pull/1. Branch preview: https://itech-3d-printing-lab-git-phase1-troubleshooting-log-orion-27ce.vercel.app (behind Vercel login). The live site still runs Phase 0 from `main`.
- **Database:** the Phase 1 migration (`supabase/migrations/20261205000000_troubleshooting_log.sql`) **is applied to the live database**. Checked from outside with the publishable key: anon can read printers, reports, entries and search; can't read emails or feedback; can't write printers. All tables are still empty.
- **Built on the branch so far:** the migration, its access test (`npm run test:db`, also in CI), the `/privacy` page (contact `st198561@stud.uni-stuttgart.de`), and Google sign-in (header button, avatar menu, `useAuth`/`useProfile`/`useIsManager`). No printer UI yet.
- **Owner's setup, in progress (Google sign-in):**
  - [x] Google Cloud project and OAuth web client created.
  - [x] Client ID pasted into Supabase and Google provider on; **Email** provider off (checked 2026-12-05 via the public auth settings). Owner signed in on localhost and is manager (2026-12-05), so the whole Google setup works.
  - [x] Supabase → Authentication → URL Configuration: Site URL `https://itech-3d-printing-lab.vercel.app`; Redirect URLs `http://localhost:5173/**` and `https://itech-3d-printing-lab-*-orion-27ce.vercel.app/**`.
  - [x] Owner's Google account added under Google Auth Platform → Audience → Test users (app stays in Testing mode for now).
  - [x] After the owner's first sign-in, make them manager in the Supabase SQL editor: `update public.profiles set role = 'manager' where email = '<owner's Google email>';`
- **Next:** owner signs in once at `http://localhost:5173` (proves secret, redirect URLs and test user), then gets made manager. Then build: reports and the feedback button, live sync/search/installable app, the weekly backup workflow, the legacy import, and the QR sheet. Test everything with a printer named "TEST printer" and delete it afterwards.
- **Notes for the next session:**
  - Agents running `npx supabase db push --remote` must add `--yes`, and only after the owner approves the migration; run `npm run test:db` first.
  - The report form must label the name field "Your name (optional, shown to everyone)": reports are public.
  - Embedding `profiles(name)` in entry queries works for visitors who aren't signed in (the name comes back null), so one query serves both.

## Remote Control day plan
One long session the owner steers from their phone (Claude mobile app / claude.ai/code). The schema, policies and storage buckets are already live, so no migration is expected today; if one turns up, stop and ask.

**Before the owner leaves the PC (about 10 minutes, PC only):**
- [x] Windows: Settings → System → Power → when plugged in, sleep **Never** for today. Charger in, lid open. (The app keeps the PC awake only while Claude is working, not while it waits for an answer; a sleeping PC drops Remote Control.)
- [x] Sign in once at `http://localhost:5173` in the browser pane. This proves the secret, redirect URLs and test user, and leaves a signed-in session in the pane for Claude's manager tests.
- [x] Make the owner manager (Supabase SQL editor, works from a phone too): `update public.profiles set role = 'manager' where email = '<owner's Google email>';`
- [x] Approve pushing `phase1-troubleshooting-log` and opening a **draft** PR, so every push gets a Vercel preview link to test on the phone. Previews write to the real database: only touch "TEST printer".

**Blocks, in order.** Each block: build, lint, build, check in the pane at 375 px and laptop width, commit, push, then post the preview link and a 2-minute phone test list. The owner answers when convenient; Claude goes on with the next block meanwhile unless the answer is needed first.
1. [x] Commit sign-in. Users page for managers: list people, promote/demote via `set_user_role` (`list_users()` for emails). Menu link "Users" for managers.
2. [x] Printers list (status word + colour) and printer page; managers add/edit/archive. Create "TEST printer".
3. [x] Issues: open an issue, timeline of Note/Tried/Result/Fix entries, resolve with a one-line summary, reopen. Quick-log path from the printer page, timed on a phone (target under 15 s).
4. [x] Photos and videos on entries: shrink images in the browser, reject videos over 50 MB, `media/<issue_id>/<file>`.
5. [x] Reports: "Report a problem" form on the printer page (name field "Your name (optional, shown to everyone)", up to 3 photos); manager inbox to accept into an issue or dismiss. Feedback button on every page + manager inbox. (The manager side of the inbox isn't clicked through in the pane yet: Claude signed the pane out by mistake. Accept from the printer page and dismiss were tested before that.)
6. [x] Search page (`search_issues`), Realtime invalidation, refetch on focus.
7. [ ] Installable app (vite-plugin-pwa, manifest, icons).
- Stretch, or the next day: weekly backup workflow (needs the owner to add a GitHub secret), then the legacy import, then the QR sheet.

**Owner check-ins (all doable from the phone):** phone test of each preview; answers to questions as they come up; approval for anything outside the plan. At the end of the day: delete "TEST printer" data, update this file and `done.md`, and leave the draft PR open (no merge without the owner).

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
- [ ] Installable on phones (vite-plugin-pwa, manifest, icons).
- [x] `/privacy` page: what's stored, who sees it, how to get it deleted (EU users, so GDPR applies).
- [ ] Publish the Google app (owner, later): Branding needs homepage `https://itech-3d-printing-lab.vercel.app` and privacy link `https://itech-3d-printing-lab.vercel.app/privacy`. Until then it stays in Testing mode: add each manager under Audience → Test users (max 100).
- [ ] Weekly database backup via GitHub Actions, set up **before** the legacy import (one project holds the only copy of real data; the free plan has no downloadable backups).
- [ ] `scripts/import-legacy.ts`: move `data/db.json` and `data/media/` into Supabase.
- [ ] QR sticker for each printer linking to its page (printable sheet).
- [ ] Done when: used on a phone over eduroam for a week.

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
- [ ] Feedback categories: the sender picks what it's about (this website, the lab itself, a printer, other), and the inbox can filter by it. Needs a `category` column on `feedback`.
- [ ] Move media to Cloudflare R2 if Supabase's 1 GB storage gets tight.
- [ ] Google's own sign-in button (Google Identity Services + `supabase.auth.signInWithIdToken`) on the live site and localhost, so Google's screen names our site instead of `ddbbsoxnvhfkzjglggxa.supabase.co`. Load Google's script only when someone taps Sign in. Owner adds `http://localhost`, `http://localhost:5173` and `https://itech-3d-printing-lab.vercel.app` to the OAuth client's Authorized JavaScript origins. Vercel previews keep the current redirect sign-in (their addresses change per deploy). Afterwards brand verification can show the app name. (A Supabase custom domain would also fix it but is paid.)

## Open questions for the owner
- Printer models in the lab (decides the assistant's trusted help sites)?
- How many managers besides the owner? (They can be promoted in the app.)
