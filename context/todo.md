# To do

Phases are in priority order. Each ends with something usable. Tick items here, then move finished phases or items to `done.md`.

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
- [ ] Weekly database backup via GitHub Actions, set up **before** the legacy import (one project holds the only copy of real data; the free plan has no downloadable backups). Written 2026-12-09 on branch `phase1-weekly-backup` (`.github/workflows/backup.yml`); merged to `main`; first manual run succeeded 2026-12-09 (database still empty then, 0 Storage files). Left: re-run after the first real data, and the owner test-decrypts one release.
- [ ] `scripts/import-legacy.ts`: move `data/db.json` and `data/media/` into Supabase.
- [ ] Done when: used on a phone over eduroam for a week.

### Log improvements (from the first real session)
- [ ] **Printer details:** nozzles with size and per-nozzle status (multi-tool printers like the XL), one photo per printer, location hidden (the lab is one room). *(owner in chat, 2026-12-09)* Built on local branch `phase1-printer-details`, on hold: needs its migration approved and applied before the deploy (see `log.md`).
- [ ] **Link Tried and Result:** a Result belongs to a Tried. Idea: one form with two side-by-side text fields (Tried | Result) saved as a pair. *(app feedback, 2026-12-09)*
- [ ] **Timeline view of the issue:** observations, tries and fixes organised as a timeline. Owner chose a visual line with dates: entries grouped under day headings, a coloured dot per kind. *(app feedback, 2026-12-09)* Built 2026-12-09 on branch `phase1-log-improvements`; owner to test on the PR preview.
- [ ] **Plan / next steps on an issue:** a list of what to try next, added by a person or (Phase 2) the assistant. *(app feedback, 2026-12-09)*
- [ ] **Edit an entry's date:** for things logged after the fact. Entries can't be edited at all yet; check what "edit" should cover. *(app feedback, 2026-12-09)* Built 2026-12-09 on branch `phase1-log-improvements`; owner to test on the PR preview.
- [ ] **List formatting in entry text:** lists and sub-lists, at least in Tried. Likely: render a small markdown subset (`-` bullets, indented sub-bullets). *(app feedback, 2026-12-09)* Built 2026-12-09 on branch `phase1-log-improvements`; owner to test on the PR preview.
- [ ] **Paste an image from the clipboard** into an entry or report (paste event on the form, plus a "Paste" button where the browser allows it). *(app feedback, 2026-12-09)* Built 2026-12-09 on branch `phase1-log-improvements`; owner to test on the PR preview.

## Phase 2: Diagnosis assistant
- [ ] Provider-neutral, OpenAI-compatible client in a Supabase Edge Function. Open SAIA first, Blablador as backup; base URL, key and model come from secrets/config, not code. Built 2026-12-09 on branch `phase2-assistant`. `supabase/functions/diagnose`; SAIA model is a guess (`llama-3.3-70b-instruct`), set `SAIA_MODEL` if the first call names other models.
- [ ] Check SAIA/Blablador terms allow use in a shared lab tool, and the rate limits (owner). That calls work from the Edge Function is checked on first use.
- [ ] Web search API: pick a free one (candidates: Tavily, Brave Search API, Google Programmable Search; check current free tiers and terms). The function searches, then passes the results to the model. Tavily chosen (owner has a key; `TAVILY_API_KEY` in Supabase secrets).
- [ ] Prompt with the printer's full history, resolved issues on same-model printers and matching help links; photos only if the model supports images. Built 2026-12-09 on branch `phase2-assistant`. Photos not sent yet.
- [ ] Output: likely causes (with evidence from the log), checks in order, fixes, links. Check every link loads before showing it. Built 2026-12-09 on branch `phase2-assistant`. Links limited to the search results and help links given to the model.
- [ ] "Save to log" adds the answer as an `ai` entry; managers only; daily request limit; friendly "busy" message on rate limits. Built 2026-12-09 on branch `phase2-assistant`.
- [ ] Curated help-links table (model, symptom tags, URL, notes). Built 2026-12-09 on branch `phase2-assistant`. Table only: no page to add links yet (add one, or managers add rows in Supabase).
- [ ] **Troubleshooting tree (owner's idea, 2026-12-09):** the assistant returns a decision tree of checks (cheapest first) leading to possible causes; checks already answered by the log are pre-filled; walking it on a phone adds Tried/Result entries; reaching a cause offers "fixed it → resolve". First mockups (walk-through, list, diagram, compact shapes with tap/zoom for details): https://claude.ai/artifact/TBn2A6t3wpFqmNGfMr4Ygf. The owner has "something more evolved" in mind and is designing it in a separate session; nothing built yet.
- [ ] **Possible diagnoses on an issue:** candidate causes, each linked to the observations, tries and fixes that support or rule it out; added by people or by the assistant (its "likely causes with evidence"). *(app feedback, 2026-12-09)*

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
- [ ] Publish the Google app (owner, later): Branding needs homepage `https://itech-3d-printing-lab.vercel.app` and privacy link `https://itech-3d-printing-lab.vercel.app/privacy`. Until then it stays in Testing mode: add each manager under Audience → Test users (max 100).
- [ ] QR sticker for each printer linking to its page (printable sheet).
- [ ] Dark mode review, accessibility pass.
- [ ] **Feedback rework:** the owner uses the Feedback button to jot down todo items for the web app, so the inbox also holds managers' own notes.
  - Category dropdown on the form: Website / Printing lab / Other (exact options still to decide); the inbox filters by it. Needs a `category` column on `feedback`. *(owner in chat, 2026-12-09)*
  - Inbox separates managers' feedback (notes to self, a todo list) from lab users' feedback. No migration needed: `feedback.created_by` joined to `profiles.role` tells them apart. *(owner in chat, 2026-12-09)*
  - Show the page it was sent from as a tappable chip ("About: <page name>") so the sender can pick another page; show it in the inbox as a link. The page is already saved in `feedback.page_url`. *(app feedback, 2026-12-09)*
  - Enter sends, Shift+Enter makes a new line. Think about phones: Enter on a phone keyboard usually means new line. *(app feedback, 2026-12-09)*
  - "Send anonymously" option for non-managers, off by default; then `created_by` stays empty. *(app feedback, 2026-12-09)*
- [ ] Move media to Cloudflare R2 if Supabase's 1 GB storage gets tight.
- [ ] Google's own sign-in button (Google Identity Services + `supabase.auth.signInWithIdToken`) on the live site and localhost, so Google's screen names our site instead of `ddbbsoxnvhfkzjglggxa.supabase.co`. Load Google's script only when someone taps Sign in. Owner adds `http://localhost`, `http://localhost:5173` and `https://itech-3d-printing-lab.vercel.app` to the OAuth client's Authorized JavaScript origins. Vercel previews keep the current redirect sign-in (their addresses change per deploy). Afterwards brand verification can show the app name. (A Supabase custom domain would also fix it but is paid.)

## Phase 8: Dream
Big ideas with no date. Revisit when Phases 1–7 are done.
- [ ] Clickable, explorable 3D model of each printer; mark where a problem is. *(app feedback, 2026-12-09)*
- [ ] Map of the lab with each printer marked on it. *(owner in chat, 2026-12-09)*

## Open questions for the owner
- Printer models in the lab (decides the assistant's trusted help sites)?
- How many managers besides the owner? (They can be promoted in the app.)
