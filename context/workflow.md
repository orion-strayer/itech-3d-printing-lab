# Workflow

## Commands
Run from `app/` unless noted.

| Task | Command |
|---|---|
| Install | `npm install` |
| Dev server (http://localhost:5173) | `npm run dev` |
| Lint | `npm run lint` |
| Typecheck + build | `npm run build` |
| Test migrations and access rules in an in-memory Postgres (run before every `db push`) | `npm run test:db` |
| Remake the PNG app icons after changing `assets/icons/icon.svg` | `npm run icons` |
| Try the installable app (service worker runs only in a production build) | `npm run build`, then `npm run preview` (launch config `app-built`, port 4173) |
| New migration (repo root) | `npx supabase migration new <name>` |
| Point the CLI at a project (repo root) | `npx supabase link --project-ref <ref>` |
| Apply migrations to the linked project (repo root; without `--remote` the CLI targets a local Docker database we don't use) | `npx supabase db push --remote` |
| Legacy app (repo root) | `node legacy/server.js` |

There is **one** Supabase project, shared by local development, Vercel previews and the live site, and it holds the real lab data. Local development connects to it through `app/.env.local` (copy `app/.env.example`). No Docker or local database needed.

### Working safely with one database
- Test with a clearly named test printer (e.g. "TEST printer") and delete test data when done. Never edit or delete real printers, issues or entries to test something.
- Show the owner each new migration before running `db push --remote`; prefer additive changes (new tables/columns) over renames and drops.
- Add checks for new tables and policies to `app/scripts/test-db.mjs`, and make `npm run test:db` pass before pushing.
- Make sure the weekly backup has run recently before any migration that changes or removes existing data.
- Anything done on a Vercel preview link writes to the real database.

## How an agent works on this repo
1. Read `CLAUDE.md` and the newest section of `context/log.md`, then take the first unticked item in `context/todo.md`.
2. Work on a branch named after the item, e.g. `phase1-printers`.
3. Database changes go in a new migration file. Never edit a migration that has already been pushed.
4. Run lint and build before finishing. Check the change in the browser at phone width (375 px) and laptop width.
5. Update `todo.md` and `done.md`; add to `decisions.md` if you chose between options; note the state for the next session in `log.md`.
6. Commit; push and open a pull request only when the owner asks. Vercel posts a preview link on each PR to test on a phone.
7. Feedback from the in-app button: read the `feedback` table and turn useful items into `todo.md` entries.

## Account setup (one time, done by the owner)
1. **GitHub:** create a private repo and push.
2. **Supabase:** create one project, `itech-3d-printing-lab` (free plan, region close to the lab, e.g. Frankfurt). From the repo root: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push --remote`.
3. **Vercel:** New Project → import the GitHub repo → Root Directory `app` (framework Vite is detected). Environment variables (Production and Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `CRON_SECRET` (any long random string).
4. Open the deployed site: Home should show "Database: connected".

## Backup and restore
`.github/workflows/backup.yml` runs every Monday (and by hand: Actions → Weekly backup → Run workflow). It dumps roles, schema and data (including sign-ins and Storage metadata), downloads every Storage file through its public URL, encrypts the lot and attaches it to a GitHub release named `lab-backup-<date>`. It keeps the newest 12. GitHub emails the owner if a run fails.

Secrets (GitHub → Settings → Secrets and variables → Actions):
- `SUPABASE_DB_PASSWORD`: the database password (Supabase → Project Settings → Database; reset it there if lost: nothing else in the app uses it).
- `BACKUP_PASSPHRASE`: a long passphrase. Keep a copy outside GitHub (e.g. a password manager): without it the backups can't be opened.

Restore (into an empty project, or after checking with the owner):
1. Download the release file, then `gpg -d lab-backup-<date>.tar.gz.gpg | tar xz` (asks for the passphrase).
2. `psql "<connection string>" -f backup/db/roles.sql`, then `schema.sql`, then `data.sql`, as in Supabase's guide "Backup and restore using the CLI".
3. Upload `backup/storage/<bucket>/` back to each bucket with the same paths (entries store bucket + path).

## Secrets
Never commit keys. Local values live in `app/.env.local`; hosted values in Vercel and Supabase settings. The assistant's API keys (Phase 2) go in Supabase Edge Function secrets, never in `VITE_` variables (those are visible in the browser).
