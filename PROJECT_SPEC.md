# TripWeave: Collaborative Trip Planner (Capstone) — Specification

Part A is the owner's original brief, word for word. Part B lists the changes and details proposed in planning (2026-12-20). **Where A and B differ, B wins.** The planning questions in Part B §1 were all answered on 2026-12-20.

---

## Part A: Original brief (owner)

# Project 6 — TripWeave: Collaborative Trip Planner (Capstone)

**Complexity:** ★★★★★ Advanced (every layer of the course, real algorithms, transactions, production deployment)
**Goal:** The lead resume project — proves I can design, build, test and deploy a production-style full-stack system.
**Estimated time:** 6 weeks
**Resume:** ✅ Yes — first project listed

## Tech stack (everything from the course)
- **Frontend:** React 19, Vite, React Router, Redux Toolkit (createAsyncThunk), react-redux, Redux middleware, Context API, styled-components, hooks + React 19 features (useOptimistic, useActionState), Axios
- **Backend:** Node, Express in **MVC** structure exposing a **REST API**, Mongoose, jsonwebtoken, bcrypt, express-validator, Multer, Nodemailer, Winston, Swagger, cors, dotenv
- **Database:** MongoDB Atlas **replica set** (needed for multi-document transactions)
- **Real-time:** Socket.io
- **Testing:** node:test + node:assert, Postman collection
- **Tooling:** Git/GitHub, Gulp (image optimisation for static assets)
- **Deployment:** backend on **AWS EC2 (Ubuntu) behind Nginx, kept alive with PM2**; frontend on Render

**Not used (and why):** no maps library (not in course — routes shown as an ordered itinerary with distances); no separate Python service (no Python web framework in course — algorithms implemented in JavaScript); no Redis/Docker/microservices (single well-structured service is right at this scale; explained as the scaling path).

## Features
1. **Auth & profiles** — JWT + bcrypt, avatar upload (Multer)
2. **Trips** — create a trip (destination, dates, budget); trip → days → places
3. **Places** — add places with category, estimated time, cost, opening hours, coordinates (entered manually or from a seeded dataset)
4. **Collaboration** — invite friends by email; roles owner / editor / viewer; **live co-editing** of the itinerary with Socket.io and presence indicators
5. **Route optimiser** — orders a day's places by shortest total travel distance
6. **Smart day scheduler** — fits activities into the day by priority and opening hours
7. **Place search** — fast search across the seeded places dataset
8. **Budget tracker** — expenses per trip, split between members, per-person balances
9. **Reminders** — emails before the trip starts and for unsettled balances (Nodemailer background job)
10. **Trip sharing** — read-only public link

## Data models
User · Trip (members with roles, budget) · Day (trip ref, date, ordered place refs) · Place · Expense (paidBy, splitBetween) · Invite · Activity log

**Transactions:** accepting an invite (create membership + mark invite used + log activity) and recording an expense with splits run inside a MongoDB **transaction** on the replica set — explain why in the guide.

## DSA used (implemented in JavaScript, with complexity in the guide)
| Feature | Algorithm / structure | File |
|---|---|---|
| Route optimiser | Graph of places (edge weight = distance); **Dijkstra** for shortest paths + greedy ordering | `services/routeOptimizer.js` |
| Day scheduler | **Min-heap priority queue** by priority + opening time | `services/scheduler.js` |
| Place search | **Hashing** (index by normalised name/category) + **binary search** on sorted names for prefix lookup | `services/placeSearch.js` |
| Expense settlement | **Heaps** (max creditor / max debtor) to minimise number of payments | `services/settleUp.js` |

## Architecture
- Backend MVC: `models/ controllers/ routes/ middleware/ services/ sockets/ jobs/ tests/`
- REST for commands, Socket.io for broadcasting changes to everyone in a trip room
- Frontend: feature slices (auth, trips, itinerary, expenses), socket middleware, lazy routes

## Security & quality
- Validation on every route; role-based permission middleware; central error handler; Winston logs
- Swagger at `/api-docs`; node:test unit tests for every algorithm + integration tests for main routes
- Secrets via `.env`; CORS limited to the frontend origin

## Deployment
- EC2 (Ubuntu): Node + PM2 (auto-restart, startup on reboot), Nginx reverse proxy (incl. WebSocket upgrade for Socket.io)
- MongoDB Atlas replica set
- Frontend built with Vite, deployed on Render, pointing at the EC2 API

## Build phases
1. Backend foundation: auth, trips, days, places, roles, Swagger
2. Frontend foundation: routing, Redux slices, trip and itinerary UI
3. Algorithms: route optimiser, scheduler, search, settle-up — each with tests first
4. Collaboration: invites with transactions, Socket.io live editing, presence
5. Expenses + budget + reminders job
6. Polish: optimistic UI, performance, accessibility
7. Deploy to EC2 + Nginx + PM2 and Render; README; full Interview Guide

## Done when
- Two users co-edit a trip live on the deployed site
- Route optimiser and settle-up have passing tests with documented complexity
- Invite acceptance is atomic (transaction) — demonstrated in the guide
- README and INTERVIEW_GUIDE.md complete

---

## Part B: Changes and details (planning, 2026-12-20)

### 1. Planning questions for the owner (answered 2026-12-20)
| # | Question | Claude's recommendation | Answer |
|---|---|---|---|
| B-Q1 | Phases: 8 build phases (§4), or the brief's 7? | **8** (+ Phase 0 planning, done). The brief's Phase 1 (auth + trips + days + places + roles) and Phase 7 (EC2 + Nginx + PM2 + TLS + Render + docs) are each too big to test and commit as one step | ✅ 8 (owner: "go ahead with the best settings", 2026-12-20) |
| B-Q2 | AWS: account, and keeping it **free** | AWS **Free plan** (accounts opened since July 2025): $100 sign-up credits + up to $100 more for activities such as launching an EC2 instance or setting a budget alert. It never bills the card, but the account **closes after 6 months** or when the credits run out, unless upgraded to paid (~$10–12/month in Mumbai: t3.micro + public IPv4 ~$3.65/month + disk). Recommended **$0 plan:** deploy on EC2 (Free plan) for Phase 8 and the first months of the job search; keep the API able to run on a **Render free web service** too, so when the Free plan ends the site's `/api` rewrite and socket URL switch to Render (a one-line change plus a redeploy) and the EC2 setup stays documented in `deploy/` and the guide with screenshots. Verify AWS's current terms at sign-up (blog sources disagree on details); set a budget alert on day one | ✅ Free plan + Render fallback, $0 (owner, 2026-12-20) |
| B-Q3 | HTTPS on EC2 | The site on Render is HTTPS, so the browser refuses an `http://` API and `ws://` socket (mixed content). Recommended: a free hostname from **sslip.io** (e.g. `13-233-10-20.sslip.io`, which points at the instance's IP) + a free **Let's Encrypt** certificate via **certbot** with its Nginx plugin (auto-renewing). certbot is **outside the course** (small flexibility, Rule 1), so it needs the owner's OK. Alternative: buy a domain (~₹100–900/year) and use certbot the same way | ✅ sslip.io + certbot (owner: "best settings", 2026-12-20) |
| B-Q4 | Reuse Project 5's proven parts? | **Yes, adapted, credited in the guide:** config validation, error classes, logger, auth with rotating refresh cookie + CSRF header, roles Map + permission middleware, invite tokens, Socket.io auth/rooms/presence, Redux socket middleware, the session-hint flag, CSP-consistency test, seed confirmation. Rewriting them adds weeks without new learning; the new work is the algorithms, transactions, money and EC2 | ✅ Yes (owner, 2026-12-20) |
| B-Q5 | Add the course skills the brief leaves out (§3)? | **Yes**, per the owner's "apply the course fully" rule (same answer as P5) | ✅ Yes (owner confirmed after the list was explained, 2026-12-20) |

### 2. Proposed details (Claude, delegated as in Projects 1–5)
| # | Topic | Proposal |
|---|---|---|
| B1 | Repo | One public repo `Portfolio-Project-6`: `server/` (Express API + Socket.io) and `client/` (React + Vite), each with its own `package.json`; root README, INTERVIEW_GUIDE, PROGRESS, TESTING; `deploy/` holds the Nginx site file, PM2 `ecosystem.config.cjs` and a step-by-step `EC2_SETUP.md`; `render.yaml` for the static site only |
| B2 | Local replica set | Transactions don't run on a standalone MongoDB (the local one is standalone today: `NoReplicationEnabled`). One-time setup: Homebrew `mongod.conf` gets `replication.replSetName: rs0`, then `rs.initiate()` once. Dev and test URIs add `?replicaSet=rs0`. The config module checks at start-up that the server is a replica set and says how to fix it if not. Atlas (even the free M0) is already a replica set |
| B3 | Transactions | `session.withTransaction()` (retries transient errors) for: **accept invite** (add member + mark invite used + activity), **record/edit/delete expense** (expense + per-member balance documents + activity), **settle a payment**, **delete a trip** (trip + days + expenses + invites + activity). Integration tests prove atomicity by forcing a failure mid-transaction and checking nothing was written. Socket broadcasts happen only **after** commit |
| B4 | Money | Amounts stored as **integer minor units** (paise/cents), never floats; one currency per trip (ISO code, `Intl.NumberFormat` for display). Splits: equal, exact amounts or shares; the remainder of an uneven division goes deterministically to the first members (sum always equals the total, unit-tested) |
| B5 | Route optimiser (honest version) | With straight-line distances every pair is connected, and Dijkstra would just return the direct edge. So: build a **sparse graph** (each place linked to its k nearest neighbours by haversine distance, k≈4, made connected), run **Dijkstra** from each place for all-pairs shortest travel distances, then order the day with **nearest-neighbour greedy** and improve with **2-opt**. Start fixed (hotel/first place); optional fixed end. Complexity in the guide: O(n · (E log V)) + O(n²) greedy + O(n²) per 2-opt pass; n ≤ 25 places/day. Exact optimum is the travelling-salesman problem (NP-hard): the guide says so and shows the brute-force check used in tests for n ≤ 8 |
| B6 | Day scheduler | Each activity: duration, priority (1–3), opening/closing time, optional fixed time. Day window e.g. 09:00–21:00. **Min-heap** keyed by (earliest feasible start, priority, closing time); greedy placement with travel time from the route optimiser between activities; anything that can't fit is returned as "didn't fit" with the reason (closed, no time). Times are minutes since midnight in the destination's local time (no timezone library) |
| B7 | Place search | Seeded dataset of ~200 well-known places across 4–5 cities, written by us (names, categories, approximate coordinates, typical hours; facts, no copied text). In-memory index built at start-up: **Map** from normalised token → place ids (hashing) + a **sorted array of names** with **binary search** for prefix lookup; results ranked (prefix > token > category). Rebuilt when a place is added. Benchmark vs a linear scan in the guide |
| B8 | Settle-up (honest version) | Net balance per member → **max-heap of creditors and max-heap of debtors**; repeatedly match the largest of each. Gives **at most n−1 payments**; the true minimum is NP-hard (subset-sum), so the guide says "few", not "minimum", and tests check sums, n−1 bound and that every balance reaches zero |
| B9 | Roles | `owner` (everything incl. members, sharing, deleting), `editor` (itinerary, places, expenses), `viewer` (read + presence). Pure `can(role, action)` table + per-trip `Map(userId → role)`; 404 for non-members, 403 for members without the right; last owner can't leave (P5 pattern) |
| B10 | Real time | Room `trip:<id>`; events carry the full updated object + version; clients ignore stale versions; presence shows who is viewing which day. Reordering a day's places uses fractional positions (P5) so two editors rarely conflict; a conflicting edit gets the server's version back |
| B11 | Public share link | Owner creates/revokes a link with a random 32-byte token (stored hashed). `/share/:token` page shows the itinerary read-only, without expenses or member emails; `noindex`; regenerating invalidates the old link |
| B12 | Avatars | Multer memory storage, 1 MB limit, PNG/JPEG/WebP checked by magic bytes, stored in **GridFS** (P5 pattern; survives replacing the EC2 instance); served with caching headers. No resizing library (not in course): the client resizes before upload with a `<canvas>` |
| B13 | Reminders job | Node timers (no scheduler library). On EC2 the server **never sleeps**, so the job runs reliably (unlike Render). Two emails: "trip starts in 3 days" and a weekly "you have unsettled balances" digest. Idempotent (`reminderSentFor` keys); demo addresses never emailed |
| B14 | Deployment | EC2 Ubuntu 24.04: Node 24 LTS via NodeSource, PM2 (`pm2 startup` + `pm2 save`, cluster mode **1 instance**: Socket.io without Redis can't share rooms across processes, explained as the scaling path), Nginx reverse proxy with WebSocket upgrade headers, gzip, request size limit, HTTPS (B-Q3). Security group: 22 (SSH, your IP only), 80, 443. `trust proxy` = 1 (Nginx only; Render rewrite adds more: measured at deploy, P5 lesson). Log rotation (`pm2-logrotate`) and automatic security updates. Deploy = `deploy/deploy.sh` over SSH: `git pull`, `npm ci`, unit tests, `pm2 reload` |
| B15 | Frontend → API | As P5: the Render site calls `/api` on its own origin through a static-site **rewrite** to the EC2 HTTPS address (first-party refresh cookie); Socket.io connects straight to the EC2 address with the access token |
| B16 | Gulp | `client/gulpfile.js`: optimise the landing page and city images (`gulp-imagemin`) into `client/public/img` before the Vite build (as in Project 1) |
| B17 | Testing | Algorithms: tests first, including property checks (route visits every place once; schedule never overlaps or breaks opening hours; settle-up sums to zero). Integration tests against `tripweave-test` on the local replica set, incl. transaction rollback and two socket clients. Client: reducers, selectors, socket middleware with a fake socket. Postman collection generated from the routes |
| B18 | Demo data | `npm run seed`: 3 demo users (owner/editor/viewer @tripweave.demo), 2 trips with days, places, expenses and balances; the places dataset. Remote seed needs `--remote` + typing the database name (P4/P5) |

### 3. Course skills the brief leaves out (B-Q5)
1. `useFormStatus`, `useReducer` (split editor), `useRef` (focus), `React.memo`/`useMemo` (long itineraries), `lazy` routes, classnames
2. cookie-parser (refresh cookie), express-basic-auth `/ops` page (uptime, DB, sockets, last job run, PM2 restarts)
3. Node EventEmitter (one change → activity, sockets, email), readline (seed confirmation), fs/path
4. Prim's MST as a second route heuristic, compared with greedy + 2-opt in the guide (course: Prim, Kruskal)
5. Environments: development / test / production (+ the EC2 box treated as production)

### 4. Phases (recommended: 8)
1. **Server foundation:** config (replica-set check), errors, logging, auth (access + refresh), profiles + avatar (GridFS), Swagger skeleton
2. **Trips, days, places, roles:** CRUD, permissions, fractional ordering, places dataset + seed
3. **Algorithms, tests first:** route optimiser, scheduler, search index, settle-up + their endpoints
4. **Client foundation:** Vite, router, auth, Redux slices, trips list, trip page, itinerary UI, search
5. **Collaboration:** invites with transactions, Socket.io rooms, live editing, presence, activity log
6. **Expenses and reminders:** expenses with splits (transactions), balances, settle-up UI, reminders job, public share link
7. **Polish:** optimistic UI, performance, accessibility, Gulp images, CSP, Postman, `/ops`, README draft
8. **Deploy:** EC2 + Nginx + PM2 + HTTPS, Atlas, Render site, live checks (two users co-editing), Lighthouse, `v1-live`
