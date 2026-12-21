# Krikbuzz Live — Problem Statement (India AI Open · Round 2)

**Track:** Full Stack Developer · Build  
**Format:** Solo (5 days) | **Window:** 21 Dec, 12:00 AM – 27 Dec, 11:59 PM IST  
**Scoring:** 50% Live Project + 50% AI Walkthrough (20 min) | 100 core points (+ up to 30 bonus, capped at 100)  
**Tools:** Any stack, any AI coding tool (Cursor, Claude Code, Copilot, v0, etc.) — you must understand every line you ship.

---

## 1. Overview

India watches cricket on its phone. When a match is on, millions of fans open the same screen at the same second:
- The score must update in **under 1 second** for everyone.
- A fan who loses network must **catch up without missing a ball**.
- The app should feel alive with **AI commentary, predictions, and fan chat**.

**Goal:** Build **Krikbuzz Live**, a real-time match centre that any fan would keep open through a match.

---

## 2. Expected Architecture & Tech Stack

### Architecture
- **Web Client (Mobile-First):** Live scoreboard, ball-by-ball feed, predictions, leaderboard, fan chat, and "Ask the match".
- **API & WebSocket Hub:** REST API (auth, matches, predictions, chat, ask) + WebSocket hub that fans out every ball to every connected fan.
- **Ball Simulator:** Drives an **always-live demo match** with ID `demo`, emitting at least **1 ball every 3 seconds**, looping forever.
- **Persistent Storage:** Stores users, balls, predictions, and chat.
- **LLM Integration:** Powers commentary, Q&A ("Ask the match"), and chat moderation (Gemini, Groq, OpenRouter, Bedrock, etc.).

### Suggested Tech Stack (Any Allowed)
- **Frontend:** Next.js or React
- **Backend:** Node.js (Express or NestJS), Python (FastAPI), or Java (Spring Boot)
- **Database:** PostgreSQL or MongoDB
- **Realtime:** `ws`, Socket.IO, or native WebSockets (+ Redis Pub/Sub if scaling out)

---

## 3. Required API & WebSocket Contract

> **Important:** Automated evaluation tests run directly against these exact endpoints and payload shapes.

| Method / Protocol | Endpoint | Request Payload / Query | Expected Response / Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | — | `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | `{ email, password, name }` | `{ "token": "...", "user": {...} }` (Bearer token auth) |
| `POST` | `/api/auth/login` | `{ email, password }` | `{ "token": "...", "user": {...} }` (Bearer token auth) |
| `GET` | `/api/matches` | — | List of matches (must include `demo`) |
| `GET` | `/api/matches/:id/balls?since=<seq>` | `since` (integer) | `{ "balls": [...] }` — every ball after `seq` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | `matchId`, `since` | JSON messages with `"type": "ball"` and increasing integer `"seq"` |
| `POST` | `/api/matches/:id/predictions` | `{ innings, over, bucket }` | `bucket` must be `"0-5"`, `"6-10"`, or `"11+"` |
| `GET` | `/api/matches/:id/leaderboard` | — | Live prediction leaderboard for the match |
| `POST` | `/api/matches/:id/chat` | `{ text }` | Realtime chat message (rate-limited; HTTP `422` if abusive) |
| `POST` | `/api/matches/:id/ask` | `{ question }` | `{ "answer": "..." }` grounded strictly in stored match data |
| `POST` | `/api/matches/:id/simulate` | — | **Admin only** — controls/triggers simulation |

---

## 4. Core Requirements

### Mandatory (Count only if working on the live link)
- **M1 — Auth & Roles:** Sign up and log in using Bearer token auth; `fan` and `admin` roles enforced strictly on the server.
- **M2 — Live Feed:** Every delivery stored with a sequential integer `seq`; scoreboard displays runs, wickets, overs (**legal balls only**), and run rate, accurate to the ball.
- **M3 — Realtime & Reconnect Replay:** WebSocket fan-out to every connected fan of a match within **1 second**. A reconnecting client sends its last `seq` and receives every missed ball, in exact order, before live balls resume.
- **M4 — Predictions & Leaderboard:**
  - Before each over, fans predict the runs bucket (`0-5`, `6-10`, `11+`) for the next over.
  - Predictions **lock when the over starts**.
  - **One prediction per fan per over** (no duplicates).
  - Scored after the over finishes: **10 points** for the exact bucket, **3 points** for the adjacent bucket.
  - Updates a live leaderboard.
- **M5 — Fan Chat:** Realtime chat per match with:
  - Rate limit: **5 messages per 10 seconds**.
  - AI moderation that blocks abusive content with **HTTP 422**.
- **M6 — AI Features:**
  - **(a) Ball Commentary:** One line of AI commentary for every ball, generated **only from the ball data**, and **never blocking** the live feed.
  - **(b) "Ask the match":** Answers questions (e.g., *"who is the top scorer?"*) strictly from stored match data, **never inventing numbers**, and refusing questions the data cannot answer.
- **M7 — Product Quality:** Responsive mobile-first UI, proper loading/empty/error states, and keyboard + screen-reader accessibility basics.

### Good to Have
- **G1:** Scale the WebSocket hub across **2 instances** using **Redis Pub/Sub**.
- **G2:** Generate an **AI innings summary with 3 highlights** when an innings ends.

### Bonus (+30 pts max, total capped at 100)
- Push notifications for wickets.
- PWA that works offline for the scorecard.
- Voice "Ask the match".

---

## 5. Evaluation Rubric

| Area | What Evaluators Look For | Points |
| :--- | :--- | :---: |
| **Auth & Roles** | Secure auth, roles enforced on the server | 10 |
| **Live Feed & Data Model** | Sequenced balls, replay support, accurate scorecard | 12 |
| **Realtime** | Automated load test: **50 clients** on live link, every ball to every client within **1 s**; reconnect replay | 20 |
| **Predictions & Leaderboard** | Locking, scoring, no double predictions | 15 |
| **Fan Chat** | Realtime delivery, rate limit, AI moderation (HTTP 422) | 10 |
| **AI Features** | Grounded commentary & Q&A, strict guardrails | 18 |
| **Engineering** | Contract tests, unit tests, docs, commits, UX | 15 |
| **Bonus** | Any working bonus feature on live link | +30 |

---

## 6. AI Walkthrough Prep (50% of Final Score)

Expect a 20-minute AI walkthrough of your codebase starting from your 3-line submission summary. Key questions explicitly called out:
1. **Reconnect Replay:** How does a reconnecting fan get missed balls in order without gaps or duplicates?
2. **AI Grounding:** How do you stop the LLM from hallucinating or inventing stats?
3. **Scalability:** What breaks first at **100,000 concurrent fans**?

---

## 7. Pre-Submission Checklist

- [ ] **Fresh Public GitHub Repo** created after 21 Dec, 12:00 AM, with commits spread across the 5 days.
- [ ] **No secrets** committed in the repo or git history.
- [ ] **Live Link** works in an incognito window without manual intervention and stays online until **31 Jan**.
- [ ] **`README.md`** includes: setup instructions, `.env.example`, test logins, feature status, and AI usage log.
- [ ] **`ARCHITECTURE.md`** includes: system diagram, data model, and engineering trade-offs.
- [ ] **Exact Contract:** All required endpoints and payload fields match the specification exactly.
- [ ] **3-Line Summary** (max 600 chars): What it does, how it's built, and what you'd do next.
