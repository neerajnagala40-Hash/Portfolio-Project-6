# Testing TripWeave

Everything runs on Node's own test runner (`node:test` + `node:assert`): no Jest, Mocha or supertest (not course tools). Integration tests start the real app on a random port and send real HTTP requests with `fetch`, against the **local** replica set database `tripweave-test`. The config refuses any test database that isn't local and named `*-test`, so tests can never touch Atlas.

```bash
cd server && npm test          # unit + integration (needs local MongoDB replica set rs0)
cd server && npm run test:unit # pure logic only
cd client && npm test          # client logic
```

## Server: unit tests (`server/tests/unit`, no database)
| File | What it proves |
|---|---|
| `route-optimizer.test.js` | Visits every place once; never longer than the user's order; within 15 % of the brute-force optimum on 30 random days (worst seen while tuning: 8.3 %); deterministic |
| `scheduler.test.js` | No overlaps, opening hours respected, bookings kept, must-sees rescued, reasons for what didn't fit |
| `place-search.test.js` | Prefix/word/category matches, accents and case ignored, ranking, bulk build |
| `settle-up.test.js` | Worked example; 300 random groups reach zero in ≤ n − 1 whole-number payments |
| `splits.test.js` | Equal/shares/exact; 2,000 random cases always sum to the total, nobody with 0 shares pays; balance deltas |
| `reminders.test.js` | ISO weeks across year boundaries; the 1–3 day window; digest grouping; email text and escaping |
| `permissions.test.js`, `positions.test.js`, `dates-and-times.test.js`, `heap-and-geo.test.js` | Role table, fractional positions + renumbering, UTC date arithmetic across DST, heap and haversine |
| `config.test.js`, `database.test.js`, `file-types.test.js`, `attempt-limiter.test.js` | Start-up validation, replica-set detection, magic-byte file checks, login lockout |
| `places-data.test.js` | The 200-place dataset is valid (coordinates, hours, categories) |
| `presence-and-email.test.js` | Presence Map of Maps; invite email escaping |
| `postman.test.js` | Every Postman request hits a documented route, has tests, uses no arrow functions; the JSON file is up to date |

## Server: integration tests (`server/tests/integration`, real HTTP + MongoDB)
| File | What it proves |
|---|---|
| `auth.test.js`, `profile.test.js` | Register/login, refresh rotation and theft detection, CSRF header, password change, avatars (type by magic bytes, 1 MB) |
| `transaction.test.js` | Commit, rollback, isolation of uncommitted writes |
| `trips.test.js`, `places.test.js` | Roles (404 strangers, 403 wrong role), days follow dates, moves, version conflicts, cascade delete |
| `planning.test.js` | Route preview/apply, schedule and search endpoints |
| `collab.test.js` | Invites (hashed, preview, accept in a transaction with forced rollback, member-limit race), roles, last-owner race, activity paging |
| `sockets.test.js` | Two real Socket.io clients: auth, rooms, sender skipped, presence per day, removed member kicked |
| `money.test.js` | Splits through the API, **forced rollback half-way through an expense**, edit with version check, settle-up to zero, **40 random operations: running balances = recount, sum zero**, currency lock, leave guard |
| `share-and-reminders.test.js` | Share link (owner only, hashed, no personal data leaks, regenerate/off); reminders (window, idempotent, concurrent runs send once, demo addresses skipped, weekly digest) |
| `ops.test.js` | `/ops` off without credentials, basic auth, lockout, status contents |
| `docs.test.js` | The OpenAPI spec lists exactly the routes Express has |
| `catalog-and-seed.test.js` | Catalogue sync; the seed logs in and its balances sum to zero |

## Client (`client/tests`)
Reducers and selectors (itinerary, collaboration, money with live events and stale versions), the socket middleware with a fake socket, form logic (place form, expense form, split preview with the server's examples), money parsing and date formatting, navigation helpers, the session hint, **every colour pair against WCAG AA**, and the Gulp image output.

## Postman
`server/docs/postman/TripWeave.postman_collection.json` (regenerate with `npm run postman`). Import it, run `npm run seed -- --yes` and `npm run dev`, then run the folders in order with the Collection Runner: Auth → Trips and itinerary → Planning → Money → Sharing and people → Clean-up. Each request has tests; ids are stored in collection variables as you go.

## Manual checks (done in Chrome on localhost, under the production CSP via `npm run preview`)
- Owner and editor in two tabs: presence per day, live moves, activity lines, removing a member closes their view.
- Money tab: seeded balances checked by hand (owner owed €154.04), recording a suggested payment, adding a shares expense with the live preview, optimistic delete.
- Public share page: no names, emails or money; `noindex` meta.
- Keyboard only: tabs with arrow keys, dialogs (focus trapped, Escape closes), ↑/↓ and "Move to…" instead of dragging.
- Widths 360 / 768 / 1024 / 1440 px: no horizontal overflow (narrow widths checked in iframes on the dev server, because the preview's CSP forbids framing).
- No console errors.

Lighthouse runs on the live site after deploy (Phase 8).
