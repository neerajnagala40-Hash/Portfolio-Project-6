# TripWeave: Progress

**Current status:** Phases 1–7 ✅ and Phase 8's preparation ✅ (2026-12-20). Owner tested locally and approved (2026-12-20); public repo created and pushed. **Next (owner):** Atlas user, EC2 (AWS account), Render, live checks, `v1-live` (deploy/EC2_SETUP.md) (owner: "complete all phases from start to end, go ahead with the best settings"). Stop only for the owner's review before pushing, and AWS/Atlas/Render accounts at Phase 8.

---

## Phase checklist

| Phase | What | Status | Date |
|---|---|---|---|
| 0 | Planning: course check, differences from P1–5, decisions, docs | ✅ Done | 2026-12-20 |
| 1 | Server foundation: config (replica-set check), errors, logging, auth (access + refresh), profiles + avatar (GridFS), Swagger skeleton | ✅ Done (43 tests) | 2026-12-20 |
| 2 | Trips, days, places, roles, fractional ordering, places dataset + seed | ✅ Done (83 tests) | 2026-12-20 |
| 3 | Algorithms, tests first: route optimiser, scheduler, search index, settle-up + endpoints | ✅ Done (122 tests; settle-up endpoint comes with expenses in Phase 6) | 2026-12-20 |
| 4 | Client foundation: Vite, router, auth, Redux, trips, itinerary UI, search | ✅ Done (67 client tests; checked in Chrome under the CSP) | 2026-12-20 |
| 5 | Collaboration: invites (transaction), Socket.io rooms, live editing, presence, activity | ✅ Done (145 server + 77 client tests; two users checked live in Chrome) | 2026-12-20 |
| 6 | Expenses with splits (transactions), balances, settle-up UI, reminders job, share link | ✅ Done (171 server + 94 client tests; money tab, payment, share page checked in Chrome) | 2026-12-20 |
| 7 | Polish: optimistic UI, performance, accessibility, Gulp, CSP, Postman, `/ops`, README draft | ✅ Done (178 server + 96 client tests; optimistic delete, keyboard tabs, 360 px checked) | 2026-12-20 |
| 8 | Deploy: EC2 + Nginx + PM2 + HTTPS, Atlas, Render site, live checks, Lighthouse, `v1-live` | 🟡 Prepared (deploy/ files, render.yaml + test, guide; fresh-clone rehearsal). Waiting for the owner's review, accounts and push | 2026-12-20 |

(The phase list is the recommendation in PROJECT_SPEC Part B §4; B-Q1 confirms it.)

---

## Open questions for the owner
None. All answered on 2026-12-20 (see the decisions table).

## Waiting for the owner
1. ~~Review and test locally~~ ✅ done; ~~public repo + push~~ ✅ https://github.com/neerajnagala40-Hash/Portfolio-Project-6
2. ✅ API live on EC2 (ap-south-1, t3.micro, Elastic IP 13.205.85.228): https://13-205-85-228.sslip.io (Nginx + Let's Encrypt, PM2 online, Atlas connected, SMTP verified, reminder job running). Next: Render Blueprint, CLIENT_URL, seed Atlas, live checks, `v1-live`. Earlier list: Atlas database user; AWS account + EC2 (follow `deploy/EC2_SETUP.md`; secrets typed on the server only); Render Blueprint; fill in the two addresses; live checks incl. counting proxies and Lighthouse; branch `v1-live`.

## Local setup done
- **Local MongoDB is a replica set** (2026-12-20, B2): `replication.replSetName: rs0` added to `/opt/homebrew/etc/mongod.conf` (backup: `mongod.conf.bak-before-rs0`), service restarted, `rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] })`. Node is PRIMARY. Projects 4–5 connect unchanged.

## Decisions made (and who decided)

| Topic | Decision | Who / when |
|---|---|---|
| Procedure | Same as Projects 1–5: planning docs first, then build phases autonomously, owner reviews before anything is pushed | Owner, 2026-12-20 |
| Where planning was done | In the Project 5 session; building starts once the owner opens this folder in a new session | Owner, 2026-12-20 |
| Push policy | Build and commit locally; owner reviews; then public repo `Portfolio-Project-6`, push, deploy, `v1-live` | Owner (carried from P4–5), 2026-12-20 |
| B-Q2 AWS cost | AWS Free plan for EC2 at Phase 8; the API also runs on a Render free web service, and the site switches to it when the Free plan ends (~6 months); EC2 setup documented in `deploy/` and the guide | Owner, 2026-12-20 |
| B-Q1 Phases | 8 build phases (PROJECT_SPEC Part B §4) | Owner ("best settings"), 2026-12-20 |
| B-Q3 HTTPS | Free sslip.io hostname + Let's Encrypt certificate via certbot (Nginx plugin, auto-renew): the one tool outside the course, approved | Owner ("best settings"), 2026-12-20 |
| B-Q4 Reuse | Reuse Project 5's proven parts, adapted and credited in the guide | Owner, 2026-12-20 |
| B-Q5 Course extras | Yes: all of PROJECT_SPEC Part B §3 | Owner (confirmed explicitly), 2026-12-20 |
| Autonomy | Build all 8 phases from start to end without stopping, choosing the best settings; owner reviews before any push | Owner, 2026-12-20 |
| Phase 1 details | `/auth/me` dropped in favour of `/api/me` (profile router owns it); avatar GET is public with a versioned URL (`?v=updatedAt`, 1-year immutable cache); changing the password revokes every session and signs this browser in again; production `trust proxy` defaults to 1 (Nginx), 3 on the Render fallback | Claude (delegated), 2026-12-20 |
| Phase 2 details | Members embedded in the trip; places are their own documents with fractional positions (not an array in Day); a trip's place copies the catalogue entry (link kept); dates as `YYYY-MM-DD` strings, times as minutes; trip length ≤ 30 days, ≤ 25 places/day; changing dates refuses (409) to drop days that still have places; catalogue synced from `server/data/places.json` at every start-up (upsert), so production needs no seed; dataset = 200 places in Paris, Rome, Tokyo, Delhi, London | Claude (delegated), 2026-12-20 |
| Phase 4 details | Client copied from P5's foundation (auth slice, http with refresh, session hint, Dialog, Field, Announcer) and re-themed teal; open trip kept **normalised** in Redux (days and places by id, memoised `createSelector` grouping) so socket events in Phase 5 use the same reducers; every update carries a version and older versions are ignored; moves are optimistic (positions computed with the same fractional rule) and reload the trip if the server refuses; drag-and-drop with the browser's native HTML5 API plus ↑/↓ buttons and "Move to…" for keyboard users; avatars cropped and shrunk to 256 px JPEG with `<canvas>`; search debounced 200 ms, stale answers dropped, list rendered in a transition | Claude (delegated), 2026-12-20 |
| Phase 5 details | P5's event bus, socket layer and invite flow adapted to trips; presence includes the day in view (IntersectionObserver); accepting an invite is a transaction with a test-only failure hook; member limit and last-owner guards live in the update filters (atomic); activity cursor-paged; invites can make co-owners; trip deletion also removes invites and activity; tests now add members through the real invite flow | Claude (delegated), 2026-12-20 |
| Phase 3 details | Route: k=4 nearest + Prim MST edges, Dijkstra all-pairs, best of nearest-neighbour / MST tour / user's order each improved by 2-opt + Or-opt (Or-opt added because 2-opt alone was 16.6 % off in the worst case); preview for anyone, apply for editors (recomputed on the server). Scheduler: bookings first, min-heap (earliest start, priority, close), rescue pass for must-sees; computed on request, not stored. Travel model: faster of walking 4.5 km/h and transit 10 min + 20 km/h; 15 min when coordinates are missing. Search: hash maps + sorted tokens/names with binary search, bulk build. Settle-up endpoint in Phase 6 | Claude (delegated), 2026-12-20 |
| Phase 6 details | Splits: equal / shares / exact in integer minor units, leftover units to the first members in member order (property-tested: always sums to the total); computed shares stored on the expense so edits undo exactly; a **Balance** document per person per trip kept in step with `$inc` upserts inside the same transaction as the expense/settlement and its activity line (invariant test: 40 random operations, recount equals running balances, sum is zero); payments are recorded, never sent; currency locked once money exists; leaving or removing someone with a non-zero balance refused (409). Share link: owner-only, 32-byte token stored as SHA-256, link carried in the URL **fragment** (`/share#token=…`) and sent in a POST body, so it never reaches a log (spec said `/share/:token`; changed for the same reason as invites); response has no names, ids, emails or money, plus `X-Robots-Tag` and a `noindex` meta. Reminders: `setTimeout` loop (unref'd, first run after 1 min, then hourly), start reminder 1–3 days before (catches up after downtime), weekly digest per ISO week; each reminder is **claimed atomically before sending** (at most once, never twice); demo addresses skipped. Shutdown now drains pending event-listener work before closing MongoDB | Claude (delegated), 2026-12-20 |
| Phase 7 details | `useOptimistic` for expense deletes; vendor chunks (main 512 kB → 40 kB); Gulp + gulp-imagemin optimise a hand-drawn SVG hero (run by hand, output committed, tested); Postman collection generated from code and tested against the spec; `/ops` (basic auth, lockout, PM2 info when run under PM2); README draft (live link and screenshots at deploy) and TESTING.md | Claude (delegated), 2026-12-20 |
| Phase 8 prep details | API on EC2 behind Nginx (WebSocket upgrade, 2 MB bodies) with sslip.io + certbot; Node bound to 127.0.0.1 (new `HOST` setting, tested); PM2 one fork process, memory restart, back-off, 12 s kill timeout, `pm2 startup`; logrotate; `deploy.sh` (pull, `npm ci --omit=dev`, unit tests, reload, health check); `render.yaml` = static site only (API not on Render; fallback documented), placeholders for the API host checked by `render-config.test.js`; Atlas user readWrite on `tripweave`, IP allow-list = Elastic IP; `*.pem`/`*.key` git-ignored. Proxies counted on deploy day (2026-12-20): Cloudflare ×2 + Render + Nginx = `TRUST_PROXY_HOPS=4` (trade-off: direct callers can spoof X-Forwarded-For; subnet list is the tighter future fix) | Claude (delegated), 2026-12-20 |
| Owner instruction | Build all remaining phases in one go, no pausing between phases (saved as a memory) | Owner, 2026-12-20 |
| Everything else | Proposals B1–B18 in PROJECT_SPEC Part B §2, adopted unless the owner objects | Claude (delegated), 2026-12-20 |

---

## Facts checked during planning (2026-12-20)
- **Course alignment: the brief fits the course.** Every tool it names is in `../Coding Ninjas - What I Learned.pdf`, including the less common ones: AWS EC2 (Ubuntu, SSH), Nginx, PM2 (§6), replica sets & Atlas (§5), Gulp with gulp-imagemin (§3), Dijkstra, heaps/priority queues, hashing, binary search, graphs (§7). Its "not used" list (Redis, Docker, microservices, Python web framework) matches the course's "mentioned but not practised" list (Flask, Django, Redis, microservices). The DSA was learned in Python; writing it in JavaScript is the brief's own choice.
- **Five corrections to the brief** (details in PROJECT_SPEC Part B):
  1. HTTPS on EC2 needs a hostname and a certificate tool (certbot): the only thing outside the course (B-Q3).
  2. Transactions need a replica set **locally too**: the local MongoDB is standalone (B2).
  3. Dijkstra on straight-line distances between every pair is pointless (the direct edge is always shortest): use a sparse k-nearest-neighbour graph, then greedy + 2-opt; the exact optimum is NP-hard (B5).
  4. Settle-up with heaps gives **at most n−1** payments, not the guaranteed minimum (NP-hard): the guide must say so (B8).
  5. Socket.io without Redis can't span several PM2 processes: PM2 runs **one** instance (B14).
- **What's new compared with P1–5:**
  - P1 Wanderlust (HTML/CSS/Bootstrap + Gulp), P2 Ledgerly (plain JS), P3 MealMap (React + Firestore), P4 HireHub (Express MVC + REST, backend only), P5 TaskSync (MERN, real time, all on Render).
  - New in P6: **your own Linux server** (EC2, SSH, Nginx, PM2, HTTPS, firewall, updates: no Render to do it for you); **database transactions** on a replica set; **four real algorithms** with complexity analysis (graph + Dijkstra, heap scheduler with time windows, hash + binary-search index, debt settlement); **money** (integer amounts, splits, rounding, balances); **public read-only sharing**; a server that **never sleeps** (reliable timers, but you're on call for it); two hosting providers wired together.
  - Reused, not new: auth with refresh cookies, roles, invites, Socket.io rooms and presence, Redux socket middleware (P5); Gulp images (P1); GridFS, Swagger, Postman, seed script (P4–5).
- **Accounts:** GitHub, Atlas (P4 cluster `hirehub`, AWS Mumbai; TripWeave gets its own database `tripweave` and its own least-privilege user), Brevo (verified sender), Render: all exist. **AWS: new**, needed only for Phase 8.
- **Local tools (2026-12-20):** Node 24.16, MongoDB 7.0 (Homebrew, standalone for now), mongosh, Chrome with the Claude extension.

## How to resume
1. Open `Portfolio Project 6` in Claude Code (a new session).
2. Claude reads this file and PROJECT_SPEC.md (CLAUDE.md tells it to).
3. (Questions already answered.)
4. Claude guides the one-time local replica-set setup.
5. Say "start the build": Claude runs Phases 1–8, committing after each, explaining each in plain words, and stops only for the owner's review before pushing and for AWS at Phase 8.

## Session log
- **2026-12-20 (deploy complete):** Lighthouse via PageSpeed Insights on the live site: 100/100/100/100 (home mobile + desktop, /login mobile). README and guide carry the live addresses. Checkpoint branch `v1-live` created at e77fec9. README screenshots added (6, localhost, demo data). Owner will use the site only for interviews: EC2_SETUP has stop/start steps to save credits; the guide's interview box starts with "start the instance". **Project complete.**
- **2026-12-20:** Render site live at https://tripweave-txel.onrender.com (Blueprint); `CLIENT_URL` set on EC2; Atlas seeded (`--remote`); owner checked logins and live editing ("works"); Claude checked public pages, CSP, socket CORS, share 404 without logging in. Proxies counted → `TRUST_PROXY_HOPS=4`.
- **2026-12-20:** owner set up Atlas user (readWrite on `tripweave`, cluster shared with HireHub), AWS Free plan, EC2 t3.micro in Mumbai with Elastic IP 13.205.85.228, Node 24 + Nginx + PM2 + ufw + 1 GB swap, `.env` typed on the server (`read -s`, chmod 600), PM2 startup, logrotate, certbot HTTPS for `13-205-85-228.sslip.io` (renewal dry run OK). Problem met: SSH timed out until the security group's SSH source was set to the owner's current IP. `render.yaml` now points at the API.
- **2026-12-20:** owner tested locally ("It looks good") and approved; created the public repo `Portfolio-Project-6` and pushed `main`. Next: Atlas, AWS/EC2, Render (deploy/EC2_SETUP.md).
- **2026-12-20 (build session 1, cont.):** Phase 8 preparation: `deploy/` (Nginx site, PM2 ecosystem, logrotate, deploy script, step-by-step EC2_SETUP.md), `render.yaml` with its consistency test, `HOST` binding, guide deployment section, interview box and questions 78–83 (83 in total). Fresh-clone rehearsal. Stopped for the owner's review: nothing pushed, no accounts touched.
- **2026-12-20 (build session 1, cont.):** Phase 7: `/ops` status page, Postman collection (generated, tested), Gulp image step and landing illustration, vendor chunk split, `useOptimistic` delete, README draft and TESTING.md; corrected the Phase 6 test count (171, not 187). 178 server + 96 client tests.
- **2026-12-20 (build session 1, cont.):** Phase 6: expense splits (pure, property-tested), Expense/Settlement/Balance models, expenses and payments in transactions with rollback and invariant tests, balances + settle-up suggestions, currency lock and leave guard, owner share link with public read-only page, reminder job (trip start + weekly digest, idempotent claims), seeded demo money; client Money tab (budget bar, categories, balances, suggestions, payments), expense dialog with live split preview, payment dialog, share panel, `/share` page, live money events. Event bus now drains on shutdown (found as a flaky "client was closed" in tests). 171 server + 94 client tests; checked in Chrome.
- **2026-12-20 (build session 1, cont.):** Phase 5: invites (hashed tokens, email + shareable link, preview, accept in a transaction with rollback test), members (roles, leave/remove, atomic last-owner guard), activity log, Socket.io rooms with presence per day, live itinerary events; client socket middleware, presence bar, members panel, activity panel, invite page. 145 server + 77 client tests; owner + editor checked live in two Chrome tabs.
- **2026-12-20 (build session 1, cont.):** Phase 4: React client (Vite, lazy routes, Redux Toolkit slices for trips and the normalised itinerary, trip form with `useActionState`, place form with `useReducer`, native drag-and-drop + keyboard moves, route preview/apply, day schedule, live search, profile with avatar). 67 client tests; checked in Chrome under the production CSP (no console errors; route applied and persisted; no overflow at 360/768 px).
- **2026-12-20 (build session 1, cont.):** Phase 3: four algorithms written tests first (route optimiser, scheduler, search index, settle-up) with property tests and a brute-force comparison; endpoints for route preview/apply, schedule and search; `npm run bench:search`. 122 tests pass.
- **2026-12-20 (build session 1, cont.):** Phase 2 built: Trip/Day/Place/CatalogPlace models, permission table + `access()` middleware (404 strangers, 403 wrong role), trips CRUD with day creation and date changes in transactions, cascade delete in a transaction, places CRUD + catalogue copy + move across days + version conflicts, 200-place dataset with a validity test, `npm run seed` (3 demo users, Paris and Delhi trips). 83 tests pass.
- **2026-12-20 (build session 1):** set up the local replica set `rs0`; Phase 1 built: config with replica-set start-up check, errors, Winston logger, auth (access JWT + rotating refresh cookie with reuse detection, adapted from P5), profile (name, password change), avatars in GridFS (magic-byte check, 1 MB), transaction helper with rollback tests, Swagger skeleton with routes ↔ spec test. 43 tests pass.
- **2026-12-20 (planning, from the Project 5 session):** owner shared the brief. Claude compared it with Projects 1–5, checked it against the course PDF (aligned; certbot the only outside tool), flagged 5 corrections (HTTPS, local replica set, Dijkstra on a complete graph, settle-up "minimum", one PM2 process), recommended 8 phases, and (owner asked for $0) a free AWS plan with a Render fallback for the API, and wrote CLAUDE.md, PROJECT_SPEC.md, PROGRESS.md, README.md and the INTERVIEW_GUIDE.md skeleton. 5 questions left for the owner. Later the same day the owner answered all 5: 8 phases, AWS Free plan + Render fallback ($0), sslip.io + certbot, reuse P5's parts, course extras yes; and asked for all phases to be built start to end with the best settings.
