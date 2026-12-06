# Navigation

## Layout
- **Phones (< 48em / 768 px):** header with logo and name; bottom tab bar: Home · Printers · Book · Learn · More.
- **Laptops:** same header; left sidebar with the primary items, a divider, then the secondary items. No tab bar.
- **Search** (Phase 1): search icon in the header, left of the account button, on every page.
- **Feedback button** (Phase 1): floating, bottom right, on every page; sits above the tab bar on phones.

Items are defined once in `app/src/nav.ts`.

## Routes
| Path | Page | Phase |
|---|---|---|
| `/` | Home: announcements, printer status grid, my bookings | 0 (shell) |
| `/printers` | Printer list with status | 1 |
| `/printers/:id` | Printer: "Report a problem", open issues, unsorted reports, notes, history, Diagnose | 1–2 |
| `/search` | Search the log (search icon in the header on every page) | 1 |
| `/issues/:id` | Issue timeline; managers add entries and resolve; lab users "Add what you saw" (a report on the issue, which a manager adds to the log in one tap) | 1 |
| `/book` | Booking calendar | 3 |
| `/learn` | Tutorials by section | 5 |
| `/more` | List of secondary pages (phones) | 0 |
| `/inbox` | Managers: new problem reports (accept into an issue / dismiss) and feedback (account menu → Inbox, count on the avatar and on Home) | 1 |
| `/users` | Managers: everyone who signed in, promote / demote (account menu → Users) | 1 |
| `/announcements` | Announcements | 4 |
| `/faq` | FAQ and lab rules | 4 |
| `/wishlist` | Order wishlist | 6 |
| `/inventory` | Inventory | 6 |

## Key flows
- **Quick log (manager, phone):** Printers → printer → open issue → add entry (type, text, photo) → save. Target: under 15 seconds.
- **Report (lab user):** scan the QR sticker on a printer → printer page → "Report a problem" → short form.
- **Diagnose (manager):** issue page → Diagnose → read the suggestions → "Save to log".
- **Book (lab user):** Book → pick printer and time → warning if the printer has open issues → confirm.
