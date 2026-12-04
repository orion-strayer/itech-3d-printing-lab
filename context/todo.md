# To do

Phases are in priority order. Each ends with something usable. Tick items here, then move finished phases or items to `done.md`.

## Phase 0: Setup (remaining steps need the owner's accounts)
- [ ] Create a private GitHub repo and push.
- [ ] Create one free Supabase project, `itech-3d-printing-lab` (see workflow.md → Account setup).
- [ ] Apply migrations: `npx supabase link --project-ref <ref>` then `npx supabase db push`.
- [ ] Create the Vercel project from the GitHub repo, Root Directory `app`, and add the prod environment variables and `CRON_SECRET`.
- [ ] Check the deployed home page shows "Database: connected", and that `/api/keepalive` shows up under Vercel → Settings → Cron Jobs.

## Phase 1: Troubleshooting log (replaces the legacy app)
- [ ] Auth: Google or Microsoft sign-in (depends on university accounts); `profiles` with role `manager` | `user`.
- [ ] Row-level security for every table (see data_model.md).
- [ ] Printers list and page: status (OK / Degraded / Down / Maintenance), model, location, notes.
- [ ] Issues: open → resolved with a one-line summary; timeline of entries (Note / Tried / Result / Fix) with photos and videos.
- [ ] Shrink photos in the browser before upload; cap videos at 50 MB.
- [ ] Quick-log flow on phones: printer → entry type → text → photo, in under 15 seconds.
- [ ] Search across issues and entries.
- [ ] Live sync with Supabase Realtime; refetch on window focus as a fallback.
- [ ] Lab users can report a problem; managers sort reports into issues.
- [ ] Feedback button on every page → `feedback` table; manager inbox page.
- [ ] Installable on phones (vite-plugin-pwa, manifest, icons).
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
- Google or Microsoft university accounts?
- How many managers? Should lab users sign in just to read?
