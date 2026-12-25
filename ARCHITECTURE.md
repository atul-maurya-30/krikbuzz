# Krikbuzz Live — Architecture

## System Overview

```mermaid
flowchart TB
    Client["Mobile-First React PWA\n(theme tokens + sw.js + localStorage)"]
    API["Express REST API (/api/*)"]
    WS["WebSocket Hub (/ws?matchId&since)\nTwo-Phase Replay + 30s Heartbeat"]
    SIM["Ball Simulator (demo: 2.4-2.95s / 20 overs)\nAtomic last_seq + current_cycle + Redis lease"]
    DB[("MongoDB Atlas (prod)\nSQLite node:sqlite (localhost)")]
    REDIS[("Redis Pub/Sub (G1)\nkrikbuzz:broadcast")]
    RSS["Public RSS Feeds\n(News + live-score fallback, 15m cache)"]
    LIVE["Background cricket data poller\n(adaptive daily quota + completed scorecards)"]
    BBD["Cricket data API"]
    LLM["AI Layer (Groq task pools -> Gemini 3.5 Flash-Lite)\nTimeouts + <think> Strip + Grounded Fallbacks"]

    Client <-->|HTTPS Bearer JWT| API
    Client <-->|WSS| WS
    SIM -->|Atomic seq + cycle| DB
    SIM -->|Immediate <1s publish| WS
    WS <-->|Pub/Sub| REDIS
    API <--> DB
    API -->|GET /api/news & /api/live-scores| RSS
    API -->|Cached /api/live/* reads| REDIS
    LIVE -->|Scheduled HTTPS only| BBD
    LIVE -->|Live cache + UTC quota| REDIS
    API -->|Moderation / Ask| LLM
    SIM -.->|Fire-and-forget Commentary| LLM
```

## Client UI and Theme
- The head script restores `kb_theme` before the first paint and defaults to light mode. React persists later choices on the root `data-kb-theme` attribute.
- Semantic CSS tokens switch surfaces, borders, and text across themes with a 250 ms transition; reduced-motion preferences shorten the transition.
- Desktop uses a fixed header, a conditional sticky World Live strip, and an independently sticky Fan Chat/Leaderboard card. Mobile uses bottom navigation and a current-over delivery timeline; desktop keeps the Last 10 timeline.
- News is an additional feature backed by public cricket RSS feeds. It is separate from the required always-live `demo` simulator.

## Data Model
- **`users`**: `id`, `email` (unique), `name`, `password_hash`, `role` (`fan` | `admin`).
- **`matches`**: `id` (`demo`), `title`, `team_a`, `team_b`, `overs_per_innings`, `status`, `current_cycle`, `last_seq`.
- **`balls`**: `id`, `match_id`, `cycle`, `seq` (`UNIQUE(match_id, seq)`), `innings`, `over_num`, `ball_in_over`, `runs`, `extras`, `extra_type`, `is_legal`, `is_wicket`, `wicket_type`, `batsman`, `bowler`, `commentary`.
- **`predictions`**: `id`, `match_id`, `cycle`, `user_id`, `user_name`, `innings`, `over_num`, `bucket`, `points`, `scored` (`UNIQUE(match_id, cycle, user_id, innings, over_num)`).
- **`chat_messages`**: `id`, `match_id`, `user_id`, `user_name`, `user_role`, `text`, `created_at`.
- **`innings_summaries`**: `id`, `match_id`, `cycle`, `innings`, `summary` (`UNIQUE(match_id, cycle, innings)`).

External match summaries, in-progress state, completed scorecards, and the UTC request counter live in Redis when configured. A single-instance local run falls back to the ignored `bbd-cache.json` file. Fan requests only read this cache; the scheduled poller is the only component that calls the external API.

The `demo` scoreboard follows its stored ball sequence using ICC-scaled `2.4–2.95s` variable pacing (`realisticPace: false` by default, meeting the problem statement's ≤3 second cadence). When Redis is configured, `acquireSimulatorLease(45_000)` on `krikbuzz:sim:leader` keeps only one instance emitting deliveries at a time.

## Key Engineering Trade-Offs & Walkthrough Answers

### 1. How a Reconnecting Fan Gets Missed Balls Without Gaps or Duplicates
When a client connects to `/ws?matchId=demo&since=N`, `server/wsHub.js` registers it with `replayDone = false`, `lastSentSeq = N`, and `pending = []`. Any live ball arriving while `getBallsSince(matchId, N)` executes is buffered into `pending`. Once the DB replay finishes streaming `seq > N` in ascending order (paginating up to `5` batches when `since > 0` fills `MAX_REPLAY_BALLS=300`), `pending` is flushed while dropping any `seq <= lastSentSeq`, and `replayDone` flips to `true`. In addition, `demo` match loops bump `current_cycle` without resetting `last_seq`, so `seq` **never regresses**.

### 2. How We Ground AI Responses and Bound Provider Use
- **Ball Commentary (M6a)**: Runs asynchronously *after* the WS ball emit. Every saved delivery attempts one Groq request; Gemini is called only if Groq fails or is cooling down. The model receives stored ball fields only and is asked for one short sentence in calm, plain language. Output cleanup removes dash punctuation, drops extra sentences, and rejects banned filler before falling back to a factual template. Tests verify 45 consecutive AI requests, style cleanup, and Groq-to-Gemini failover. The always-live simulator creates roughly 20–25 primary commentary requests per minute; provider quotas depend on the configured accounts and live usage still needs verification. **Ask the Match** remains separately grounded in computed database scoreboard data.
- **Ask the Match (M6b) & Moderation (M5)**: `server/ai.js` computes exact stats from stored DB balls (`computeScoreboard`), routes `ask` → `qwen/qwen3.8-27b`, `moderation` → `openai/gpt-oss-safeguard-20b`, `summary` → `openai/gpt-oss-120b` (failing over to Gemini `gemini-3.5-flash-lite`), enforces strict anti-hallucination and prompt-injection rules, strips closed and unclosed `<think>` blocks, honors HTTP `429` `retry-after` / exhausted-pool cooldown headers (`10m–60m`), and refuses questions outside the recorded data.

### 3. Bounded Storage & 41-Day Uptime (21 Dec → 31 Jan)
- Running continuously, `demo` ball history is pruned on cycle resets by `BALL_RETENTION_CYCLES=10`; `matches.last_seq` remains strictly monotonic and `getBallsSince(matchId, 0)` caps initial replay to `MAX_REPLAY_BALLS=300`.

### 4. What Breaks First at 100,000 Concurrent Fans (and How to Scale)
1. **Single-Process WebSocket Event Loop**: Serializing and pushing 100k JSON frames from one Node.js loop saturates CPU/memory. **Fix**: Horizontally shard WS connections across stateless gateway nodes behind a load balancer, synced via **Redis Pub/Sub** (verified across 2 local instances in `wsHub.js`) or NATS/Kafka.
2. **Reconnect Storm on MongoDB**: 100k simultaneous reconnects querying `balls` (`seq > ?`) will saturate DB connections. **Fix**: Cache recent balls in a **Redis Sorted Set** (`ZRANGEBYSCORE` by `seq`) so reconnect replays hit RAM.
3. **In-Memory Chat Rate Limiter & Synchronous Over Scoring**: Swap `server/rateLimit.js` to a Redis sliding-window Lua script across instances, and offload over-end prediction scoring to a background queue (BullMQ) with batched database writes.
