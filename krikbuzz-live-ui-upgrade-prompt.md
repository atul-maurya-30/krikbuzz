# Krikbuzz Live — Current UI Architecture & Polish Guide

This document reflects the **implemented** frontend (`React 19 + Vite + pure kb- CSS`, **zero Tailwind**) and serves as the single reference for future UI polish without breaking any API, WebSocket, or `AGENTS.md` constraint.

## 1. Implemented Layout (Desktop `>= 1024px` & Mobile `< 1024px`)
- **Top Header (`KbTopbar.jsx`, `52px` sticky emerald `#009270`):**
  - Left: lowercase bold `krikbuzz` + white status pill (`LIVE` with pulsing dot, `UPDATING`, or `OFFLINE` — zero raw `#seq` IDs or enum strings).
  - Right: Wicket notification bell + Auth button (`Sign In`, or `Name · Out` / `Admin`).
- **Main Container (`max-width: 1280px`):**
  - **Left Main Column (`8/12` desktop, full width mobile):**
    1. Persistent `KbScoreboard.jsx` (`IND vs AUS · T20 Live · Innings N · 10 overs`, score hero, CRR, projected score, target during Innings 2 chase, live event status + compact inline SVG bat-swing animation for `4` / `6` / `W`, 2-col batters/bowler table, `Recent:` pill strip, and admin-only Match Controls).
    2. **Left-aligned** main tab bar (`Commentary | Scorecard | News`) on desktop.
    3. Active tab content (`KbBallFeed.jsx` with `React.memo` rows & **Recent Matches (Last 5)**, `KbFullScorecard.jsx` with **Playing XI Squads**, or `KbNewsFeed.jsx` official RSS headlines).
    4. Compact 2-column **Match Pulse** (`Top Batter` + `Top Bowler`, computed purely from stored match balls).
    5. **Latest Cricket News** in a compact 2-column grid (1-col on mobile) shown **below** other content on every non-News tab.
  - **Sticky Right Rail (`4/12` desktop, `position: sticky; top: 64px`):**
    1. Compact combined **Predictions** card (`Active Over` lock strip + `0-5`, `6-10`, `11+` buttons in one card).
    2. Tabbed interactive hub (`Fan Chat | Ask AI | Leaderboard`) sized (`340px` panel height) so the Chat/Ask input bar stays visible **above the fold** on laptop screens, with wrapped **Ask AI** quick-question chips (zero horizontal clipping).
  - **Mobile Sticky Bottom Nav (`< 1024px`, `56px` + safe area):** `Live | Predict | Chat | Ask AI | News` (with `Commentary | Scorecard` and `Predictions | Leaderboard` sub-tabs).

## 2. Hard Constraints (Do Not Break)
- **Strict `kb-` CSS naming** (`.kb-*`, `--kb-*`, `@keyframes kb-*`), verified by `npm run lint:css`. Zero Tailwind.
- **No dev/debug clutter in fan views** (no raw `#seq` badges, REST paths, HTTP test hints, or manual disconnect widgets).
- **Exact API & WebSocket contract** (`/api/health`, `/api/auth/*`, `/api/matches`, `/api/matches/:id/balls`, `/ws?matchId=<id>&since=<seq>`, `/predictions`, `/leaderboard`, `/chat`, `/ask`, `/simulate`).
- **Accessibility & responsiveness:** `44px` minimum touch targets, `:focus-visible` outlines, `prefers-reduced-motion: reduce`, `aria-live="polite"`, `360px`+ zero horizontal overflow.

## 3. Next Optional Polish Ideas (Only If Needed)
- Add subtle skeleton placeholders during initial `loading` fetch on `News` and `Leaderboard`.
- Add a collapsible toggle on mobile's batters/bowler table so even more commentary fits above the fold on `390×844` phones.
- Add a `"Load older"` toggle in `KbBallFeed.jsx` beyond the latest 40 deliveries.
