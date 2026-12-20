# Instructions for Claude Code (Portfolio Project 6: TripWeave, the capstone)

**At the start of every session, read `PROGRESS.md`, then `PROJECT_SPEC.md`.** PROGRESS has the current phase, every decision, the open questions and what's next. PROJECT_SPEC has the full specification: the owner's original brief (Part A) plus the agreed changes (Part B), which win where they differ. Update PROGRESS at the end of every phase and whenever a decision is made.

**First session in this folder:** the 5 planning questions are answered (PROGRESS → decisions). Start right away: replica-set setup, then Phases 1–8 without stopping. Before Phase 1 the local MongoDB must run as a replica set (PROJECT_SPEC B2): guide the owner through it if needed.

**If the owner mentions an interview** (or showing a project to a recruiter), remind them first: Render's free sites sleep after 15 minutes, so open each live site a few minutes ahead to wake it (TaskSync: https://tasksync-api-t1i8.onrender.com/healthz, then https://tasksync-scd4.onrender.com; the same for Projects 1–4). The EC2 API of this project doesn't sleep, but its Render front end does. Each project's INTERVIEW_GUIDE has a "Before an interview" box.

## Project rules (set by the owner, apply to every phase)
1. **Course tech only** (source: `../Coding Ninjas - What I Learned.pdf`). About 5–10% flexibility. If anything outside it seems needed, **stop and ask first**.
   - **Frontend:** React 19, ReactDOM, JSX, Vite, hooks (incl. useMemo, useCallback, React.memo, lazy, useReducer, useContext, useRef), React 19 features (useActionState, useOptimistic, useFormStatus), react-router-dom, Redux, react-redux, Redux Toolkit, Redux middleware, Context API, styled-components, classnames, Axios.
   - **Backend:** Node.js, npm, nodemon, ES modules, core modules (fs, path, http, events, readline), Express, express-validator, Multer, jsonwebtoken, bcrypt, cors, cookie-parser, express-basic-auth, Winston, custom error classes, swagger-ui-express, dotenv, Nodemailer, Socket.io (server and client), MongoDB (incl. replica sets and transactions), the MongoDB Node driver, Mongoose, Atlas.
   - **Tools and deploy:** Node's test runner (`node:test`, `node:assert`), Postman, Git/GitHub, Gulp (gulp-imagemin), Render, **AWS EC2 (Ubuntu, SSH), Nginx, PM2**.
   - **Algorithms (course DSA, written in JavaScript):** graphs, Dijkstra, Prim/Kruskal, BFS/DFS, heaps and priority queues, hashing, binary search, sorting, recursion; always with time/space complexity in the guide.
   - **Not allowed:** TypeScript, Next.js or any other framework, SQL databases, Redis (including the Socket.io Redis adapter), Docker, microservices, Firebase, GraphQL, a Python service, maps libraries, helmet, express-rate-limit, csurf, swagger-jsdoc, node-cron or any scheduler library, drag-and-drop libraries, UI kits (MUI, Chakra, Tailwind…), test libraries (Jest, Vitest, Mocha, Chai, supertest, React Testing Library, mongodb-memory-server…), lodash, image-processing libraries (sharp…), date/timezone libraries (moment, date-fns, luxon), Cloudinary/S3, GitHub Pages.
   - **Approved exception:** certbot / Let's Encrypt with a free sslip.io hostname, for HTTPS on EC2 (PROJECT_SPEC B-Q3).
   - When a course tool and a new tool both fit, **use the course tool**.
   - **Apply the course fully** (owner, Project 4): "whatever we learned in the course should be applied to the project." Where a course skill fits naturally, use it (see PROJECT_SPEC Part B §3).
2. **Function declarations**, not arrow functions, everywhere: React components, hooks' callbacks, event handlers, reducers, thunks, route handlers, middleware, controllers, Mongoose hooks, array callbacks, comparators. `function DayCard({ day }) {…}`, `places.filter(function isOpen(place) { return place.open; })`, `useEffect(function subscribe() {…}, [tripId])`. Class methods are fine.
3. **Explain after each phase** in plain, non-technical words: what was built, why, and one thing the owner can change to understand it.
4. **Comment decisions in code**: a short "why" wherever a design choice is made.
5. **INTERVIEW_GUIDE.md is written alongside the code**: the 11 sections from `../Project Interview Guide Checklist for every project.pdf`, adapted to this project. Log real problems in §10 as they happen. Add every genuinely relevant question to §11 (at least 40–50 for the capstone) and rate each one's complexity out of 5:
   - 1: recall
   - 2: explain a choice
   - 3: how it works, plus a trade-off
   - 4: deeper mechanics or a debugging story
   - 5: design under constraints or scaling
   Every algorithm gets: the problem, why this algorithm, a worked example, time and space complexity, what it doesn't guarantee, and how it's tested.
6. **README.md is for recruiters**: what it does, tech stack, screenshots, live link, demo logins, architecture diagram (text), how to run.
7. **Commit after every working phase** with a clear message. **Push policy (owner, same as Projects 4–5):** all phases are built and committed locally; nothing is pushed until the owner has reviewed and tested the project. Then the public repo `Portfolio-Project-6` is created and pushed, the API is deployed on EC2 and the site on Render, and the checkpoint branch `v1-live` is created.
8. **Autonomy:** complete the build phases without stopping. Ask only when the owner is genuinely needed (a decision outside the spec, an account or login, a cost, a push). Atlas, Brevo and Render accounts exist from Projects 4–5; **AWS is new** (PROJECT_SPEC B-Q2) and only needed at Phase 8.

## Fixed decisions (don't revisit without asking)
- One repo, two apps: `server/` (Express MVC REST API + Socket.io) and `client/` (React + Vite). API on AWS EC2 (Nginx → PM2 → Node, one process), site on Render as a static site.
- REST for commands, Socket.io for broadcasting changes after the database commit. The server is the source of truth.
- Permissions are enforced **on the server** (a role Map per trip); the UI only hides what the role can't do.
- Multi-document writes (invite acceptance, expenses, settlements, trip deletion) run in **MongoDB transactions**; that needs a replica set locally too.
- Money is stored in integer minor units, never floats.
- Development and tests use the **local** MongoDB replica set (`tripweave-dev`, `tripweave-test`); production uses Atlas. Tests never touch production.
- Secrets only in `.env` files (never committed); `.env.example` documents every variable. The config module validates them at start-up. On EC2 the `.env` file is created on the server by the owner (chmod 600), never copied through chat.
- Pure logic (algorithms, money splitting, permissions, positions, query building, reminder selection, Redux reducers/selectors) has no Express, Mongoose, DOM or network calls, so `node:test` can test it directly.
- Never log passwords, tokens, cookies or uploaded file contents.
- Git identity: "Neeraj Nagala" with the GitHub noreply email (`285276624+neerajnagala40-Hash@users.noreply.github.com`), set locally in this repo; never the personal email.

## Lessons carried over from Projects 1–5
- Check every colour against every background it sits on (WCAG AA 4.5:1 text, 3:1 borders/graphics). One visible focus style. Test at 360 / 768 / 1024 / 1440 px and keyboard-only. Run Lighthouse on the live site (PageSpeed Insights in the browser works when the API quota is used up). P1 and P5 reached 100 in all four categories.
- External services fail (database, email, socket): every call needs a timeout, clear errors and logging; the app must start and say what's wrong rather than hang.
- Before deploying, rehearse the build from a **fresh clone** (only committed files exist there). Keep test screenshots out of the repo; README screenshots go in `docs/screenshots/`.
- Serve a Content Security Policy and check every page under it before deploying (styled-components needs `style-src 'unsafe-inline'`). Keep the CSP, the `/api` rewrite and the socket URL consistent with a test (P5's `render-config.test.js`).
- **Test the deployed configuration too.** P4: count the proxies in front of the app (`trust proxy`) and never email seeded demo addresses. P5: Render adds a random suffix to service names (`tasksync-scd4`), so real addresses are only known after the first deploy; changing `render.yaml` doesn't overwrite an env var that already exists on a service (change it in the dashboard).
- P5: a page load that calls `/auth/refresh` for a never-logged-in visitor logs a red 401 in the console (Lighthouse −4). Use the localStorage "has session" flag (no token in it) from the start. Ship source maps (the code is public anyway).
- Screenshots shared in chat can leak secrets: passwords are typed with `read -s`, never pasted into chat. The same for SSH keys (`.pem` files): never shared, `chmod 400`, kept out of the repo.
- When a check needs a password on a public site, do it on `localhost` instead (Claude only types test passwords on localhost).

## Commands
- `npm run dev` (in `server/`, API on :4000; `client/` from Phase 4): dev servers
- `npm test` (server): all tests (needs the local MongoDB replica set `rs0`); `npm run test:unit`: pure-logic tests only
- `npm run seed`: demo data in `tripweave-dev` (from Phase 2)
- `npm start` (server): production start (PM2 on EC2); `npm run build` (client): production build
