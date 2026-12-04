# To do

Phases are in priority order. Each ends with something usable. Tick items here, then move finished phases or items to `done.md`.

## Where we left off (2026-12-05)
- **Branch:** `phase1-troubleshooting-log` (not merged into `main`, not pushed to GitHub). The live site still runs Phase 0 from `main`.
- **Database:** the Phase 1 migration (`supabase/migrations/20261205000000_troubleshooting_log.sql`) **is applied to the live database**. Checked from outside with the publishable key: anon can read printers, reports, entries and search; can't read emails or feedback; can't write printers. All tables are still empty.
- **Built on the branch so far:** the migration, its access test (`npm run test:db`, also in CI), and the `/privacy` page (contact `st198561@stud.uni-stuttgart.de`). No sign-in or printer UI yet.
- **Owner's setup, in progress (Google sign-in):**
  - [x] Google Cloud project and OAuth web client created.
  - [ ] Client ID and secret pasted into Supabase → Authentication → Sign In / Providers → Google; **Email** provider turned off.
  - [ ] Supabase → Authentication → URL Configuration: Site URL `https://itech-3d-printing-lab.vercel.app`; Redirect URLs `http://localhost:5173/**` and `https://itech-3d-printing-lab-*-orion-27ce.vercel.app/**`.
  - [ ] Owner's Google account added under Google Auth Platform → Audience → Test users (app stays in Testing mode for now).
  - [ ] After the owner's first sign-in, make them manager in the Supabase SQL editor: `update public.profiles set role = 'manager' where email = '<owner's Google email>';`
- **Next to build, in order:** sign-in (Google button, session and profile/role hooks, signed-in menu), then printers list and page, issue timeline with uploads, reports and the feedback button, live sync/search/installable app, the weekly backup workflow, the legacy import, and the QR sheet. Test everything with a printer named "TEST printer" and delete it afterwards.
- **Notes for the next session:**
  - Agents running `npx supabase db push --remote` must add `--yes`, and only after the owner approves the migration; run `npm run test:db` first.
  - The report form must label the name field "Your name (optional, shown to everyone)": reports are public.
  - Embedding `profiles(name)` in entry queries works for visitors who aren't signed in (the name comes back null), so one query serves both.

## Phase 1: Troubleshooting log (replaces the legacy app)
- [ ] Auth: Google sign-in; `profiles` with role `manager` | `user`; managers promote others in the app. *(Database side done; UI and Google setup pending.)*
- [x] Row-level security for every table (see data_model.md).
- [ ] Printers list and page: status (OK / Degraded / Down / Maintenance), model, location, notes.
- [ ] Issues: open → resolved with a one-line summary; timeline of entries (Note / Tried / Result / Fix) with photos and videos.
- [ ] Shrink photos in the browser before upload; cap videos at 50 MB.
- [ ] Quick-log flow on phones: printer → entry type → text → photo, in under 15 seconds.
- [ ] Search across issues and entries.
- [ ] Live sync with Supabase Realtime; refetch on window focus as a fallback.
- [ ] Lab users can report a problem; managers sort reports into issues.
- [ ] Feedback button on every page → `feedback` table; manager inbox page.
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
- [ ] Move media to Cloudflare R2 if Supabase's 1 GB storage gets tight.

## Open questions for the owner
- Printer models in the lab (decides the assistant's trusted help sites)?
- How many managers besides the owner? (They can be promoted in the app.)
