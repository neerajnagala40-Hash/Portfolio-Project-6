# TripWeave

**A collaborative trip planner.** Plan a trip with friends in real time, let the app order each day's places by travel distance and fit them into opening hours, and split the costs fairly.

> **Live demo:** https://tripweave-txel.onrender.com · **API:** https://13-205-85-228.sslip.io ([API docs](https://13-205-85-228.sslip.io/api-docs), [health](https://13-205-85-228.sslip.io/healthz))
>
> Site on Render (static), API on AWS EC2 (Nginx → PM2 → Node), database on MongoDB Atlas. Lighthouse (PageSpeed Insights, live site): **100 / 100 / 100 / 100** on mobile and desktop.
>
> **Demo logins** (after `npm run seed`, and on the live demo):
>
> | Role | Email | Password |
> |---|---|---|
> | Owner | `owner@tripweave.demo` | `Owner#Demo2026` |
> | Editor | `editor@tripweave.demo` | `Editor#Demo2026` |
> | Viewer | `viewer@tripweave.demo` | `Viewer#Demo2026` |
>
> Open the Paris trip as the owner in one browser and as the editor in another to see live editing and presence.

## Screenshots

| | |
|---|---|
| ![Landing page](docs/screenshots/01-landing.png) | ![My trips](docs/screenshots/02-trips.png) |
| **Landing page** | **My trips** |
| ![Trip board: days, places, find places, people and the public link](docs/screenshots/03-trip-board.png) | ![Shortest route dialog: 3.3 km instead of 4.5 km](docs/screenshots/04-route.png) |
| **Trip board**: days and places, search, members and roles | **Shortest route**: graph + Dijkstra, nearest neighbour, then 2-opt/Or-opt |
| ![Money tab: expenses, budget by category, balances and settle-up](docs/screenshots/05-money.png) | ![Public read-only share view](docs/screenshots/06-share-view.png) |
| **Money**: split expenses, budget, balances, fewest payments to settle up | **Public link**: read-only itinerary, no names or money |

## What it does
- **Plan together, live.** Invite people by email (or a link) as editors or viewers. Every change appears for everyone at once over Socket.io, with who is looking at which day.
- **The shortest route through a day.** A graph of nearby places, Prim's minimum spanning tree to keep it connected, Dijkstra for travel times, then nearest-neighbour and 2-opt / Or-opt improvements. Preview the saving, then apply it.
- **A day that fits.** A min-heap scheduler fits places into opening hours by priority, keeps booked times, and explains what didn't fit.
- **Fast search** over a 200-place catalogue (hash maps + binary search, accents ignored).
- **Costs split fairly.** Expenses split equally, by shares or by exact amounts, in integer cents (no floats). Balances, a budget bar, and a settle-up plan with at most n − 1 payments (two max-heaps).
- **Reminders** by email 1–3 days before a trip and a weekly digest of unsettled balances, sent at most once each.
- **A public read-only link** for family at home: the plan without names, emails or money.
- **Accessible:** keyboard alternatives to drag-and-drop, live-region announcements, WCAG AA colours (tested), native `<dialog>`s, tabs with arrow keys.

## Tech stack
| Layer | Tools |
|---|---|
| Front end | React 19 (useActionState, useOptimistic, useFormStatus, useTransition, lazy routes), Redux Toolkit + a Socket.io middleware, react-router, styled-components, Axios, Vite, Gulp (gulp-imagemin) |
| Back end | Node.js, Express 5 (MVC REST), Socket.io, Mongoose 9, MongoDB **transactions** on a replica set, JWT access + rotating refresh cookie, bcrypt, express-validator, Multer + GridFS, Nodemailer, Winston, Swagger UI, express-basic-auth (`/ops`) |
| Algorithms | Graphs, Prim's MST, Dijkstra, greedy + 2-opt/Or-opt, heaps/priority queues, hashing, binary search (all in plain JavaScript, with complexity notes in `INTERVIEW_GUIDE.md` §7) |
| Testing | Node's test runner (`node:test`): unit, property-based and real-HTTP integration tests, two live Socket.io clients, forced transaction rollbacks; Postman collection |
| Hosting | API on AWS EC2 (Ubuntu, Nginx → PM2 → Node, HTTPS via Let's Encrypt), MongoDB Atlas, site on Render (static) |

## Architecture
```
Browser (React + Redux)
  │  HTTPS: static site (Render)         ── /api/* rewritten to the API (same-origin cookies)
  │  WebSocket: Socket.io ───────────────┐
  ▼                                      ▼
Nginx (TLS, proxy, WebSocket upgrade)  on AWS EC2
  ▼
PM2 → Node.js (one process)
  ├─ Express REST: routes → validators → access(role Map) → controllers → services
  │     writes commit in MongoDB transactions, then announce() on the event bus
  ├─ Event bus (EventEmitter) ─→ activity log · Socket.io rooms (trip:<id>, user:<id>) · emails
  ├─ Reminder job (Node timers, atomic claims)
  └─ Pure logic (no I/O, unit-tested): route optimiser, scheduler, search index,
     settle-up, splits, permissions, positions, reminders
  ▼
MongoDB Atlas (replica set): users, trips (members embedded), days, places,
  expenses, settlements, balances, invites, activities, GridFS avatars
```
The server is the source of truth: REST commands are validated, permission-checked and committed; Socket.io only broadcasts what was committed, with versions so out-of-order events can't undo newer ones.

## Run it locally
Requirements: Node 22+ and MongoDB 7 running as a **replica set** (transactions need one; a one-member set is enough: add `replication.replSetName: rs0` to `mongod.conf`, restart, run `rs.initiate()` once).

```bash
# API
cd server
cp .env.example .env        # fill in the secrets (see comments in the file)
npm install
npm run seed -- --yes       # demo users, trips, expenses (local database only)
npm run dev                 # http://localhost:4000, docs at /api-docs

# Site (second terminal)
cd client
npm install
npm run dev                 # http://localhost:5173 (proxies /api and /socket.io)
```

| Command | Where | What |
|---|---|---|
| `npm test` | server | all tests (needs the local replica set; uses `tripweave-test`, never production) |
| `npm run test:unit` | server | pure logic only, no database |
| `npm test` | client | reducers, selectors, form logic, socket middleware (fake socket), contrast, images |
| `npm run postman` | server | regenerate `docs/postman/TripWeave.postman_collection.json` |
| `npm run images` | client | optimise `assets/img` into `public/img` (Gulp) |
| `npm run build` / `npm run preview` | client | production build / serve it locally under the production CSP |

More: [`TESTING.md`](TESTING.md) (how each part is tested), [`INTERVIEW_GUIDE.md`](INTERVIEW_GUIDE.md) (design decisions, algorithms, challenges, 80+ interview questions).
