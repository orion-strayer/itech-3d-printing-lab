# ITECH 3D Printing Lab

Web app for a university 3D printing lab. Main job: a troubleshooting log of printer issues, observations and fixes, plus a diagnosis assistant. Everything else (bookings, tutorials, FAQ, wishlist, announcements, inventory) is secondary.

- Stack: React + Vite + TypeScript + Mantine in `app/`, Supabase (Postgres, Auth, Storage, Realtime) in `supabase/`, hosted on Vercel. Free plans only.
- Users reach it on phones over eduroam: mobile-first, simple, large touch targets.
- `legacy/` is the old local prototype; `data/` holds its real lab data. Never delete or commit `data/`.

Read before working:
- `context/todo.md`: what to do next. Move finished items to `context/done.md`.
- `context/workflow.md`: commands and how to work.
- `context/architecture.md`, `context/data_model.md`, `context/navigation.md`, `context/graphic_design.md`: read when touching those areas.
- `context/decisions.md`: why things are the way they are. Add a line when you make a decision.
