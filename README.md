# The Concat Coders — FaithTech 2026 Metro Manila Hackathon

> [https://faith-tech-2026-the-concat-coders.vercel.app/](https://faith-tech-2026-the-concat-coders.vercel.app/)

<p align="center">
  <img src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=https%3A%2F%2Ffaith-tech-2026-the-concat-coders.vercel.app%2F" alt="FaithTech QR Code" width="200">
</p>

## Context

This repository is the team workspace for **The Concat Coders** at the **2026 FaithTech Metro Manila Hackathon**.

FaithTech is a global community that brings together technologists and people of faith to build solutions that serve the Church and the wider community. The Metro Manila edition is a local hackathon where teams prototype, design and ship a working solution over the course of the event.

| | |
|---|---|
| **Event** | FaithTech Metro Manila Hackathon 2026 |
| **Team** | The Concat Coders |
| **Event details** | 11/30/2026,  BlankSpace CoWorking & Events, 2F LPAN Building, Block 1, Lot 16, Gil Fernando Ave., Cor. Lark St., New Marikina Subd., Brgy. Sta. Elena, 1800 Marikina City, Philippines|
| **Team members** | Aguilar, Cayril C., Baluyot, Jhaynie A., Bulaon, Ruzniel M., Lorilla, Lorencs James G., Pacho, Girom Kenji R.|
| **Challenge / problem statement** | Small church teams run on spreadsheets, group chats and memory: member records, service schedules, announcements and follow-ups live in different places. Build one calm, accessible workspace that fits the weekly rhythm of church ministry. |

## Project

**Bayanihan Church Admin** is a working church administration dashboard built for church staff and volunteers: one calm workspace for members, services, announcements, tasks and personal notes.

The demo follows a fictional Metro Manila church, **Bayanihan Bible Church**, and its admin Sarah Cruz. The problem it addresses is the everyday admin load carried by small church teams: member records in spreadsheets, service schedules in group chats, announcements scattered across threads, and follow-ups remembered in someone's head. The app brings those into one place with a fast, readable interface that works on a laptop in the church office.

**Stack:** Node.js (built-in `node:sqlite`), Express, EJS, plain CSS and JavaScript. No build step. SQLite stores the data locally in `church-admin/data/church.db`.

**Highlights**

- Multi-page app with a local SQLite database and seeded demo content.
- Mock authentication with real cookie sessions and scrypt-hashed passwords: landing, sign up, log in, demo login.
- Dashboard, calendar with a selected-day agenda, events and volunteer rosters, member directory, announcements, tasks and private notes.
- Dark mode first, full light mode, both driven by design tokens ported from the Penpot mockup.
- Event times stored in UTC, shown in PHT and converted to the viewer's local timezone in the browser.
- One command to reseed the demo, and a route smoke test (`npm run smoke`).
- Vercel-ready: root `vercel.json` + `api/index.js` serverless entry (or set the project Root Directory to `church-admin/`); SQLite falls back to `/tmp` with automatic reseed on cold start — see the deploy section in [`church-admin/README.md`](church-admin/README.md).

## Design

Early wireframes are built in **Penpot**, using a reusable component kit rather than one-off screens.

- **`Design System` page**: the FaithTech UI tokens in dark and light, type scale, spacing and component states.
- **`UI Mockups` page**: five 1440x900 screens (dashboard with the sidebar open and collapsed, full calendar, event detail, light mode).
- **`Wireframe Template` page**: ready-made pages to duplicate and fill in (`Template / Landing Page`, `Template / Blank Page`).
- **`Wireframe Kit` page**: master components (Nav Bar, Hero, Features Section, Content Split, CTA Banner, Contact Form, Footer, Feature Card, Section Header, Button, Input Field, Image and Icon placeholders).

All screens use auto-layout at a 1440px desktop width. Edit copy on the template pages; edit structure on the Kit page. Changes to a master component propagate to every instance.

## Getting Started

Requirements: **Node 22.5+** (the app uses the built-in `node:sqlite` module; tested on Node 26).

```bash
git clone https://github.com/Bulaong-RuznielM/FaithTech_2026_The_Concat_Coders.git
cd FaithTech_2026_The_Concat_Coders/church-admin
npm install
npm run seed
npm start
```

Open <http://localhost:3000> and choose **Use the demo workspace**, or log in with `sarah@bayanihan.church` / `demo1234`.

| Command | What it does |
|---|---|
| `npm start` | Run the app on port 3000 |
| `npm run host` | Start on the local network and print the URL to share |
| `npm run dev` | Run with `node --watch` |
| `npm run seed` | Seed only if the demo workspace is missing |
| `npm run reset` | Rebuild the demo workspace with fresh dates (other workspaces are kept) |
| `npm run smoke` | Route smoke test against a running server |

See [`church-admin/README.md`](church-admin/README.md) for the architecture, editing guide, demo script, **venue WiFi hosting instructions** and limitations.

## Documentation

Full codebase documentation lives in [`docs/`](docs/README.md):

- [`docs/architecture.md`](docs/architecture.md) — layers, request lifecycle, auth, time model, series/conflicts engines, Vercel topology
- [`docs/routes-and-api.md`](docs/routes-and-api.md) — every route and JSON endpoint
- [`docs/database.md`](docs/database.md) — schema, migrations, workspace isolation, seeding
- [`docs/configuration.md`](docs/configuration.md) — all env vars and resolution order
- [`docs/file-index.md`](docs/file-index.md) — purpose of every source file
- [`docs/operations.md`](docs/operations.md) — run/test/deploy commands, troubleshooting, limitations
- [`docs/production.md`](docs/production.md) — production mode (Docker, persistent DB, backups, go-live checklist) vs the demo mode above

## Repository Structure

```
.
├── README.md
├── AGENTS.md
├── SIM.md                  # Shared failure log
├── docs/                   # Codebase documentation (see above)
├── api/index.js            # Vercel serverless entry (repo-root project)
├── vercel.json             # Vercel rewrites + function file inclusion
├── church-admin/           # The demo application
│   ├── server/             # Express app, auth, SQLite, services, routes
│   ├── views/              # EJS layouts and pages
│   ├── public/             # CSS design system and browser scripts
│   ├── scripts/smoke.js    # Route smoke test
│   └── README.md           # App documentation
└── ...
```

## Contributing

- Create a branch per feature: `git checkout -b feat/<short-name>`
- Keep commits small and descriptive.
- Open a pull request for review before merging to `main`.

## License

This project is licensed under the MIT License.
Copyright (c) 2026 The Concat Coders.

See the LICENSE file for the full [LICENSE](LICENSE) text.
