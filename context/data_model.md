# Data model

Planned tables. Built phase by phase as migrations; update this file when a migration lands. All ids are `uuid`, all times `timestamptz`. Every table has row-level security.

Roles: **public** (not signed in), **user** (lab user), **manager**.

## Phase 0 (exists)
- `ping()` function: returns `'ok'`; used by the keep-alive job and the home page.

## Phase 1
| Table | Columns | Access |
|---|---|---|
| `profiles` | id (= auth user), name, role `user`/`manager` | read: signed in; edit own name; managers set roles |
| `printers` | name, model, location, status `ok`/`degraded`/`down`/`maintenance`, notes, created_at | read: everyone; write: managers |
| `issues` | printer_id, title, description, status `open`/`resolved`, resolution, reported_by, created_at, resolved_at | read: everyone; create: users (reports); edit: managers |
| `entries` | issue_id, kind `note`/`tried`/`result`/`fix`/`ai`, text, attachments (jsonb: path, name, type, size), created_by, created_at | read: everyone; write: managers |
| `feedback` | message, page_url, user_agent, user_id (nullable), status `new`/`done`, created_at | create: everyone; read/edit: managers |

Storage bucket `media`: photos and videos, path `<issue_id>/<file>`, 50 MB per file.

The legacy `data/db.json` maps directly: printers → `printers`, issues → `issues`, entries → `entries` (same kinds).

## Later phases
- `help_links` (2): model, symptom tags, url, title, notes.
- `bookings` (3): printer_id, user_id, during `tstzrange`, purpose. Exclusion constraint stops overlaps on the same printer.
- `announcements` (4): title, body, pinned, expires_at.
- `pages` (4/5): slug, section `faq`/`rules`/`slicing`/`printing`/`troubleshooting`, title, body (markdown), sort, published.
- `wishlist_items` (6): name, link, est_cost, reason, status, votes.
- `inventory_items` (6): name, category `filament`/`tool`/`part`, material, colour, quantity, unit, min_quantity, location.
