# Data model

Planned tables. Built phase by phase as migrations; update this file when a migration lands. All ids are `uuid`, all times `timestamptz`. Every table has row-level security.

Roles: **public** (not signed in), **user** (lab user), **manager**.

## Phase 0 (exists)
- `ping()` function: returns `'ok'`; used by the keep-alive job and the home page.

## Phase 1 (migration `20261205000000_troubleshooting_log.sql`)
| Table | Columns | Access |
|---|---|---|
| `profiles` | id (= auth user), name, email, role `user`/`manager`, created_at. Created by a trigger on first sign-in (name from Google). | signed in: read id/name/role of everyone; edit own name. Email: managers only, via `list_users()`. Role: managers only, via `set_user_role()`; a manager can't demote themself. |
| `printers` | name, model, location, status `ok`/`degraded`/`down`/`maintenance`, notes, archived, legacy_id, created_at, updated_at | read: everyone; write: managers. Can't be deleted while it has issues: archive instead. |
| `issues` | printer_id, title, description, status `open`/`resolved`, resolution, created_by, legacy_id, created_at, updated_at, resolved_at | read: everyone; write: managers |
| `entries` | issue_id, kind `note`/`tried`/`result`/`fix`/`ai`, body, attachments (jsonb array of `{bucket, path, name, type, size}`), created_by, legacy_id, created_at, updated_at. Inserting one bumps the issue's updated_at. | read: everyone; write: managers |
| `reports` | printer_id, description, reporter_name, attachments (max 3), status `new`/`accepted`/`dismissed`, issue_id, created_by, created_at | create and read: anyone (new reports are status `new` only, and may name an open issue of the same printer); handle (accept/dismiss/delete): managers |
| `feedback` | message, page_url, user_agent, status `new`/`done`, created_by, created_at | create: anyone; read/handle: managers |

- `reports.issue_id`: while `new`, the open issue the reporter added it to (or null for a new problem); once `accepted`, the issue it went into.
- Author names: anon can query profile columns but no rows match, so names show only when signed in.
- `search_issues(q)`: substring search over issue title, description, resolution and entry bodies; respects RLS.
- Realtime publication: printers, issues, entries, reports, feedback.
- Storage: `media` (public read, managers write, 50 MB, images and videos), path `<issue_id>/<file>`. `report-photos` (public read, anyone uploads, managers delete, 50 MB, images and videos; the name predates videos). Managers can also select both buckets' objects (Storage needs that to delete); files themselves are public by URL.
- `legacy_id` lets `scripts/import-legacy.ts` re-run safely: the legacy `data/db.json` maps printers → `printers`, issues → `issues`, entries → `entries` (same kinds; `text` → `body`).
- Tested by `app/scripts/test-db.mjs` (`npm run test:db`).

## Phase 2 (migration `20261209180000_assistant.sql`, not yet applied)
| Table | Columns | Access |
|---|---|---|
| `help_links` | model ('' = any printer), tags, url (http/https), title, notes, created_by, created_at | read: everyone; write: managers |
| `assistant_requests` | user_id, issue_id, created_at | no direct access; only through `assistant_take_quota` |

- `assistant_take_quota(issue)`: security definer. Managers only; SAIA's own limits for our key: 1 a second (a second call within the second waits), 400 per hour, 800 per rolling 24 hours (migration `20261210120000_assistant_saia_limits.sql`; was 40 a day); returns how many are left, or fails with code `P0429`.
- The assistant's answer is saved as an ordinary `ai` entry (Save to log), so `entries` is unchanged.

## Troubleshooter (migration `20261210090000_diagnoses.sql`, applied 2026-12-10)
| Table | Columns | Access |
|---|---|---|
| `diagnoses` | issue_id (primary key), graph (jsonb case graph, < 2 MB), answers (jsonb array, ≤ 200: `{ action, outcome, note?, entry_id?, at }`), built_at, updated_at, updated_by | read: everyone; write: managers |

- The graph is built by `prototypes/diagnosis-engine/build-graph.mjs` and loaded by a manager on the issue page; the engine runs in the browser.
- A real result answered in the troubleshooter is also saved as a log entry (`result` for tests, `fix`/`tried` for fixes); `entry_id` lets Undo remove it. Loading a new graph clears `answers` but not the log.
- Live updates: `RealtimeSync.tsx` refetches `['diagnoses']` on changes.

## Later phases
- `bookings` (3): printer_id, user_id, during `tstzrange`, purpose. Exclusion constraint stops overlaps on the same printer.
- `announcements` (4): title, body, pinned, expires_at.
- `pages` (4/5): slug, section `faq`/`rules`/`slicing`/`printing`/`troubleshooting`, title, body (markdown), sort, published.
- `wishlist_items` (6): name, link, est_cost, reason, status, votes.
- `inventory_items` (6): name, category `filament`/`tool`/`part`, material, colour, quantity, unit, min_quantity, location.
