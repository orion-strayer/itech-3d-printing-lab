# Log

State of the project and hand-off notes between sessions, newest first. Each session adds a dated section (or updates today's): what's live, what's half done, what to watch out for. Tasks themselves go in `todo.md`.

## 2026-12-09
- **Live:** Phase 1 (blocks 1–7) deployed to https://itech-3d-printing-lab.vercel.app on 2026-12-06 by merging PR https://github.com/orion-strayer/itech-3d-printing-lab/pull/1 into `main`. Start new work on a new branch from `main`.
- **Branches:** the backup workflow is on `main` (owner pushed it). Local branch `phase1-printer-details` (not pushed) = that + the on-hold printer changes + doc commits (feedback copied into `todo.md`, this log). The docs must reach `main` even if the printer changes wait: cherry-pick the doc commits onto a branch from `main`.
- **Database:** all three migrations are applied to the live database. Test data was deleted 2026-12-07; the live database held only the owner's profile.
- **Real data starts now (2026-12-09):** the owner is in the lab adding the printers (6 in use, 4 of them with problems; a 7th, mostly disassembled, may be skipped or added as Maintenance/archived) and logging a real troubleshooting session on one printer from their phone. **This data must be kept for the foreseeable future.** From here on, never delete or edit real printers, issues, entries or reports to test something; use a "TEST printer" and delete only that.
- **Backup:** weekly encrypted backup to GitHub releases is live (`.github/workflows/backup.yml`); first manual run 2026-12-09 succeeded while the database was still empty. Re-run it by hand after real data is in, and have the owner test-decrypt one release.
- **Storage budget:** free plan = 1 GB storage, 500 MB database. Videos up to 50 MB each fill 1 GB fast; if real use shows lots of video, consider a lower cap or a warning.
- **Quick-log timing:** the owner's first phone test took 23 s (issues were at the bottom of the printer page; since fixed: open issues come first). Re-time it during real use; target under 15 s.
- **Diagnosis assistant (Phase 2) estimate, given to the owner 2026-12-09:** about 2–4 hours of Claude's work (Edge Function with the OpenAI-compatible client, web search step, prompt from the printer's log, result card with "Save to log", daily limit, `test:db` checks) plus about 20–30 min of the owner's time: check SAIA/Blablador terms, put the SAIA key (and Blablador as backup) into Supabase Edge Function secrets, sign up for a free search API key, approve one small migration (help links table, rate limit). No SAIA or search keys are in `app/.env.local` yet. Real log data makes the assistant more useful, so logging first is the right order.
- **Printer details, ready but on hold (owner: "save for later", 2026-12-09):** local branch `phase1-printer-details` (not pushed) adds nozzles (size + per-nozzle status, for the XL), one photo per printer, and hides location. Needs migration `20261209150000_printer_nozzles_and_photo.sql` applied **before** the app deploys, or the printer list breaks (it selects the new columns). The owner said no to applying it for now; ask again before pushing. Not yet checked in the browser. Afterwards the owner adds a nozzle size to each existing printer.
- **Next, in order:** help the owner with the real printers and log (answer questions, fix friction they report) → legacy import → Phase 2 (QR sheet moved to Phase 7 by the owner).
- **The browser pane is signed out** (Claude signed it out by mistake on 2026-12-05). Manager flows need the owner to sign in there again, or to test on the phone. Never enter passwords.
- **Notes for the next session:**
  - Agents running `npx supabase db push --remote` must add `--yes`, and only after the owner approves the migration; run `npm run test:db` first.
  - The report form must label the name field "Your name (optional, shown to everyone)": reports are public.
  - Embedding `profiles(name)` in entry queries works for visitors who aren't signed in (the name comes back null), so one query serves both.
  - The printer Delete button is still untested in the UI; don't test it on a real printer.
  - Self-demotion is blocked (`set_user_role`); the owner asked why. Relaxing it to "allowed if another manager exists" was offered, not requested.
