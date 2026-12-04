# ITECH 3D Printing Lab

A web app for the lab's 3D printers. Its main job is troubleshooting: a log of every printer's problems, observations and fixes, with an assistant that reads that history and suggests what to check next. It also covers printer bookings, tutorials, FAQ and lab rules, an order wishlist, announcements and inventory.

It runs in the cloud, so it works on phones and laptops, over eduroam, mobile data or at home, and changes show up live on every device. It uses only free plans (Vercel, Supabase, academic LLM APIs).

**Live site:** https://itech-3d-printing-lab.vercel.app

**Status:** Phase 0 (setup) is done: the app shell is live and connected to the database. The troubleshooting log is next. See [context/todo.md](context/todo.md) for the plan.

## Run it locally

Needs [Node.js](https://nodejs.org) 22 or newer.

```
cd app
npm install
npm run dev
```

Then open http://localhost:5173. To connect a database, copy `app/.env.example` to `app/.env.local` and fill in the values from the Supabase project. It holds the real lab data, so follow the safety rules in [context/workflow.md](context/workflow.md). Without them the app still runs and shows "Database: not configured".

## Folders

| Folder | What's in it |
|---|---|
| `app/` | The web app (React, Vite, TypeScript, Mantine) and its config files |
| `supabase/` | Database changes (migrations) and, later, server functions |
| `assets/` | Fonts, graphics and icons served by the app |
| `context/` | Plan, decisions, architecture, design and workflow docs, for people and AI agents |
| `legacy/` | The old local "Print Lab Log" app, kept until its data is moved over |
| `data/` | The old app's real lab data. Not in git: back it up separately |

## The old app

Until the move to the new app is done, the old one still works: double-click `legacy/start.bat` or run `node legacy/server.js` from this folder. It reads and writes `data/` as before.

## Working on it

Commands, account setup and the agent workflow are in [context/workflow.md](context/workflow.md).
