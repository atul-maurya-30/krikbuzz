# AGENTS.md — Krikbuzz Live (India AI Open · Round 2)

## 1. Mission & Source of Truth
- Build **Krikbuzz Live**, a mobile-first real-time cricket match centre with AI.
- Single source of truth: `krikbuzz-live-problem-statement.md`.
- Track: **Full Stack Developer · Build (Solo)**.
- Deadline: **Sun 27 Dec, 11:59 PM IST**. Live link must stay online until **31 Jan**.
- Scoring: **50% Live Project + 50% 20-min AI Walkthrough** (100 core points + up to 30 bonus).

## 1a. Mandatory Pre-Edit Problem-Statement Gate
Before adding, keeping, or changing any feature, UI control, endpoint, env var, or dependency:
1. Map the change to an exact requirement in `krikbuzz-live-problem-statement.md` (**Contract**, **M1–M7**, **G1–G2**, **Bonus**, or **Walkthrough / Submission**).
2. If it does **not** serve one of those items (or directly fix a bug, security flaw, or performance bottleneck affecting them), **do not add it** — ask first or delete it.
3. Before calling any milestone done, check the **Pre-Submission & Live-Link Gate**: exact contract intact, zero leaked secrets in repo/history, honest feature status in `README.md`, and a clear walkthrough explanation for every changed file.

## 2. Tech Stack & Simplicity Budget
- **Runtime:** Node.js (ESM), Express, `ws`.
- **Frontend:** React + Vite (Vite is strictly dev/build tooling; `client/dist` is served statically by Express in production — zero Vite runs in prod).
- **Database:** MongoDB Atlas (`mongodb` official driver via `MONGODB_URI`, M0 free tier stays online past 31 Jan) + built-in `node:sqlite` (`krikbuzz.db`) zero-config fallback on `localhost` when `MONGODB_URI` is empty or placeholder.
- **Scaling (G1):** Redis Pub/Sub (`redis`) across 2+ WS instances (graceful single-instance fallback when `REDIS_URL` is omitted).
- **AI:** Groq (`qwen/qwen3.8-27b` default via `GROQ_API_KEY`) with dedicated task model pools, plus Gemini (`GEMINI_API_KEY`) failover and grounded deterministic fallbacks.
- **Walkthrough Readability:** Keep modules focused (`< ~250` lines each), no unnecessary abstractions or frameworks. Every line must be easy to explain in a 20-minute AI walkthrough.
- **Stack-Native Simplicity (Anti-Overcoding Rule):** Use each tool in the stack for what it was designed to do instead of writing unbounded boilerplate or layered workarounds to solve one problem:
  - Prefer the smallest idiomatic solution in Node.js (non-blocking I/O, single `JSON.stringify` per broadcast), Express (middleware/validation at route boundary), `ws` (native ping/pong + `close` cleanup), MongoDB (`$inc`, unique indexes, targeted queries), and React 19 (minimal `useState`, no side effects inside `useMemo`, no redundant `useRef` mirrors or extra coordination booleans).
  - Never fetch entire collections (e.g., `since=0`) when a targeted query (`since=<firstMissingSeq - 1>`) or tiny TTL cache works.
  - Keep **fan-facing UI** strictly for users: no raw `#seq` IDs, REST route paths, HTTP status-code test hints, or manual disconnect dev widgets in fan views.
  - **Delete, don't accumulate:** Immediately remove superseded components, dead CSS classes, unused helpers, and write-only `localStorage` keys instead of leaving them behind.

## 3. Deployment & Runtime Constraints
- **Local Dev:** Unified server at `http://localhost:3000` (API + WS + built UI); Vite dev server at `http://localhost:5173` proxies `/api` and `/ws` to `:3000`.
- **Production Target:** **Render Web Service** (single origin serving UI, `/api/*`, and `/ws`) — live at `https://krikbuzz-by-dev-atul.onrender.com/`.
- **Vercel Hard Rule:** Never deploy `/ws` or the background ball simulator to Vercel Serverless Functions.
- **DB Expiry Rule:** Do NOT use Render's 30-day free PostgreSQL for the live link (21 Dec → 31 Jan is 41 days). Use **MongoDB Atlas** (`MONGODB_URI`).
- **Always-Live `demo` Match:** Emits 1 ball with ICC-scaled variable pacing (`2400–2950ms`, `SIMULATOR_INTERVAL_MS=2950`, ≤ 3s requirement), `20` overs/innings (`DEMO_OVERS_PER_INNINGS=20`), retaining `10` recent cycles (`BALL_RETENTION_CYCLES=10`), looping forever across incrementing `cycle` numbers.
- **Incognito Ready:** Fresh incognito visit must show the live `demo` match immediately without login or manual setup.
- **Multi-Instance Simulator Safety:** Set `ENABLE_SIMULATOR=true` on **one** primary instance only and `ENABLE_SIMULATOR=false` on replicas when scaling to 2 instances with Redis Pub/Sub.

## 4. Immutable API & WebSocket Contract
Never rename, remove, or break these paths, payloads, or status codes:
- `GET /api/health` → `200 { "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` → `201 { "token": "...", "user": { id, email, name, role } }` (`400`, `409`)
- `POST /api/auth/login` `{ email, password }` → `200 { "token": "...", "user": { id, email, name, role } }` (`400`, `401`)
- `GET /api/matches` → `200 { "matches": [...] }` (must include `demo`)
- `GET /api/matches/:id/balls?since=<seq>` → `200 { "balls": [...] }` (ordered `seq > since`)
- `WS /ws?matchId=<id>&since=<seq>` → JSON messages with `"type": "ball"` and strictly increasing integer `"seq"`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`bucket` ∈ `"0-5"`, `"6-10"`, `"11+"`) → `201` (`400`, `401`, `404`, `409` locked/duplicate)
- `GET /api/matches/:id/leaderboard` → `200 { "leaderboard": [...] }`
- `POST /api/matches/:id/chat` `{ text }` → `201 { "message": {...} }` (`400`, `401`, `404`, **`422`** abusive, **`429`** > 5 msgs / 10s)
- `POST /api/matches/:id/ask` `{ question }` → `200 { "answer": "..." }` (`400`, `404`)
- `POST /api/matches/:id/simulate` → **Admin only** `200 { status, ... }` (`401`, **`403`** for `fan`, `404`)

## 5. Data Model & Integrity Invariants
- `matches` tracks `last_seq` (atomic monotonic counter) and `current_cycle` (never resets `seq` to 1 on match loop).
- `balls`: `UNIQUE(match_id, seq)`; tagged with `cycle`. Scoreboard computes strictly from the active `cycle`.
- `predictions`: `UNIQUE(match_id, cycle, user_id, innings, over_num)`.
- `innings_summaries`: `UNIQUE(match_id, cycle, innings)`.
- No raw query operator injection or unvalidated input interpolation. Never return `password_hash`.

## 6. Cricket Domain Rules (`server/cricket.js`)
- Single source of truth for scoreboard math, buckets, and prediction scoring.
- **Wide** (`extraType: 'wide'`): `isLegal: false`, `+extras` to team & bowler, does **not** increment batsman balls faced or legal overs.
- **No-ball** (`extraType: 'noball'`): `isLegal: false`, `+runs` to batsman, `+runs+extras` to team & bowler, increments batsman balls faced, does **not** increment legal overs.
- `overs = floor(legalBalls / 6) + '.' + (legalBalls % 6)`; `runRate = legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : '0.00'`.
- Prediction lock: Over `N` locks once *any* delivery (legal or extra) exists in `(cycle, innings, N)`.
- Prediction scoring: `0-5`, `6-10`, `11+` (`10` exact, `3` adjacent, `0` opposite), scored once on the 6th legal ball using `SUM(runs + extras)` across all deliveries in that over.

## 7. Realtime & Replay Rules (M3 + G1)
- Two-phase WS replay in `server/wsHub.js`: register client with `replayDone = false`, `lastSentSeq = sinceSeq`, `pending = []`. Live balls arriving during async DB replay enter `pending`. After DB replay finishes, flush `pending` skipping `seq <= lastSentSeq`, then set `replayDone = true`.
- `seq` is strictly monotonic **forever** across `demo` cycles.
- Broadcast ball **immediately** before generating async AI commentary.
- `30s` WebSocket ping/pong heartbeat to clean up dead sockets.
- Redis Pub/Sub (`krikbuzz:broadcast`) ignores `origin === INSTANCE_ID`.

## 8. Chat Rate Limit & AI Guardrails (M5 + M6 + G2)
- Rate limit: 5 messages / 10s sliding window per `userId` → HTTP `429`.
- Moderation: fast normalized local profanity blocklist (`0ms`), then LLM `ALLOW`/`BLOCK` (`3000ms` timeout) → HTTP `422`.
- Ball commentary (M6a): fire-and-forget after WS ball broadcast, ball JSON only, `4000ms` timeout, deterministic fallback.
- Ask the Match (M6b): DB-computed `computeScoreboard` JSON context only, strict anti-hallucination & prompt-injection defense system prompt, explicit refusal for unanswerable questions (`8000ms` timeout).
- Innings summary (G2): 3 concise bullet highlights generated asynchronously on innings end from verified summary stats.
- All LLM responses strip any `<think>...</think>` blocks.

## 9. `kb-` Naming & CSS Rules
- Every custom CSS class MUST start with `.kb-` (BEM: `.kb-<block>`, `.kb-<block>__<element>`, `.kb-<block>--<modifier>`).
- Every CSS custom property MUST start with `--kb-`.
- Every `@keyframes` name MUST start with `kb-`.
- React components use `Kb*` prefix (`KbTopbar.jsx`, `KbScoreboard.jsx`, etc.); `localStorage` keys use `kb_*` (`kb_token`, `kb_user`, `kb_offline_demo`).
- Only minimal base reset (`*, *::before, *::after`, `html`, `body`, `button, input, select`) may be unprefixed.
- Mobile-first (`360px+` base, `640px`, `960px`), WCAG AA contrast, `44px` min touch targets, `:focus-visible` ring, `prefers-reduced-motion: reduce`, ARIA live regions, loading/empty/error states.
- Verified automatically via `npm run lint:css`.

## 10. Security & Privacy Rules
- `bcryptjs` password hashing (cost `10`). Public signup **always** assigns `role: 'fan'`.
- Fail fast on startup in `NODE_ENV=production` if `JWT_SECRET` is missing.
- Never trust client-supplied `role`, `userId`, `seq`, `points`, or `scored`.
- Never commit `.env`, `*.db`, real API keys, or tokens. Keep `.env.example` secret-free.
- No `dangerouslySetInnerHTML`, `innerHTML`, or `eval`.

## 11. Testing & Verification Gates
Before claiming any milestone complete:
- `npm run lint:css` passes with 0 unprefixed violations.
- `npm run build` succeeds cleanly.
- `npm test` passes (`cricket.test.js`, `contract.test.js`, `replay.test.js`).
- `node tests/load.ws.js ws://localhost:3000` confirms 50 concurrent clients receive live balls in `< 1000ms`.

## 12. Git, Docs & AI Walkthrough Hygiene
- Public GitHub repo created after 21 Dec, 12:00 AM with conventional commits spread across all 5 days.
- Keep `README.md` (setup, `.env.example`, test logins, honest feature status, AI usage log) and `ARCHITECTURE.md` (diagram, data model, trade-offs, 3 walkthrough answers) up to date.
