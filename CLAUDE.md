# ITECH 3D Printing Lab

Web app for a university 3D printing lab. Main job: a troubleshooting log of printer issues, observations and fixes, plus a diagnosis assistant. Everything else (bookings, tutorials, FAQ, wishlist, announcements, inventory) is secondary.

- Stack: React + Vite + TypeScript + Mantine in `app/`, Supabase (Postgres, Auth, Storage, Realtime) in `supabase/`, hosted on Vercel. Free plans only.
- Users reach it on phones over eduroam: mobile-first, simple, large touch targets.
- The lab is run by one student (the owner) with about 4 hours a week for it. Little hierarchy between managers and lab users: make it as easy as possible for anyone to contribute to troubleshooting, and keep managers' upkeep small.
- `legacy/` is the old local prototype; `data/` holds its real lab data. Never delete or commit `data/`.

Read before working:
- `context/log.md`: where we left off; read the newest section first. Add a dated section at the end of each session.
- `context/todo.md`: what to do next. Move finished items to `context/done.md`.
- `context/workflow.md`: commands and how to work.
- `context/architecture.md`, `context/data_model.md`, `context/navigation.md`, `context/graphic_design.md`: read when touching those areas.
- `context/troubleshooter.md`: the troubleshooter's theory, design, and what we learned; read before touching it.
- `context/decisions.md`: why things are the way they are. Add a line when you make a decision.
