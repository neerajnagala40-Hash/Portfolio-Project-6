# Interview Guide: TripWeave (Portfolio Project 6, capstone)

> The code shows **what** exists. This guide records **why**, what was left out, and the trade-offs, so every decision can be explained in an interview.
> Written **alongside** the code, phase by phase (11 sections from `../Project Interview Guide Checklist for every project.pdf`).

**Progress:** Phase 0 ✅ 2026-12-20 · Phase 1 ✅ 2026-12-20

> ### ⏰ Before an interview
> *(Filled in at deploy: wake the Render site, check the EC2 API's `/healthz`, log in once as the demo owner, keep a second window ready as the demo editor.)*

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
**Collections so far (Phase 1):**
| Collection | Key fields | Indexes / why |
|---|---|---|
| `users` | name, email, password (bcrypt hash, `select: false`), avatar `{ fileId, contentType, updatedAt }` | unique `email`: the database, not only the code, refuses a second account |
| `refreshtokens` | user, tokenHash (SHA-256), family, expiresAt, usedAt, revokedAt | unique `tokenHash`; TTL on `expiresAt` (MongoDB deletes expired rows itself) |
| `avatars.files` / `avatars.chunks` | GridFS | the picture's bytes live in the database, so replacing the EC2 instance loses nothing |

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

## 5. Technical decisions
| Decision | Why | Trade-off |
|---|---|---|
| Reuse Project 5's auth, config, errors, logger (B-Q4) | Proven and tested; the new learning here is algorithms, transactions, money and EC2 | Credited here; adapted, not copied blindly (names, proxy count, replica-set check) |
| Access JWT (15 min, in memory) + refresh token (random, hashed, httpOnly cookie, rotated) | Stateless checks on every request and socket handshake; revocable sessions | A deleted user keeps access for up to 15 minutes |
| Refresh-token families + reuse detection (10 s grace for two tabs) | A stolen, already-used token revokes the whole login | Thief and user both have to log in again |
| `X-TripWeave-Client` header on cookie routes | CSRF defence in depth without csurf: forms can't send custom headers | Every client must send it |
| `trust proxy = 1` in production | On EC2 exactly one proxy (Nginx) sits in front; correct `req.ip` and `req.secure` | Render fallback must set 3 (documented in `.env.example`) |
| Replica-set check at start-up | Fail fast with instructions instead of failing at the first invite | One extra `hello` command at start-up |
| Avatars in GridFS, type checked by magic bytes, PNG/JPEG/WebP only | Survives instance replacement; the uploader can't lie about the type; no SVG (can carry script) | No server-side resizing (no image library): the client shrinks with `<canvas>` |
| Avatar URL is public with `?v=<updatedAt>` | `<img src>` can't send a token; a new picture gets a new URL, so a 1-year `immutable` cache is safe | Anyone who knows a user id can see that user's picture (ids are only shown to fellow members) |
| Changing password revokes every refresh token, then signs this browser in again | The usual reason to change a password is a suspected stolen session | Other devices must log in again |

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
*(Phase 3: for each algorithm: problem, why this algorithm, worked example, time/space complexity, what it doesn't guarantee, how it's tested. Route optimiser: sparse graph + Dijkstra + greedy + 2-opt, TSP is NP-hard. Settle-up: at most n−1 payments, minimum is NP-hard.)*

Used so far: **hashing** for tokens (SHA-256 of a 32-byte random token: a stable lookup key, unlike bcrypt's salted hashes; a slow hash adds nothing when the input has 256 bits of randomness) and a **Map with insertion order** in the attempt limiter (evicts the oldest key first when full: O(1) per operation).

## 8. Security, testing and deployment
**Security (Phase 1):** bcrypt (cost 12; 4 in tests), dummy-hash comparison so unknown emails take as long as wrong passwords; login lockout; every text field `isString()` first (no `{ "$gt": "" }` NoSQL injection); `matchedData` only (no mass assignment); pinned JWT algorithm (a `none` token is refused, tested); secrets redacted from every log line; strict API CSP (`default-src 'none'`); 100 kB JSON limit; CORS allow-list.

**Testing:** `npm test` = unit + integration against `tripweave-test` on the local replica set. The config refuses any test database that isn't local and ending in `-test`, so tests can never touch Atlas. Phase 1: 43 tests (config, replica-set detection, file types, attempt limiter, auth incl. token theft and two-tab race, profile and avatars incl. disguised SVG and 1 MB limit, docs ↔ routes, transaction commit/rollback/isolation).

**Deployment:** Phase 8.

## 9. Known limitations and scaling
- Login-attempt counters are in memory: they reset on restart and aren't shared between processes. Fine for one PM2 process (B14); several would need a shared store (Redis).
- Access tokens can't be revoked before they expire (15 min).

## 10. Challenges and fixes
| # | Problem | Cause | Fix |
|---|---|---|---|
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
