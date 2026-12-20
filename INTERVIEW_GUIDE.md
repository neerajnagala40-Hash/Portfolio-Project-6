# Interview Guide: TripWeave (Portfolio Project 6, capstone)

> The code shows **what** exists. This guide records **why**, what was left out, and the trade-offs, so every decision can be explained in an interview.
> Written **alongside** the code, phase by phase (11 sections from `../Project Interview Guide Checklist for every project.pdf`).

**Progress:** Phases 0–8 ✅, deployed 2026-12-20. Site: https://tripweave-txel.onrender.com · API: https://13-205-85-228.sslip.io · Repo: https://github.com/neerajnagala40-Hash/Portfolio-Project-6

> ### ⏰ Before an interview
> 0. **If you stopped the EC2 instance to save credits:** start it (EC2 → Instances → `tripweave-api` → Instance state → Start) and wait for *3/3 checks passed* (deploy/EC2_SETUP.md, "Pausing the server").
> 1. **10 minutes before:** open https://13-205-85-228.sslip.io/healthz (EC2 never sleeps, but this proves Atlas is reachable), then https://tripweave-txel.onrender.com (static sites don't sleep either; this warms the cache).
> 2. Log in as `owner@tripweave.demo` in one window and `editor@tripweave.demo` in a private window, both on the Paris trip: move a place to show live editing and presence.
> 3. Have ready: the Money tab (settle-up), a route preview on day 1, `/api-docs`, and this guide's §7.
> 4. If the demo data looks messy, reseed from your Mac: in Atlas → Network Access add your current IP as *temporary*, then in `server/` run `read -s "MONGO?Atlas URI: "; echo`, `MONGODB_URI="$MONGO" npm run seed -- --remote` (type `tripweave` back), `unset MONGO`. (That `read` form is for the Mac's zsh; on the server's bash it is `read -s -p`.)
> 5. If SSH to the server times out, your home IP changed: update the security group's port-22 rule to *My IP*. The site and API aren't affected.

---

## 1. Overview
TripWeave is a collaborative trip planner. A group plans a trip together in real time: trip → days → places, with the app ordering each day's places by travel distance (graph + Dijkstra + greedy + 2-opt), fitting them into opening hours (min-heap scheduler), searching a places dataset (hash index + binary search) and splitting costs fairly (integer money, transactions, heap-based settle-up).

It is the capstone: every layer of the course in one system, deployed on a Linux server I run myself (AWS EC2 + Nginx + PM2), not only on a managed platform.

## 2. Architecture
```
Browser (React on Render, static)
   │  /api/*  (Render rewrite → same-origin, first-party refresh cookie)
   │  Socket.io (straight to the API, access token in the handshake)
   ▼
Nginx on EC2 (HTTPS, WebSocket upgrade)  →  PM2 (1 process)  →  Node/Express
                                                                 │
                       routes → validators → controllers → services / lib (pure)
                                                                 │
                                                MongoDB Atlas replica set (transactions)
                                                + GridFS (avatars)
```
- **MVC:** `models/` (Mongoose schemas), `controllers/` (one function per route), `routes/` (URL → middleware → controller); `services/` hold work that touches the outside world (tokens, files, email, transactions), `lib/` holds pure logic that `node:test` tests directly.
- **One error shape** everywhere: `{ error: { code, message, details? } }` from one error handler; controllers only `throw` (Express 5 forwards async errors).
- **Config validated at start-up** (`config/build-config.js` is a pure function): production refuses to start with a missing secret and lists every problem at once.
- **Replica-set check at start-up** (Phase 1): the database module asks MongoDB `hello`; no `setName` → the app stops with instructions, instead of failing later at the first transaction.

## 3. Database design
**Collections (Phases 1–6):**
| Collection | Key fields | Indexes / why |
|---|---|---|
| `users` | name, email, password (bcrypt hash, `select: false`), avatar `{ fileId, contentType, updatedAt }` | unique `email`: the database, not only the code, refuses a second account |
| `refreshtokens` | user, tokenHash (SHA-256), family, expiresAt, usedAt, revokedAt | unique `tokenHash`; TTL on `expiresAt` (MongoDB deletes expired rows itself) |
| `avatars.files` / `avatars.chunks` | GridFS | the picture's bytes live in the database, so replacing the EC2 instance loses nothing |
| `trips` | title, destination, startDate/endDate (`"YYYY-MM-DD"`), currency, budgetMinor, **members `[{ user, role, joinedAt }]` embedded**, version | `{ 'members.user', startDate }` for "my trips" |
| `days` | trip, date, title, notes, startMinute/endMinute (scheduler window), version | unique `{ trip, date }`: one day per date even if two edits race |
| `places` | trip, day, **position** (fractional), name, category, location `{lat,lng}` or null, durationMinutes, costMinor, openingHours `{open,close}` in minutes or null, priority 1–3, fixedStartMinute, catalogPlace, version | `{ day, position }` (a day in order), `{ trip }` |
| `catalogplaces` | the 200-place dataset: name, city, country, category, location, duration, hours, costMinor, currency | unique `{ city, name }` |
| `invites` (Phase 5) | trip, email, role, tokenHash (SHA-256), invitedBy, expiresAt | unique `tokenHash`; unique `{ trip, email }` (re-inviting replaces the link); TTL on `expiresAt` |
| `activities` (Phase 5) | trip, actor, actorName (at the time), type, summary, data | `{ trip, createdAt: -1, _id: -1 }`: the log newest first, with a stable tie-break for cursor paging |
| `expenses` (Phase 6) | trip, description, amountMinor, category, date, paidBy, splitMode, **shares `[{ user, amountMinor, weight, requestedMinor }]`** (computed, stored), version | `{ trip, date: -1, createdAt: -1 }` for the list |
| `settlements` (Phase 6) | trip, from, to, amountMinor, note | `{ trip, createdAt: -1 }` |
| `balances` (Phase 6) | trip, user, netMinor, paidMinor, shareMinor | unique `{ trip, user }`; **invariant: a trip's `netMinor` values sum to zero** |
| `trips` additions (Phase 6) | `share { tokenHash, createdAt }`, `remindersSent` (e.g. `start:2027-04-14`) | partial unique index on `share.tokenHash` (only trips that have a link) |
| `users` addition (Phase 6) | `digestSentFor` (ISO week, e.g. `2027-W15`) | — (makes the weekly digest idempotent) |

**Modelling choices:**
- **Members embedded in the trip**, not a separate collection: at most 20, always needed with the trip (every permission check), and a role change is one atomic document update.
- **Places as their own documents with a fractional position**, not an array of refs in Day (the brief's sketch): moving a place writes one small document, and two editors reordering the same day rarely touch the same document. Positions are halved between neighbours (1024, 1536, 2048…); after ~50 squeezes into the same gap the doubles run out of precision, so the day is renumbered in one `bulkWrite` (tested by forcing a gap of 1e-7).
- **A trip's place is a copy of the catalogue entry** (with `catalogPlace` kept as a link): the group can change duration or cost for their trip without changing the shared dataset, and typed-in places need no catalogue entry.
- **Dates are strings, times are minutes.** A trip day is a calendar date in the destination, not an instant; a `Date` would shift with the reader's time zone. `"2027-04-14"` compares correctly as text and arithmetic runs in UTC (every UTC day is 24 h, DST can't bite; tested across the March DST change). Opening hours and the day window are minutes since midnight in local time, which is all the scheduler needs. No date library (not allowed).
- **Money as integer minor units** (`budgetMinor`, `costMinor`), with ISO 4217 digits per currency (JPY has none). Validated as safe integers.
- **Version fields** on trip, day and place: bumped on every change; a place edit may send the version it saw and gets a 409 with the current copy if someone saved first (atomic `findOneAndUpdate({ _id, version })`).
- **Transactions:** creating a trip (trip + its days), changing dates (trip + added days + removed days), deleting a trip (trip + days + places + invites + activity + expenses + settlements + balances), **every expense and payment** (the expense, each affected person's balance row via one `bulkWrite` of `$inc` upserts, and the activity line; an edit undoes the old effect and applies the new one in the same write), **accepting an invite** (add member + delete invite + activity row; a test forces a failure after the member was added and checks that nothing, not even the version bump, was kept).
- **Running balances, not recomputed ones (B3).** Reading balances is one indexed query instead of re-adding every expense; the price is keeping them in step, which is exactly what the transaction guarantees. A test runs 40 random adds, edits, deletes and payments and after each one recounts from scratch: running = recount, and the sum is zero.
- **Shares stored with the expense.** Editing or deleting must undo *exactly* what was applied, even if member order or the split rule changes later, so the computed amounts are saved, not recomputed.
- **Guards inside the update's filter** instead of a read-then-write check: the member limit (`'members.19': { $exists: false }`) and "another owner still exists" (`$elemMatch` on owners other than the target). Two requests racing for the last seat, or two owners demoting each other, can't both pass, because MongoDB checks the filter and applies the update as one atomic step on that document (both races are tested).

**Replica set and transactions.** A *replica set* is a group of MongoDB servers holding the same data: one primary takes writes, secondaries copy its operation log (oplog). Multi-document **transactions** are built on that machinery, so MongoDB only allows them on a replica set (or sharded cluster), never on a standalone server. Atlas is always a replica set. Locally I converted the Homebrew MongoDB into a one-member replica set (`replSetName: rs0` + `rs.initiate()`), so development and tests run exactly the same transaction code as production.

`services/transaction.js` wraps `mongoose.connection.transaction()` (the driver's `withTransaction()`): it retries the whole function on transient errors (two people accepting invites at once) and retries the commit on an unknown commit result. Rule: the function may run more than once, so it never sends emails or socket events itself; those happen **after** commit. The rollback test (`tests/integration/transaction.test.js`) writes a user, throws, and checks that nothing was saved, and that uncommitted writes are invisible outside the session.

## 4. API reference
Swagger UI at `/api-docs` (spec at `/api-docs.json`), hand-written; a test fails if the spec and Express's real routes differ.
| Method | Path | Who | What |
|---|---|---|---|
| POST | `/api/auth/register` · `/login` | public | create account / log in → access token + refresh cookie |
| POST | `/api/auth/refresh` · `/logout` · `/logout-all` | cookie + `X-TripWeave-Client` | rotate / revoke |
| GET, PATCH | `/api/me` | signed in | my profile, rename |
| POST | `/api/me/password` | signed in | change password (ends other sessions) |
| PUT, DELETE | `/api/me/avatar` | signed in | upload (multipart, ≤ 1 MB) / remove |
| GET | `/api/users/:userId/avatar` | public | the picture, cached for a year |
| GET | `/healthz` | public | 200 / 503 with database state |
| GET, POST | `/api/trips` | signed in | my trips / create (owner) |
| GET, PATCH, DELETE | `/api/trips/:tripId` | view / owner+editor / owner | full trip / edit (dates add or remove days) / delete everything |
| PATCH | `/api/days/:dayId` | owner, editor | title, notes, time window |
| POST | `/api/days/:dayId/places` | owner, editor | add a place (typed or `catalogPlaceId`), optional `index` |
| PATCH, DELETE | `/api/places/:placeId` | owner, editor | edit (optional `version` check) / remove |
| POST | `/api/places/:placeId/move` | owner, editor | `{ index, dayId? }` within the trip |
| GET | `/api/catalog/cities` · `/api/catalog/places` · `/api/catalog/places/:id` | signed in | browse the dataset |
| GET | `/api/catalog/search?q=` | signed in | hash + binary-search index (§7.3) |
| GET, POST | `/api/days/:dayId/route` | view / owner, editor | preview / apply the shortest order (§7.1) |
| GET | `/api/days/:dayId/schedule` | view | fit the day into time slots (§7.2) |
| GET, POST | `/api/trips/:tripId/invites` | owner | pending invites / invite by email (returns the link too) |
| DELETE | `/api/trips/:tripId/invites/:inviteId` | owner | withdraw |
| POST | `/api/invites/preview` | public (token) | what the link is for |
| POST | `/api/invites/accept` · `/api/invites/:id/accept` | the invited address | join (transaction) |
| GET · DELETE | `/api/me/invites` · `/api/invites/:id` | signed in | invites for my address / decline |
| PATCH, DELETE | `/api/trips/:tripId/members/:userId` | owner / self or owner | change role / remove or leave (last owner protected) |
| GET | `/api/trips/:tripId/activity?before=` | view | the log, cursor-paged |
| GET, POST | `/api/trips/:tripId/expenses` | view / owner, editor | list + totals by category (aggregation) / record (transaction), answers with new balances |
| PATCH, DELETE | `/api/expenses/:expenseId` | owner, editor | edit (optional `version`) / delete; both undo the old effect |
| GET | `/api/trips/:tripId/balances` | view | balances, settle-up suggestions (§7.4), recent payments |
| POST · DELETE | `/api/trips/:tripId/settlements` · `/api/settlements/:id` | owner, editor | record a payment made outside the app / remove it |
| GET, POST, DELETE | `/api/trips/:tripId/share` | owner | link status / new link (old one dies) / turn off |
| POST | `/api/share/view` | public (token) | the read-only itinerary: no names, ids, emails or money; `X-Robots-Tag: noindex` |

**Socket.io (Phase 5):** handshake `auth: { token }` (same JWT); `trip:join` (membership re-checked in the database, ack `{ ok, users }`), `trip:leave`, `presence:day`. Server → client: `trip:event` (every change with full objects + versions, skipping the sender's socket), `activity:created`, `presence` (who, and which days their tabs show), `trip:members`, `trips:changed` (my own membership), `trip:deleted`.

**Permissions** (`lib/permissions.js`, one table, unit-tested): owner = everything; editor = `trip.update`, `itinerary.edit`, `expenses.edit`; viewer = `trip.view`, `expenses.view`. `access(resource, action)` loads the trip behind any id (trip, day, place), builds a `Map(userId → role)`, and answers **404** to non-members (a trip's existence isn't revealed) and **403** to members without the right.

## 5. Technical decisions
| Decision | Why | Trade-off |
|---|---|---|
| Reuse Project 5's auth, config, errors, logger (B-Q4) | Proven and tested; the new learning here is algorithms, transactions, money and EC2 | Credited here; adapted, not copied blindly (names, proxy count, replica-set check) |
| Access JWT (15 min, in memory) + refresh token (random, hashed, httpOnly cookie, rotated) | Stateless checks on every request and socket handshake; revocable sessions | A deleted user keeps access for up to 15 minutes |
| Refresh-token families + reuse detection (10 s grace for two tabs) | A stolen, already-used token revokes the whole login | Thief and user both have to log in again |
| `X-TripWeave-Client` header on cookie routes | CSRF defence in depth without csurf: forms can't send custom headers | Every client must send it |
| `trust proxy = 4` on the live deploy (counted, not guessed) | REST calls pass Cloudflare ×2 → Render rewrite → Nginx; with 4 hops `req.ip` is the visitor, so the login limiter counts people separately | A caller who bypasses Render and hits the EC2 API directly can put fake addresses in `X-Forwarded-For` and dodge the per-IP counter; the alternative (1) would put every visitor on Render's one address, so anyone could lock everyone out of logins. Tighter fix: trust a list of Render/Cloudflare subnets instead of a count |
| Replica-set check at start-up | Fail fast with instructions instead of failing at the first invite | One extra `hello` command at start-up |
| Avatars in GridFS, type checked by magic bytes, PNG/JPEG/WebP only | Survives instance replacement; the uploader can't lie about the type; no SVG (can carry script) | No server-side resizing (no image library): the client shrinks with `<canvas>` |
| Avatar URL is public with `?v=<updatedAt>` | `<img src>` can't send a token; a new picture gets a new URL, so a 1-year `immutable` cache is safe | Anyone who knows a user id can see that user's picture (ids are only shown to fellow members) |
| Changing password revokes every refresh token, then signs this browser in again | The usual reason to change a password is a suspected stolen session | Other devices must log in again |
| Changing trip dates refuses (409) to drop a day that still has places | Silently deleting planned places because the dates moved would lose someone's work | The user moves those places first; the 409 lists the dates |
| Moving a place to a day of another trip is a 404 | It would bypass the other trip's permission check | — |
| Catalogue synced from `data/places.json` at every start-up (upsert by city + name) | A deploy with an edited dataset updates Atlas without the wiping seed script; never touches trips | 200 upserts at start-up (~50 ms) |
| Open trip normalised in Redux (days and places by id) | One place changes → one entry changes; REST answers and (Phase 5) socket events go through the same reducers | A selector has to group and sort places per day (memoised with `createSelector`) |
| Versions on every update; older ones ignored by the reducers | Events can arrive out of order; an older one must not undo a newer change | Every model carries a `version` counter |
| Optimistic moves, reload on failure | The list moves the instant you drop; the server still decides | A refused move flickers back |
| Native HTML5 drag-and-drop + ↑/↓ + "Move to…" | No drag library allowed; drag alone excludes keyboard and many touch users | Native drag doesn't work on touch screens: the buttons cover them |
| Avatar shrunk in the browser with `<canvas>` (256 px JPEG) | No image library allowed on the server; phone photos are 3–8 MB, the limit is 1 MB | Relies on the browser decoding the format |
| Lazy routes (`React.lazy`) | The landing page doesn't download the trip page's code | A brief spinner on first visit to a page |
| REST for changes, Socket.io only to broadcast after commit (P5) | One code path for writes (validation, permissions, transactions); sockets can't bypass any of it | Two channels to keep consistent; versions handle ordering |
| Event bus (Node `EventEmitter`) between controllers and listeners | A controller says "place moved"; the activity log and sockets listen. Adding the Phase 6 emails is one more listener | One indirection to follow when reading the code |
| Skip the sender's socket (`X-Socket-Id` header → `except()`) | Its tab already has the server's answer; applying the echo would flicker | A forged id can at worst hide one update from one socket inside the same room |
| Presence = trip + day, kept in memory (Map of Maps) | Cheap, live, pure and unit-tested; one PM2 process (B14) | Lost on restart (clients rejoin within seconds); several processes would need a shared store |
| Day in view via `IntersectionObserver`, debounced 400 ms | The browser's own API, no scroll listeners; scrolling past five days sends one update | "Looking at" means "most visible", not "clicked" |
| Removed members leave the room at once (server-side `leave`) | Otherwise their open tab would keep receiving changes until it reconnects | Needs the user room (`user:<id>`) to find their sockets |
| Activity log cursor-paged (`before=<id>`) | New rows arrive constantly; page numbers would repeat or skip rows | No "jump to page 7" |
| Integer minor units + "remainder to the first members" | ₹100 ÷ 3 has no exact answer; floats hide the leftover paisa and totals drift. Giving the 1-unit leftovers to members in member order makes shares always sum to the total and the result reproducible | One person pays 1 paisa more (shown in the preview before saving) |
| A balance row per person, updated inside the expense's transaction | O(1) reads; can never disagree with the expenses because they commit together | Writes touch more documents; correctness depends on every money write going through `applyEffects` (one function, tested) |
| Currency locked once money is recorded | Switching EUR → INR would silently turn €50 into ₹50 | Wrong currency means deleting the expenses first (409 explains) |
| Leaving / removing someone with a non-zero balance refused | Their debt would become unsettleable from inside the app | They settle up first |
| Share token in the URL fragment, sent in a POST body | Fragments never reach servers; bodies aren't logged; a path token would sit in Nginx and Render logs | Spec said `/share/:token`; links look less "clean" |
| Reminder job on `setTimeout`, claim before send | No scheduler library allowed; EC2 never sleeps. An atomic "add the key if missing" claim means two runs or a restart can't send twice | At most once: an email that fails after the claim isn't retried (logged instead) |
| Shutdown waits for listener work (`appEvents.drain()`) | Activity rows are written just after the response; a PM2 reload mid-write would lose them | Shutdown can take up to 5 s longer |
| `useOptimistic` for deleting an expense | The row disappears at once; React reverts to the store when the transition ends, so a refused delete brings it back with no extra state to clean up | Only used where a rollback is visible and harmless |
| Vendor code in four chunks (react, state, styles, network) | Main chunk 512 kB → 40 kB; a deploy that only touches our code leaves ~470 kB cached in returning browsers | Same total bytes on a first visit; four more requests (HTTP/2 makes that cheap) |
| Gulp image step run by hand, output committed | gulp-imagemin's JPEG/PNG plugins download native binaries; keeping them out of Render's build means they can't break a deploy | Someone must run `npm run images` after editing a source image (a test fails if they forget) |
| Postman collection generated from code | Valid JSON, tests in every request, and a unit test checks each request against the OpenAPI spec, which is itself checked against Express | Edit `scripts/build-postman.js`, not the JSON |
| `/ops` behind basic auth, off unless configured | One admin needs uptime, database, sockets, reminder runs and PM2 restarts without SSH; constant-time compare + the login lockout | Basic auth is only acceptable over HTTPS |
| Seed refuses production, needs `--remote` + typing the database name for Atlas | A `.env` pointing at Atlas must never be wiped by accident (P4/P5) | One more step for the live demo |

## 6. What we didn't use and why
| Not used | Why | Instead |
|---|---|---|
| Maps library | Not in the course | Ordered itinerary with distances (haversine) |
| Python service | No Python web framework in the course | Algorithms in JavaScript |
| Redis, Docker, microservices | One well-structured service is right at this scale; course "mentioned, not practised" | Explained as the scaling path (§9) |
| helmet | Not a course tool | Security headers written by hand (`middleware/security-headers.js`) |
| express-rate-limit | Not a course tool | `lib/attempt-limiter.js` (per IP + email, per IP) |
| supertest / Jest | Not course tools | Real HTTP with Node's `fetch` against `listen(0)`, `node:test` |
| sharp / image libraries | Not in the course | Client-side `<canvas>` resize, server checks type and size |
| certbot (used) | The one approved exception (B-Q3) | Needed for HTTPS on EC2 with a free sslip.io hostname |

## 7. DSA in the project
All four are pure functions in `server/src/lib/` (no Express, no database), written **tests first**, with property tests on random inputs. Measured on a MacBook (Node 24).

### 7.1 Route optimiser: graph + Dijkstra + greedy + 2-opt/Or-opt (`lib/route-optimizer.js`)
**Problem.** Order a day's places (n ≤ 25) so the total travel distance is short, keeping the first place (the hotel) first and optionally a chosen place last.

**Why this algorithm.**
- *The honest correction (B5):* with straight-line distances every pair is connected, and the direct edge is always shortest, so Dijkstra on a complete graph is pointless. Instead the graph is **sparse**: each place links to its **k = 4 nearest** neighbours, plus the edges of a **minimum spanning tree (Prim)**, which guarantees the graph is connected. That models "you move between nearby places", a stand-in for a street network; with real road data the same code would run on road segments.
- **Dijkstra** from every place (binary heap, lazy deletion) gives the all-pairs travel distances.
- Ordering is the **travelling-salesman problem (open path)**: NP-hard, no known fast exact algorithm. So three starting orders are each improved by local search and the shortest wins: **nearest-neighbour greedy**, **Prim's MST pre-order tour** (a classic 2-approximation, from the course's MST topic) and **the user's own order**. Local search alternates **2-opt** (reverse a stretch if that shortens the route) and **Or-opt** (move a run of 1–3 stops elsewhere). Because the user's order is a candidate and local search never lengthens a route, **the result is never longer than what the user had**; ties keep the user's order.

**Worked example (a unit test).** Square corners visited zig-zag: A(0,0) → C(10,10) → B(0,10) → D(10,0) = 14.1 + 10 + 14.1 = 38.3. 2-opt tries reversing [C, B]: it removes A–C (14.1) and B–D (14.1) and adds A–B (10) and C–D (10), so 28.3 becomes 20. New route A → B → C → D = 30, the optimum.

**Complexity** (n places, k = 4, E ≤ nk + n − 1 edges):
| Step | Time | Space |
|---|---|---|
| Neighbour lists + Prim (array version, dense) | O(n² log n) + O(n²) | O(n²) distance matrix |
| Dijkstra from every node | O(n (n + E) log n) | O(n + E) per run |
| Nearest neighbour | O(n²) | O(n) |
| 2-opt pass / Or-opt pass | O(n²) / O(n³) (route length recomputed) | O(n) |
Measured: **25 places in ~4 ms**.

**What it doesn't guarantee.** Not the optimum. Measured against brute force (all 7! = 5 040 orders) on 200 random 8-place days: **optimal in 193/200, mean 0.14 % longer, worst 8.3 % longer**. With 2-opt alone the worst was 16.6 %; adding Or-opt fixed most of it (§10). Places without coordinates are reported (`unplaced`) and kept at the end, never guessed.

**Tests** (`tests/unit/route-optimizer.test.js`): Dijkstra worked example (path via a middle node beats a direct edge of 5); graph symmetric and connected; all-pairs distances symmetric and obey the triangle inequality; Prim gives n − 1 edges; on 25 random days every place appears once, start and end are kept, never longer than the original; within 15 % of brute force on 30 days; MST tour between optimum and 2 × optimum; empty/1/2-place days.

### 7.2 Day scheduler: min-heap priority queue (`lib/scheduler.js`)
**Problem.** Fit a day's places into a time window (default 09:00–21:00): each has a duration, priority (1 must see, 2, 3 if there's time), optional opening hours and an optional booked time; travel time between places counts.

**Why this algorithm.** A **min-heap keyed by (earliest feasible start, priority, closing time)**: at each step, the place that can start soonest goes next. Ties go to higher priority, then to whatever closes sooner. Earliest start already includes travel from where you are, so nearby places come first naturally.
1. Bookings first, exactly at their time; one that overlaps an earlier booking (travel included) → `fixed-conflict`.
2. Greedy fill: for every remaining place, start = max(now + travel, opening time); it must end before it closes, before the day ends and before the next booking (with travel to it). Feasible ones go in the heap; pop the top, place it, advance the clock, rebuild (keys depend on time and position).
3. Rescue: a must-see that didn't fit for lack of time tries again with optional places dropped one at a time (priority 3 first, latest first). Dropped places are reported as `made-room`.
Times are minutes since midnight in local time (no time-zone library needed).

**Worked example (a unit test).** Window 09:00–12:00. Optional café, 2 h, no hours; must-see museum, 2 h, open 10:00–12:00. Heap at 09:00: café could start 09:00, museum 10:00, so the café goes first (ends 11:00), and the museum (11:00–13:00) no longer fits. Rescue drops the café; the museum then runs 10:00–12:00. Result: museum scheduled, café `made-room`.

**Complexity.** Each of n steps rebuilds a heap of ≤ n candidates: O(n² log n) per run. Rescue reruns at most n times per missing must-see: worst O(n⁴ log n), with n ≤ 25 still well under a millisecond. Space O(n).

**What it doesn't guarantee.** Scheduling with time windows is NP-hard in general, so a cleverer order can sometimes fit one more place. It **never produces an invalid plan**: no overlaps, opening hours kept, bookings exact, every place either scheduled or given a reason (`closed`, `no-time`, `fixed-conflict`, `made-room`).

**Tests** (`tests/unit/scheduler.test.js`): opening hours, bookings, reasons, rescue, booking conflict, travel added, and a **property test on 200 random days** that checks every invariant above.

### 7.3 Place search: hashing + binary search (`lib/place-search.js`)
**Problem.** As-you-type search over the dataset, ignoring accents and case ("sacre" → Sacré-Cœur), matching any word of a name, by city and category.

**Why these structures.**
- **Hashing:** `Map(token → Set(ids))` and `Map(category → Set(ids))`, so whole-word and category lookups are O(1).
- **Binary search:** a sorted array of every distinct token, and a sorted array of full names. All tokens starting with "tow" sit next to each other, so `lowerBound` finds the first in O(log T) and a short scan collects the rest. That gives prefix search without scanning every place.
- **Multi-word = AND:** sets are intersected by iterating the smaller and looking up in the larger.
- **Ranking:** whole name starts with the query (3) > a word starts with it (2) > category only (1), then alphabetical.

**Worked example.** "tower": binary search lands on `tower` in the token list, collecting Tower Bridge, Tower of London, Tokyo Tower and Eiffel Tower. The name-prefix search marks Tower Bridge and Tower of London as score 3. Result: Tower Bridge, Tower of London, then Eiffel Tower and Tokyo Tower.

**Complexity.** Build O(N·w log N) (bulk: fill maps, sort once). Query O(q·(log T + m)) for q words and m matching tokens, plus sorting the r results O(r log r). Space O(N·w). Adding one place later: binary search + splice O(N).

| Benchmark (`npm run bench:search`) | Build | Per query (index) | Per query (linear scan) | Speed-up |
|---|---|---|---|---|
| 200 real places | 1.3 ms | 6 µs | 91 µs | 15× |
| 50 000 synthetic | 152 ms | 1.2 ms | 27 ms | 23× |

**What it doesn't guarantee.** No typo tolerance ("eifel" finds nothing): that would need edit distance or n-grams. A prefix like "a" matches many tokens, so its cost grows with the matches.

**Tests:** normalisation, `lowerBound` edge cases, ranking, AND, city/category, **agreement with a linear scan** on prefixes of 60 names, incremental `add`, empty and punctuation-only queries.

### 7.4 Settle-up: two max-heaps (`lib/settle-up.js`)
**Problem.** Given each member's net balance in integer minor units (positive = owed money, negative = owes; sum zero), list payments that bring everyone to zero.

**Why this algorithm.** Greedy with a **max-heap of creditors** and a **max-heap of debtors** (the min-heap with a flipped comparator, ties by id for determinism). Pop the biggest of each; the debtor pays `min(owed, due)`; whoever still has a balance goes back. Each payment zeroes at least one person, so **at most n − 1 payments**.

**Worked example.** Asha paid ₹900 for four, so the balances are Asha +675, Ben −225, Cai −225, Dev −225. Asha is the top creditor and pairs with each debtor in turn (ties broken by name): Ben → Asha 225, Cai → Asha 225, Dev → Asha 225. Three payments, which is n − 1.

**Complexity.** O(n log n) time (each payment is O(log n) heap work, ≤ n − 1 payments), O(n) space.

**What it doesn't guarantee (the honest correction, B8).** Not the minimum number of payments. The minimum means splitting people into as many zero-sum groups as possible (subset-sum), which is NP-hard. Greedy gives "few", not "fewest". All amounts stay whole numbers (no rounding).

**Tests:** worked example; largest matched first; invalid input (non-integers, non-zero sum); **property test on 300 random groups**: every balance reaches zero, ≤ n − 1 payments, all positive integers, nobody pays themselves; determinism regardless of input order.

### 7.5 Splitting an expense: largest-remainder style rounding (`lib/splits.js`)
**Problem.** Divide an integer total between people (equally, by weights, or by typed amounts) so that every share is a whole number of minor units and the shares add up to the total exactly.

**Why this approach.** Floor every ideal share, then hand the leftover units out one at a time to participants in member order (skipping anyone with 0 shares). Leftover < number of people, so nobody gets more than 1 unit extra. Simpler than distributing by largest fractional remainder, and deterministic, which matters because the client preview must agree with the server.

**Worked example.** €10.00 = 1000 cents between Ann (2 shares), Ben (1), Cy (1): ideal 500, 250, 250 → floors sum to 1000, no leftover. €1.01 between Cy (0), Ann (1), Ben (1): floors 0, 50, 50 = 100; one leftover → skip Cy → Ann gets 51. Equal ₹100.00 between 3: 3334, 3333, 3333.

**Complexity.** O(n) time and space for n ≤ 20 people.

**What it doesn't guarantee.** It isn't "fair" to the paisa over many expenses: the first member always takes the leftover unit. Fine at one unit per expense; a product with thousands of expenses might rotate who gets it.

**Tests:** examples above; bad input (zero, floats, duplicates, unknown mode, all-zero weights, exact amounts that don't add up); **property test, 2,000 random cases**: sums equal the total, equal shares differ by at most 1, nobody with 0 shares pays, each share within n units of its ideal. The client's preview has the same examples in its own test.

### Also used
- **Hashing** for tokens: SHA-256 of 32 random bytes (§5).
- **Map** with insertion order in the login limiter: evicts the oldest key first.
- **Map(userId → role)** per request for O(1) permission checks.
- **Grouping by Map** when building a trip view: places grouped by day in O(n).
- **Fractional positions** (midpoints, renumbering when precision runs out).
- **Map of balance deltas** per expense (`user → { net, paid, share }`): undo = negate, edit = undo + apply, combined into one `bulkWrite`.
- **ISO week numbers by hand** (Thursday rule) for the digest key, tested across year boundaries (`2027-01-03` is in `2026-W53`).
- **Map of Maps** for presence (trip → user → sockets → day): join/leave O(1), one person with several tabs counted once.

## 8. Security, testing and deployment
**Security (Phase 1):** bcrypt (cost 12; 4 in tests), dummy-hash comparison so unknown emails take as long as wrong passwords; login lockout; every text field `isString()` first (no `{ "$gt": "" }` NoSQL injection); `matchedData` only (no mass assignment); pinned JWT algorithm (a `none` token is refused, tested); secrets redacted from every log line; strict API CSP (`default-src 'none'`); 100 kB JSON limit; CORS allow-list.

**Testing:** `npm test` = unit + integration against `tripweave-test` on the local replica set. The config refuses any test database that isn't local and ending in `-test`, so tests can never touch Atlas. Phase 1: 43 tests (config, replica-set detection, file types, attempt limiter, auth incl. token theft and two-tab race, profile and avatars incl. disguised SVG and 1 MB limit, docs ↔ routes, transaction commit/rollback/isolation).

**Phase 5 tests:** invites (hash stored, preview, wrong address 403, replaced links, double accept, rollback, member-limit race), members (roles, last owner, demotion race, leave/remove), activity paging, and real Socket.io clients (auth, room membership, broadcast skips sender and strangers, presence with days, removed member kicked, trip deleted). 145 server tests, 77 client tests.

**Phase 6 tests:** split rules + 2,000-case property test, money endpoints (permissions, modes, refusals, floats refused), **forced rollback** half-way through recording an expense (nothing saved: expense, balances, activity), edit with version conflict, settle-up flow to zero, the 40-step random invariant test, currency lock and leave guard, category totals and cascade delete, share link (owner only, hashed, nothing leaks, regenerate/turn off), reminders (start window, idempotent, concurrent runs send once, demo addresses skipped, weekly digest per ISO week). Client: split preview, expense form, money slice (live events, stale versions). 171 server tests, 94 client tests.

**Phase 7:** `/ops` (off without credentials, basic auth, lockout, contents), Postman collection ↔ spec, optimised images (smaller, viewBox and title kept). 178 server tests, 96 client tests. Manual: optimistic delete, keyboard tabs, 360 px Money tab and expense dialog. See `TESTING.md`.

**Deployment (Phase 8, files in `deploy/`):**
- **AWS EC2** (Ubuntu 24.04, Free plan) with an Elastic IP; security group opens 22 (my IP only), 80 and 443; `ufw` as a second layer. Node listens on **127.0.0.1:4000 only** (`HOST`), so only Nginx can reach it.
- **Nginx** reverse proxy (`nginx-tripweave-api.conf`): WebSocket upgrade for `/socket.io/`, 2 MB body limit, gzip, `X-Forwarded-*` headers. **HTTPS** with a free `sslip.io` hostname and a Let's Encrypt certificate from certbot (auto-renewing), the one approved non-course tool.
- **PM2** (`ecosystem.config.cjs`): one fork-mode process (in-memory presence, limiter and timers; B14), memory-limit restart, exponential back-off, 12 s kill timeout so shutdown can drain, `pm2 startup` for reboots; logs rotated by Ubuntu's `logrotate`.
- **Secrets**: `.env` created on the server with `read -s` and `umask 077` / `chmod 600`, never sent through chat; `.pem` keys `chmod 400`, git-ignored.
- **`deploy.sh`**: `git pull --ff-only` → `npm ci --omit=dev` → unit tests → `pm2 reload` → health check; stops at the first failure.
- **Render** static site (`render.yaml`): `/api/*` rewritten to EC2 (same-origin cookie), Socket.io straight to EC2, CSP/security headers, 1-year cache on hashed assets; a client test fails the build if the CSP, rewrite and socket URL disagree.
- **Atlas**: its own database user with readWrite on `tripweave` only; network access limited to the Elastic IP.
- **Fresh-clone rehearsal** before pushing: install, test and build from a clean `git clone` (only committed files exist there).

## 9. Known limitations and scaling
- Login-attempt counters are in memory: they reset on restart and aren't shared between processes. Fine for one PM2 process (B14); several would need a shared store (Redis).
- Access tokens can't be revoked before they expire (15 min).
- Dataset hours and prices are approximate and fixed per place (no seasons, no weekly closing days). A real product would pull them from a places API.
- Reminders are at most once: an email that fails after its claim is logged, not retried. Reminders and presence assume one process (B14); two processes would need a lock (the claim already makes duplicates impossible, but timers would double the work).
- Payments are only recorded: nothing checks that money actually moved.
- **Client IPs behind several proxies.** REST requests pass Cloudflare ×2, Render's rewrite and Nginx; sockets only Nginx. Counted on deploy day: `TRUST_PROXY_HOPS=4`, right for REST (the login limiter's path). The cost: a caller who goes straight to the EC2 API can fake `X-Forwarded-For` and dodge the per-IP counter (the per-account counter is keyed by IP too). Tighter fix: trust a list of Cloudflare/Render subnets instead of a count, and refuse `/api` requests that don't come through Render.
- Without a `version`, place edits are last-write-wins (the client sends the version once Phase 5's live editing is in).

## 10. Challenges and fixes
| # | Problem | Cause | Fix |
|---|---|---|---|
| 10 | Through the Render site, every visitor would have had the same IP address | Counted the proxies with a temporary Nginx log (`$remote_addr` + `$http_x_forwarded_for`) and a probe request sent via Render and one sent directly: Render's rewrite adds three hops (two Cloudflare, one Render), not one | Set `TRUST_PROXY_HOPS=4`, removed the temporary log, and wrote the trade-off into the decisions table |
| 9 | First SSH to the EC2 server hung, then "Operation timed out" | Timeouts (not "permission denied") mean packets are dropped before reaching SSH: the security group's port-22 rule didn't match my current home IP | Checked the instance (running, Elastic IP attached) to rule it out, then set the SSH rule's source to my IP `/32`. Port 22 stays closed to everyone else; 80/443 are open to all |
| 8 | The weekly-digest test said "same week" for a run two days later and failed | I picked Sunday 11 April 2027 as "now"; ISO weeks start on Monday, so Tuesday was already the next week. The code was right, the test's assumption was wrong | Rewrote the test around the real boundary: same week an hour later, new week on Monday, still that week on Tuesday. A unit test now pins Sunday/Monday and year-boundary weeks |
| 7 | Tests passed but printed `MongoClientClosedError` now and then | The activity line is written by a listener just *after* the response; the test closed the database while that write was still running. In production the same race would lose an activity row on every PM2 reload | The event bus tracks running listener work; `drain()` waits for it (max 5 s) before the database closes, in tests and in the real shutdown |
| 6 | The activity panel dropped a line that had arrived live just before the first page loaded | The merge kept "page rows not already known" first and then "known rows not in the page"; a live row that was also in the page ended up in neither | Rewrote the merge: live rows not in the page stay on top, then the page. Found by the client unit test written for exactly that race, before any manual testing |
| 5 | Couldn't check the 360 px layout: the browser window wouldn't shrink below 605 px, and the same-origin `<iframe>` trick showed a blank frame | The preview server sends the production CSP, whose `frame-ancestors 'none'` forbids framing (as it should: clickjacking defence) | Ran the layout check against the Vite dev server (no CSP header) in 360/768 px iframes, measuring `scrollWidth` and any element past the edge. Also learned the "has session" hint is per origin (port), while the refresh cookie is per host |
| 4 | Building the search index for 50 000 places took 1.4 s | Each `add()` spliced into the sorted arrays: O(n) shifting per insert, O(n²) in total | Bulk build: fill the hash maps, then sort each array once (O(n log n)): 152 ms. `add()` keeps the splice for one-off inserts |
| 3 | Route optimiser up to 16.6 % longer than optimal (test target 15 %) | 2-opt can only reverse stretches; it gets stuck when one stop is simply in the wrong place | Added Or-opt (move a run of 1–3 stops), alternated with 2-opt: worst 8.3 %, optimal in 193/200 random days. The test wasn't loosened |
| 2 | The catalogue sync logged "200 updated" on every start-up, even with no change | Mongoose's `timestamps` adds `updatedAt` to every upsert, so MongoDB really did modify every row | `timestamps: false` on those bulk updates; the log now says `updated: 0` unless the dataset changed |
| 1 | Transactions can't run on the local MongoDB (`NoReplicationEnabled`) | Homebrew installs MongoDB as a standalone server; transactions need the replica-set oplog | Converted it once into a one-member replica set (`replSetName: rs0`, `rs.initiate()`); URIs add `?replicaSet=rs0`; start-up check explains the fix if it's missing. Projects 4–5 still connect unchanged |

## 11. Likely interview questions
Rated 1 (recall) to 5 (design under constraints).

| # | Question | ★ | Short answer |
|---|---|---|---|
| 1 | What is a MongoDB replica set? | 1 | A primary plus secondaries that copy its oplog; automatic failover; Atlas is always one |
| 2 | Why do transactions need a replica set? | 3 | They are built on the replication machinery (oplog, majority commit, snapshot reads); standalone servers refuse them. Locally I run a one-member set so dev = production |
| 3 | Why check for the replica set at start-up instead of letting the first transaction fail? | 2 | Ordinary writes work on a standalone server, so the error would surface only at the first invite, far from its cause. Fail fast with instructions |
| 4 | What does `withTransaction()` retry, and what does that mean for your code? | 4 | The whole callback on `TransientTransactionError`, the commit on `UnknownTransactionCommitResult`. So the callback must be repeatable: no emails or socket events inside; they happen after commit |
| 5 | How do you prove a transaction really rolls back? | 3 | Integration test: write, throw, check the collection is empty; plus an isolation check that outside readers see nothing before commit |
| 6 | Why two tokens (access + refresh)? | 2 | Short stateless access token for every request; long revocable refresh token in an httpOnly cookie to get new ones |
| 7 | Why is the refresh token stored hashed, and why SHA-256 rather than bcrypt? | 3 | A DB leak shouldn't hand out sessions; the token is 32 random bytes, so brute force is impossible and a fast, unsalted hash gives a stable lookup key |
| 8 | What is refresh-token reuse detection? | 4 | Each refresh rotates the token; a used token coming back means a copy exists, so the whole family is revoked. A 10-second grace window covers two tabs refreshing at once |
| 9 | Why keep the access token in memory, not localStorage? | 2 | Any injected script can read localStorage; memory + httpOnly cookie limits what XSS can steal |
| 10 | How do you defend the cookie routes against CSRF without csurf? | 3 | SameSite=Strict cookie on path `/api/auth` + a required custom header, which forms can't send and cross-site scripts can't without a CORS pre-flight we refuse |
| 11 | What does `trust proxy` do and why is it 1 on EC2? | 3 | It tells Express how many X-Forwarded-For hops to believe; exactly Nginx. More would let clients fake their IP and dodge the login limiter |
| 12 | How do you stop someone uploading an SVG with a script as their avatar? | 3 | Type detected from magic bytes (PNG/JPEG/WebP only), not from the name or Content-Type; tested with an SVG named `cat.png` |
| 13 | Why is the avatar URL public, and how is caching safe? | 3 | `<img>` sends no token; the URL includes `?v=updatedAt`, so a new picture is a new URL and a 1-year immutable cache is never stale |
| 14 | Why GridFS for avatars instead of the server's disk? | 2 | The EC2 instance can be replaced (or the API moved to Render); the database is the durable store |
| 15 | How do you stop a login timing attack revealing which emails exist? | 3 | Unknown emails are compared against a dummy bcrypt hash, so both failures take the same time and return the same message |
| 16 | How do tests avoid touching production data? | 2 | Test config only reads `TEST_MONGODB_URI` and refuses anything not local and not ending in `-test`; `.env` isn't loaded in tests |
| 17 | Why no supertest? | 1 | Not a course tool; the real app listens on port 0 and tests use Node's `fetch` |
| 18 | Why are trip members embedded in the trip document? | 2 | Small bounded list, needed on every permission check, atomic role changes; a separate collection would add a query per request |
| 19 | Why does a stranger get 404 and not 403 for someone's trip? | 2 | 403 confirms the trip exists; 404 reveals nothing (ids could be guessed or leaked) |
| 20 | How does fractional ordering work, and when does it break? | 4 | Position halfway between neighbours, one write per move; after ~50 halvings of the same gap doubles lose precision, so the day is renumbered in one bulkWrite. Tested by forcing a 1e-7 gap |
| 21 | Why store dates as strings instead of Date objects? | 3 | A trip day is a local calendar date; a Date is an instant whose date depends on the reader's time zone. Strings sort correctly and never shift; arithmetic in UTC avoids DST |
| 22 | How do you add days without a date library? | 3 | `Date.UTC(y, m-1, d) + n·86 400 000`, back to `toISOString().slice(0,10)`; UTC has no DST, and `Date.UTC` roll-overs (Feb 30) are detected by reading the parts back |
| 23 | What happens when two editors save the same place at once? | 4 | With a version: `findOneAndUpdate({ _id, version })` is atomic, so exactly one matches; the other gets 409 + the current copy. Without: last write wins |
| 24 | Why copy catalogue fields into the trip's place instead of referencing them? | 3 | Each trip can override duration/cost; typed-in places have no catalogue entry; the link is kept in `catalogPlace` |
| 25 | Why is creating a trip a transaction? | 3 | Trip and its days are two collections; a crash between them would leave a trip with no days (a broken itinerary) |
| 26 | Why integer minor units for money? | 2 | Floats can't represent 0.1 exactly; sums drift and balances never quite reach zero. Integers are exact up to 2^53 |
| 27 | How does the catalogue reach production without running the seed? | 3 | Idempotent upsert of the JSON dataset at start-up keyed by (city, name); the wiping seed never runs against Atlas without `--remote` and typing the name |
| 28 | Why not run Dijkstra on the complete graph of places? | 3 | With straight-line weights the direct edge is always shortest; Dijkstra would return the edge itself. A sparse k-nearest graph (+ MST for connectivity) makes paths meaningful |
| 29 | Why add the MST edges to the k-nearest graph? | 4 | k-nearest can leave clusters disconnected (two neighbourhoods far apart); Prim's MST connects everything with the shortest possible extra edges |
| 30 | Is your route the shortest possible? | 3 | No: it's the open-path TSP, NP-hard. Heuristics + local search; measured optimal in 193/200 random 8-stop days, worst 8.3 %, never worse than the user's order |
| 31 | What do 2-opt and Or-opt do, and why both? | 4 | 2-opt reverses a segment when that removes two crossing edges; Or-opt relocates 1–3 stops. Each escapes local minima the other gets stuck in |
| 32 | Why is the MST tour a 2-approximation? | 5 | The optimal tour minus one edge is a spanning tree, so MST ≤ OPT; walking the tree uses each edge twice (2·MST), and shortcuts never lengthen it under the triangle inequality |
| 33 | Dijkstra's complexity with a binary heap, and why lazy deletion? | 3 | O((V+E) log V). JS has no decrease-key, so push a new entry and skip stale ones when popped; at most E extra entries |
| 34 | Why a min-heap in the scheduler and what's the key? | 3 | Pick the place that can start soonest (travel and opening time included), ties by priority, then closing time. O(log n) pops |
| 35 | How does the scheduler protect must-see places? | 4 | Rescue pass: drop optional places (lowest priority, latest first) one at a time and rerun until the must-see fits; dropped ones are reported as made-room |
| 36 | How do you test a scheduler whose output is hard to predict? | 4 | Property tests: on 200 random days check invariants (no overlap, travel included, hours kept, bookings exact, every place scheduled or explained) instead of exact outputs |
| 37 | Why times as minutes since midnight? | 2 | Only same-day comparisons and additions are needed, in local time; an integer is exact and simple, no time zones |
| 38 | How does prefix search work with binary search? | 3 | Tokens sorted; all with prefix p are contiguous; lowerBound(p) finds the first in O(log T), scan while startsWith(p) |
| 39 | Why both a hash map and sorted arrays? | 3 | Hash: O(1) exact token and category lookups. Sorted: prefixes and ranges, which a hash can't do |
| 40 | How did you handle accents ("sacre" → Sacré-Cœur)? | 2 | NFD normalisation splits letters from accents, strip the combining marks, spell out ligatures (œ → oe), lowercase, punctuation → spaces |
| 41 | Your index build was slow at 50 000 places: why, and the fix? | 4 | Inserting into sorted arrays with splice is O(n) each → O(n²). Bulk build: maps first, sort once, O(n log n): 1.4 s → 152 ms |
| 42 | How much faster is the index than a linear scan, and how did you measure? | 3 | 15× on 200 places, 23× on 50 000 (`npm run bench:search`, warm-up then 200 runs, hrtime) |
| 43 | Settle-up: why heaps, and is it minimal? | 4 | Always pair the biggest debtor with the biggest creditor: ≤ n − 1 payments in O(n log n). The minimum is NP-hard (zero-sum subset partition), so "few", not "fewest" |
| 44 | How do you make the settle-up deterministic? | 2 | Ties in the heap comparator broken by member id, so the same balances always give the same payments |
| 45 | Why does the server recompute the route when an editor applies it? | 2 | The server is the source of truth: a client could send any order (or a malicious one); recomputing costs ~4 ms |
| 46 | Why is the open trip stored normalised (by id) in Redux instead of as the nested JSON the API returns? | 3 | Updating one place is one key, not a search through nested arrays; socket events and REST answers share reducers. Cost: a memoised selector groups places per day |
| 47 | How does the client handle an event that arrives out of order? | 4 | Every document has a `version`; reducers ignore anything older than what they hold. Without it a late "renamed to A" could overwrite a newer "renamed to B" |
| 48 | Walk through an optimistic move. What happens if the server refuses? | 3 | Compute the new fractional position locally (same rule as the server), update Redux, send `POST /places/:id/move`; on success take the server's place; on failure show the error and reload the trip, the source of truth |
| 49 | How did you do drag-and-drop without a library, and keep it accessible? | 3 | HTML5 `draggable` + `dragover`/`drop`; a pure `dropIndex` corrects for the dragged row leaving its slot. ↑/↓ buttons and a "Move to…" select do the same for keyboard and touch, with a live-region announcement |
| 50 | Why parse money from text instead of `parseFloat(x) * 100`? | 2 | `0.29 * 100` is `28.999999999999996`; splitting the string into whole and fraction parts gives exact integers |
| 51 | Why do dates render in UTC on the client? | 3 | A trip date is a calendar day at the destination; `new Date('2027-04-14')` shown in New York's local time is the 13th. Formatting with `timeZone: 'UTC'` shows the stored date everywhere |
| 52 | Where did you use React 19's new hooks? | 2 | `useActionState` + `useFormStatus` for login, register, trip and profile forms (pending state and errors without extra state); `useTransition` so search results render without blocking typing |
| 53 | Why is accepting an invite a transaction? What could go wrong without it? | 3 | Three writes (add member, delete invite, activity row). A crash between them could leave a member whose link still works, or a used invite with nobody added. The test forces a failure after the member is added and finds nothing changed |
| 54 | How do you prove a transaction rolled back? | 4 | A test-only hook throws inside the transaction after the first write; then the test reads the trip (members, version), the invite and the activity log: all unchanged. Then it retries successfully |
| 55 | Two owners demote each other at the same moment. What stops the trip from having no owner? | 5 | The check is in the update's filter (`members: { $elemMatch: { role: 'owner', user: { $ne: target } } }`), so it's atomic per document; the second update matches nothing and returns 409. A read-then-write check would let both pass |
| 56 | Why does the client send `X-Socket-Id` with REST requests? | 3 | So the broadcast skips the tab that made the change (`io.to(room).except(id)`); it already has the server's answer. Worst case of a forged id: one socket in the same room misses one update |
| 57 | How do you make sure a removed member stops receiving updates? | 4 | On `MEMBERS_CHANGED` with role null, the server finds their sockets through the `user:<id>` room and makes them leave the trip room; `trip:join` also re-checks membership in the database every time |
| 58 | What happens to events sent while a client was offline? | 3 | They're lost (Socket.io doesn't queue them). On reconnect the middleware reloads the open trip; versions make the merge safe. Trade-off: one full reload per reconnect |
| 59 | Why keep presence in memory, and what breaks with two server processes? | 5 | One PM2 process (B14): a Map of Maps is fast and simple. With two processes each would know only its own sockets and broadcasts wouldn't reach the other's clients: you'd need the Redis adapter (not allowed) or sticky sessions plus a shared store |
| 60 | Why a Redux middleware for the socket instead of a hook in the trip page? | 3 | The connection outlives pages (sign-in to sign-out), and every message becomes an ordinary action handled by reducers, so it's testable with a fake socket (done) |
| 61 | Why store money as integer minor units? | 1 | Floats can't represent 0.1 exactly; sums drift. Integers add exactly; the currency says how many digits (JPY 0) |
| 62 | ₹100 split three ways: what does each person pay, and why that way? | 2 | 33.34, 33.33, 33.33: floor each share, give the leftover paisa to the first member. Always sums to the total, same answer every time, and the preview shows it before saving |
| 63 | Why keep a balance document per person instead of computing balances from expenses on every read? | 3 | One indexed read instead of re-adding everything; the cost is keeping them in step, which the transaction guarantees. Trade-off: more writes per expense |
| 64 | How do you know the running balances are never wrong? | 4 | A test runs 40 random adds/edits/deletes/payments and after each recounts from the raw expenses and settlements: equal, and the sum is zero. Plus the forced-rollback test |
| 65 | What exactly happens in the database when someone edits an expense? | 4 | In one transaction: re-read it, check the version, compute the old effect negated plus the new effect per person, save the expense, one `bulkWrite` of `$inc` upserts, write the activity line. After commit: broadcast with the new balances |
| 66 | Why can't the trip's currency change once there are expenses? | 2 | Amounts are stored as numbers in the trip's currency; changing the label would silently turn €50 into ₹50. Converting would need exchange rates at each expense's date |
| 67 | Is settle-up's answer the minimum number of payments? | 3 | No: at most n − 1 (greedy with two max-heaps). The true minimum is a subset-sum style, NP-hard problem; the UI says "the fewest we could find" |
| 68 | How do you send reminders without a scheduler library, and never twice? | 4 | A `setTimeout` loop (unref'd, hourly). Before sending, an atomic update adds the reminder's key only if missing (`$ne` in the filter); only the run that changed the document sends. Two runs or a restart can't both win. Tested with two concurrent runs |
| 69 | Why is that "at most once" and not "exactly once"? | 5 | The claim and the email can't be one atomic step (the email is outside the database). Claim-then-send risks a lost email; send-then-claim risks duplicates. For reminders a missed one is better than spam. Exactly-once would need an outbox with delivery receipts |
| 70 | What does the public share link protect, and how? | 3 | 32 random bytes; only the SHA-256 is stored, so a database leak doesn't reveal working links; regenerating kills the old one. The response has no names, ids, emails or money, and is `noindex` |
| 71 | Why put the share token after `#` instead of in the path? | 3 | Browsers never send the fragment to the server, and the page sends it in a POST body, so it can't end up in Nginx, Render or app logs, or in a `Referer` header |
| 72 | The digest says "once per week". Which week, and why does that need care? | 3 | ISO weeks (Monday start, week 1 has the first Thursday) computed by hand in UTC; around New Year a date can belong to the previous year's week 53. Unit-tested at the boundaries |
| 73 | Your tests printed `MongoClientClosedError` but passed. What was it and why did it matter for production? | 4 | Listener work (activity rows) still running after the response when the database closed. The same race would drop rows during a PM2 reload. Fix: track listener promises and `drain()` before disconnecting |
| 74 | How does `useOptimistic` differ from just dispatching a "removed" action and re-adding on failure? | 3 | The optimistic value only exists while the transition runs; afterwards React shows the real state again. No manual undo, no risk of leaving a fake state behind |
| 75 | Why split vendor code into separate chunks if the total size doesn't change? | 3 | Caching: our code changes every deploy, React almost never. Separate files with content hashes mean returning visitors download only what changed |
| 76 | How do you keep a Postman collection from going stale? | 2 | Generate it from code and test it: every request must match a route in the OpenAPI spec, and the spec must match Express's routes |
| 77 | What is on `/ops`, and why basic auth instead of the app's JWT? | 2 | Uptime, database state, memory, sockets, reminder runs, PM2 restarts. It's for one admin with a browser or curl, without an app account; basic auth over HTTPS, constant-time compare, lockout |
| 78 | Walk through a request from the browser to the database in production | 3 | Browser → Render static site → `/api` rewrite → Nginx on EC2 (TLS, headers) → PM2-managed Node on 127.0.0.1:4000 → Express middleware (security headers, auth, validation, role check) → controller → MongoDB Atlas transaction → response; then the event bus broadcasts over Socket.io (browser → Nginx directly) |
| 79 | Why Nginx in front of Node instead of exposing Node on port 443? | 3 | TLS termination and renewal, WebSocket upgrades, body limits and slow-client buffering are Nginx's job; Node runs unprivileged on localhost, and a restart doesn't drop the port |
| 80 | Why one PM2 process and not cluster mode on a 2-vCPU box? | 4 | Presence, the login limiter and reminder timers are in memory, and Socket.io rooms would need a shared adapter (Redis, not allowed) to span processes. One process is enough for the load; scaling would start with a shared store |
| 81 | How do you get HTTPS without buying a domain? | 2 | sslip.io maps `13-201-4-9.sslip.io` to that IP with no DNS setup; certbot's Nginx plugin gets a Let's Encrypt certificate and renews it on a timer |
| 82 | How do secrets reach the server? | 2 | Typed on the server into `.env` with `read -s` (not echoed, not in history), file mode 600, never in git or chat; the config refuses to start if one is missing |
| 83 | What does `trust proxy` do, and why is it hard to get right here? | 5 | It tells Express how many `X-Forwarded-For` entries to trust when computing `req.ip`. REST passes two proxies (Render, Nginx), sockets one; too few and every user looks like Render (shared rate limit), too many and a direct caller can spoof its IP. Measured at deploy and documented |
