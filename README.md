# Krikbuzz Live

Krikbuzz Live is a mobile-first real-time cricket match centre built for India AI Open Round 2 (Full Stack Developer, Build track, solo). Fresh incognito visits open straight onto the live `demo` match without login or manual setup.

Live link: https://krikbuzz-by-dev-atul.onrender.com/
Architecture notes: [ARCHITECTURE.md](ARCHITECTURE.md)

## What the app does

The server runs a continuous ball simulator for match `demo` (20 overs per innings, looping forever across incrementing `cycle` numbers while `seq` keeps rising monotonically). Every ball is written to storage atomically before it is broadcast over WebSocket, so the scoreboard, full batting and bowling scorecard, predictions, and Q&A all stay tied to the same delivery history.

Ball pacing uses ICC-scaled variable timing between `2400` and `2950` ms (`realisticPace: false` by default in `server/config.js`), meeting the problem statement's ≤3 second simulator cadence while still giving boundaries, wickets, and over breaks slightly longer pauses than routine deliveries.

On desktop, `Commentary`, `Scorecard`, and `News` sit in the sticky emerald header. The Fan Chat/Leaderboard card sticks independently in the right rail while the page scrolls. The `World Live` strip appears only when live matches are available and sticks below the header on desktop. On mobile, a fixed bottom bar switches between `Live`, `Predict`, `Chat`, and `News`; the score timeline shows the current over, while desktop shows the last 10 deliveries.

Light mode is the default. Fans can switch to dark mode from the header; the choice is saved under `kb_theme` and restored before the first paint. Surface, border, and text colors transition over 250 ms, with reduced-motion preferences honored.

- Commentary shows the latest 40 deliveries with non-blocking, one-sentence AI commentary requested for every ball, a 3-bullet innings summary when an innings ends (retaining the previous match summary across resets until the next innings completes), and a Recent Matches list of the last 5 completed matches from stored summaries.
- Scorecard builds full batting cards, dismissal status, extras, totals, and bowling figures directly from the match ball stream, followed by both teams' Playing XI squads (India and Australia).
- Predictions lets signed-in fans pick `0-5`, `6-10`, or `11+` runs for the next over. An over locks as soon as any ball in it exists, duplicate picks return `409`, and completed overs auto-score (`10` exact, `3` adjacent, `0` opposite).
- Fan Chat broadcasts messages in real time with a 5-message per 10-second sliding rate limit (`429`) and local plus LLM abuse moderation (`422`).
- Ask the Match answers questions using only the database-computed scoreboard JSON (`POST /api/matches/:id/ask`), refuses questions the recorded data cannot answer, strips any `<think>` blocks, and supports browser voice input through the Web Speech API.
- Leaderboard displays all-time rankings (`Rank`, `Fan`, `Exact Hits`, `Points`), updated over WebSocket after each scored over.
- News displays real cricket headlines fetched legally from official public RSS feeds (`GET /api/news`, BBC Sport Cricket primary with ESPNcricinfo failover, cached 15 minutes).
- World Live displays cached real cricket match scores and completed innings scorecards from the configured data API without exposing a provider key in the browser. Its strip is hidden when no live match is available. The required demo scoreboard remains on its own sequenced simulator stream.

Boundaries (`4` and `6`) and wickets trigger a compact inline CSS and SVG animation inside the scoreboard header (skipped on initial page replay and disabled under `prefers-reduced-motion`).

## Tech stack

The backend uses Node.js (ESM), Express `4.21.2`, `ws` `8.18.0`, `bcryptjs` `2.4.3`, `jsonwebtoken` `9.0.2`, `cors` `2.8.5`, `dotenv` `16.4.7`, `mongodb` `7.10.1`, and `redis` `4.7.0`. The frontend uses React `19.0.0`, `react-dom` `19.0.0`, `lucide-react` `0.468.0`, and plain CSS with a strict `kb-` prefix enforced by `scripts/lint-css.js`. Vite `6.4.6` builds `client/dist`, which Express serves statically in production. Production data lives in MongoDB Atlas (`MONGODB_URI`, M0 stays active past 31 Jan). When `MONGODB_URI` is empty or holds a placeholder, `server/db.js` lazily imports `node:sqlite` as a zero-config local fallback.

AI calls go to Groq using dedicated per-task model pools (`qwen/qwen3.8-27b` for Ask, `openai/gpt-oss-20b` for every-ball commentary, `openai/gpt-oss-safeguard-20b` for moderation, and `openai/gpt-oss-120b` for innings summaries) with failover to Gemini (`gemini-3.5-flash-lite`) and grounded deterministic fallbacks. Commentary attempts one Groq request per delivery, with Gemini called only when Groq fails or is cooling down; provider quotas are controlled by the configured accounts. HTTP `429` responses honor `retry-after` or exhausted daily request headers rather than repeatedly retrying a limited provider.

## API and WebSocket contract

- `GET /api/health` returns `200 { "status": "ok" }`.
- `POST /api/auth/signup` accepts `{ email, password, name }`, always assigns role `fan`, and returns `201 { token, user }` (`400`, `409`).
- `POST /api/auth/login` accepts `{ email, password }` and returns `200 { token, user }` (`400`, `401`).
- `GET /api/matches` returns `{ matches }` including `demo` and `simulatorRunning`.
- `GET /api/matches/:id/balls?since=<seq>` returns ordered balls after `seq` (`MAX_REPLAY_BALLS=300` cap on `since=0`).
- `WS /ws?matchId=<id>&since=<seq>` replays missed balls in ascending `seq` order (up to 5 paginated batches when `since > 0`) while buffering live arrivals so reconnects produce zero gaps or duplicates, closing unknown match IDs with code `4404`.
- `POST /api/matches/:id/predictions` accepts `{ innings, over, bucket }` and returns `201` (`400`, `401`, `404`, `409` locked or duplicate).
- `GET /api/matches/:id/leaderboard` returns `{ leaderboard }`.
- `POST /api/matches/:id/chat` accepts `{ text }` and returns `201 { message }` (`400`, `401`, `404`, `422` abusive, `429` rate limited).
- `POST /api/matches/:id/ask` accepts `{ question }` and returns `200 { answer }` (`400`, `404`, `429`).
- `POST /api/matches/:id/simulate` is admin only and returns `200` (`400`, `401`, `403` for `fan`, `404`).
- `GET /api/live/matches` returns cached external match summaries; `GET /api/live/matches/:matchId` returns cached match state and a completed scorecard when available. `GET /api/live/health` exposes server-side quota and polling state. When `/api/live/matches` is empty or unavailable, the client automatically falls back to `GET /api/live-scores` (zero-key official ESPNcricinfo RSS).

## Local setup

```bash
npm install
npm --prefix client install --include=dev
cp .env.example .env
npm run dev
```

`npm run dev` runs Express and WebSocket on `http://localhost:3000` and the Vite dev server on `http://localhost:5173` (proxying `/api` and `/ws`). To serve the production build from one port instead:

```bash
npm run build
npm start
```

On Render, the Build Command must be `npm install && npm --prefix client install --include=dev && npm run build` so Vite installs even when `NODE_ENV=production` is set.

## Test logins

| Role | Email | Password |
| :--- | :--- | :--- |
| Fan | `fan@krikbuzz.live` | `Fan@123` |
| Admin | `admin@krikbuzz.live` | `Admin@123` |

In the auth modal, Continue as Guest signs into the `fan` account. Admin login stays strictly behind the normal email and password form.

## Environment variables ([`.env.example`](.env.example))

Only secrets and deployment flags live in `.env`. Match length (`20` overs), variable pacing (`2400` to `2950` ms), cycle retention (`10`), replay batch size (`300`), and AI model pools/quotas are hardcoded in `server/config.js` so stale host env vars cannot override them.

- `PORT` sets the HTTP/WS port (default `3000`).
- `JWT_SECRET` signs Bearer tokens (required when `NODE_ENV=production`).
- `ENABLE_SIMULATOR` toggles the background ball emitter (`true` on one primary instance only when scaling with Redis).
- `ALLOWED_ORIGINS` sets an optional comma-separated CORS allowlist.
- `MONGODB_URI` and `MONGODB_DB_NAME` connect to MongoDB Atlas (leave `MONGODB_URI` blank locally for `node:sqlite`).
- `REDIS_URL` enables optional Redis Pub/Sub across multiple WebSocket instances (G1).
- `BIGBALLSDATA_API_KEY` enables server-side match polling. The provider URL (`https://api.bigballsdata.com`), daily request ceiling (`1000`), reserve (`50`), minimum poll target (`15` seconds), and idle interval (`3600` seconds) are hardcoded in `server/config.js`; active polling stretches to fit the remaining UTC budget. Redis stores the shared hot cache and quota when configured; `bbd-cache.json` is the single-instance fallback.
- `GROQ_API_KEY` configures Groq primary LLM access.
- `GEMINI_API_KEY` configures Gemini failover (`gemini-3.5-flash-lite`).

## Feature status

- M1 Auth and roles is complete and verified locally (`signup`, `login`, server-enforced `fan`/`admin`, `401` expiry handling).
- M2 sequencing, legal-ball-only overs, wide/no-ball rules, 5-bowler T20 pools (max 4 overs/bowler), Innings 2 chase-stop rule, and scorecard math are complete (`2400`–`2950` ms variable pacing, meeting the problem statement's ≤3 second simulator cadence).
- M3 Realtime and replay is complete and verified on the live Render URL (50 of 50 WebSocket clients received the next live ball with a 17 ms max spread; mid-replay race and multi-batch pagination implemented).
- M4 Predictions and leaderboard is complete and verified end-to-end against both isolated SQLite tests and MongoDB Atlas (`201`, `409` duplicate/locked, automatic `10`/`3`/`0` scoring, live leaderboard push).
- M5 Fan chat is complete and tested locally (`400` validation before rate limiter, `422` moderation, `429` 5-per-10s limit, `404` for unknown match).
- M6a Ball Commentary now attempts one AI request for every delivery, sends only stored ball fields to the model, and asks for one sentence. Groq is primary and Gemini is fallback on provider failure or cooldown; deterministic ball-only commentary remains the last fallback if both providers are unavailable. Local tests verify 45 consecutive per-ball requests and Groq-to-Gemini failover. Live provider quota and response behavior still need verification on Render; request limits depend on the configured Groq and Gemini accounts.
- M6b Ask the Match is implemented with stored scoreboard context, anti-hallucination rules, explicit refusals, and deterministic fallback answers. Contract tests cover the route locally; live provider responses on Render have not been separately verified.
- M7 Responsive UI and loading/empty/error states, ARIA labels, keyboard interactions, reduced-motion handling, and 44 px header action targets are implemented in code. Final visual checks across real mobile browsers and assistive technology remain recommended.
- Optional real-match cache and scorecard UI are implemented behind separate `/api/live/*` routes. Provider behavior and production Redis configuration still need end-to-end verification; this data does not replace `demo`.
- G1 Redis Pub/Sub is verified across 2 local server instances sharing `REDIS_URL` (`PORT=3090` with `ENABLE_SIMULATOR=true`, `PORT=3091` with `ENABLE_SIMULATOR=false`; a WebSocket client connected only to `:3091` received live ball `seq: 3025` from `:3090` through `krikbuzz:broadcast`). Production multi-instance behavior remains unverified.
- G2 AI innings summary generates 3 concise bullets asynchronously on innings end using `openai/gpt-oss-120b` with a deterministic fallback.
- Bonus features are implemented in code: offline PWA scorecard caching via `client/public/sw.js` (public `GET /api/matches` plus `kb_offline_demo` and icons), foreground Service Worker wicket notifications (requires an open tab, not background VAPID push), and Voice Ask via the Web Speech API. Real browser verification of offline reload, notifications, and voice input on the live URL is still recommended before final submission.

## Verification commands

```bash
npm run lint:css      # Checks kb- / --kb- / kb- keyframe prefixes
npm run build         # Builds client/dist
npm test              # Runs unit, replay-race, and contract tests (22/22 passing)
node tests/load.ws.js wss://krikbuzz-by-dev-atul.onrender.com
```

Verified live run on 22 Dec 2026 against `wss://krikbuzz-by-dev-atul.onrender.com`: 50 of 50 clients received the next live ball with a 17 ms max fan-out spread (under the 1000 ms limit).

## 3-line submission summary

Krikbuzz Live is a mobile-first real-time cricket centre with a looping scoreboard, full scorecard, commentary, predictions, leaderboard, moderated chat, grounded Ask the Match, cricket news, and light/dark themes.
Built with Node.js, Express, ws, React 19, MongoDB Atlas (node:sqlite local fallback), Redis Pub/Sub, Groq with Gemini failover, and an offline-capable PWA shell.
Next, I would verify per-ball AI commentary and provider failover on the live link, verify production Redis and browser bonus flows, then scale replay and rate limiting for higher concurrency.

## Author

Created by Atul for India AI Open Round 2 (Full Stack Developer, Build, Dec 2026). Licensed under the [MIT License](LICENSE).

## AI usage log

Architecture planning (`AGENTS.md`, `kb-` CSS convention, monotonic `seq` cycling, ICC-scaled variable pacing), backend and frontend scaffolding, refactoring, documentation updates, and test suites were built collaboratively with AI coding assistance, then audited and verified using automated CSS linting, unit/contract/replay-race tests, MongoDB Atlas checks, and live Render WebSocket load testing.
