# Krikbuzz Live

A mobile-first, real-time cricket match centre with AI commentary, over predictions, live leaderboard, moderated fan chat, and grounded "Ask the Match" Q&A. Built for **India AI Open · Round 2**.

## Quick Start (Localhost)

```bash
# 1. Install dependencies
npm install
npm --prefix client install

# 2. Configure environment (optional locally — works out-of-the-box with node:sqlite + grounded fallbacks)
cp .env.example .env

# 3. Development mode (Express + WS on :3000, Vite dev proxy on :5173)
npm run dev
```

Or run the unified production build on `http://localhost:3000`:

```bash
npm run build
npm start
```

## Test Logins
| Role | Email | Password |
| :--- | :--- | :--- |
| **Fan** | `fan@krikbuzz.live` | `Fan@123` |
| **Admin** | `admin@krikbuzz.live` | `Admin@123` |

## Environment Variables (`.env.example`)
- `PORT`: Server port (default `3000`)
- `JWT_SECRET`: Secret for signing Bearer JWTs (required in `NODE_ENV=production`)
- `DEMO_OVERS_PER_INNINGS`: Overs per `demo` innings (default `5`)
- `SIMULATOR_INTERVAL_MS`: Simulator ball interval in ms (default `2500`, ≤ 3s requirement)
- `ENABLE_SIMULATOR`: Toggle simulator (`true` on primary instance only, `false` on replicas for G1)
- `BALL_RETENTION_CYCLES`: Number of recent cycles kept in DB (default `3`, prevents Atlas M0 512 MB exhaustion over 41 days)
- `MAX_REPLAY_BALLS`: Max balls returned per replay request (default `300`)
- `MONGODB_URI`: MongoDB Atlas connection string (free M0 stays online past 31 Jan; leave blank locally for `node:sqlite` fallback)
- `MONGODB_DB_NAME`: Database name in MongoDB (default `krikbuzz`)
- `REDIS_URL`: Optional Redis Pub/Sub URL for G1 multi-instance WS scaling
- `GROQ_API_KEY` / `GROQ_MODEL`: Primary fast LLM (`qwen/qwen3.8-27b`)
- `NVIDIA_API_KEY` / `NVIDIA_MODEL` / `NVIDIA_FAST_MODEL`: Optional NVIDIA NIM (Nemotron Ultra)
- `GEMINI_API_KEY`: Optional Gemini fallback

## Feature Status
- **M1 Auth & Roles**: Signup/login with Bearer JWT; `fan` & `admin` enforced server-side.
- **M2 Live Feed**: Monotonic `seq`, legal-ball-only overs, cricket laws for wides/no-balls, `demo` simulator (2.5s / 5 overs).
- **M3 Realtime & Replay**: `/ws?matchId=<id>&since=<seq>`, two-phase buffered replay (zero gaps/duplicates), `<1s` 50-client fan-out.
- **M4 Predictions & Leaderboard**: Over-locked `0-5`, `6-10`, `11+` picks (1 per fan per over per cycle), 10/3/0 scoring, live leaderboard.
- **M5 Fan Chat**: Realtime chat, 5 msgs / 10s rate limit (`429`), fast local + AI moderation (`422`).
- **M6 AI Features**: Non-blocking ball commentary + DB-grounded "Ask the Match" (with `<think>` stripping & prompt-injection defense).
- **M7 Product Quality**: Mobile-first `kb-*` CSS design system, loading/empty/error states, ARIA labels, `44px` touch targets, `prefers-reduced-motion`.
- **G1**: Redis Pub/Sub multi-instance WS fan-out + `ENABLE_SIMULATOR` leader flag.
- **G2**: 3-highlight AI innings summary on innings completion.
- **Bonus**: Offline PWA scorecard (`sw.js` + `kb_offline_demo`), Service Worker wicket notifications, Voice "Ask the Match" (Web Speech API).

## Verification Commands
```bash
npm run lint:css      # Enforces 100% kb- / --kb- / kb- keyframes
npm run build         # Builds client/dist
npm test              # Runs cricket, replay-race, and contract tests
npm run test:load     # Runs 50-client <1s WS check against ws://localhost:3000
```

## Author
Created by **Atul** for **India AI Open · Round 2** (Full Stack Developer · Build, Dec 2026). Licensed under the [MIT License](LICENSE).

## AI Usage Log
- Architecture planning (`AGENTS.md`, `kb-` CSS convention, monotonic `seq` cycling), backend/frontend scaffolding, and automated test suites were built collaboratively with AI coding assistance and verified locally via unit, replay-race, contract, CSS-lint, and 50-client WebSocket tests.
