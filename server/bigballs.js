import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { getRedisClient } from './wsHub.js';

const STATE_KEY = 'krikbuzz:bbd:cache';
const QUOTA_PREFIX = 'krikbuzz:bbd:quota:';
const DEFAULT_STATE = { matches: [], details: {}, lastUpdated: null, backoffUntil: 0 };
let localState = null;
let timer = null;
let currentPollIntervalMs = config.bigBalls.minPollIntervalMs;
let inFlight = null;
let providerDisabled = false;

export function utcQuotaDate(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function remainingDailyBudget(limit, reserve, used) {
  return Math.max(0, Math.max(0, limit - reserve) - used);
}

function msToUtcReset(now = Date.now()) {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1) - now;
}

async function readState() {
  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.get(STATE_KEY);
      if (raw) return { ...DEFAULT_STATE, ...JSON.parse(raw) };
    } catch {}
  }
  if (localState) return localState;
  try {
    const raw = await fs.readFile(path.resolve(config.bigBalls.cachePath), 'utf8');
    localState = { ...DEFAULT_STATE, ...JSON.parse(raw) };
  } catch {
    localState = { ...DEFAULT_STATE };
  }
  return localState;
}

async function writeState(state) {
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(STATE_KEY, JSON.stringify(state));
      return;
    } catch {}
  }
  localState = state;
  const target = path.resolve(config.bigBalls.cachePath);
  const temporary = `${target}.tmp`;
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(temporary, JSON.stringify(state), 'utf8');
  await fs.rename(temporary, target);
}

async function getUsage() {
  const date = utcQuotaDate();
  const redis = getRedisClient();
  if (redis) {
    try { return Number(await redis.get(`${QUOTA_PREFIX}${date}`) || 0); } catch {}
  }
  const state = await readState();
  return state.quotaDate === date ? Number(state.quotaUsed || 0) : 0;
}

async function chargeRequest() {
  const date = utcQuotaDate();
  const redis = getRedisClient();
  if (redis) {
    try {
      const key = `${QUOTA_PREFIX}${date}`;
      const used = await redis.incr(key);
      if (used === 1) await redis.expire(key, Math.ceil(msToUtcReset() / 1000) + 60);
      return Number(used);
    } catch {}
  }
  const state = await readState();
  state.quotaUsed = state.quotaDate === date ? Number(state.quotaUsed || 0) + 1 : 1;
  state.quotaDate = date;
  await writeState(state);
  return state.quotaUsed;
}

async function upstreamJson(endpoint) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (remainingDailyBudget(config.bigBalls.dailyRequestLimit, config.bigBalls.reserveRequests, await getUsage()) <= 0) {
      throw new Error('Daily provider request budget reached');
    }
    await chargeRequest();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${config.bigBalls.baseUrl.replace(/\/$/, '')}${endpoint}`, {
        headers: { Authorization: `Bearer ${config.bigBalls.apiKey}` },
        signal: controller.signal
      });
      if (!response.ok) {
        const retryAfter = Number(response.headers.get('retry-after') || 0);
        if (response.status >= 500 && attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
          continue;
        }
        const error = new Error(`Provider returned HTTP ${response.status}`);
        error.status = response.status;
        error.retryAfterMs = retryAfter * 1000;
        throw error;
      }
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error('Provider retry limit reached');
}

function matchStatus(match) {
  return String(match?.status || '').toLowerCase().replace(/[ -]/g, '_');
}

function isLive(match) {
  return ['live', 'in_progress', 'inplay', 'in_play'].includes(matchStatus(match));
}

function isFinished(match) {
  return ['finished', 'complete', 'completed', 'final'].includes(matchStatus(match));
}

function normalizeMatch(match) {
  const home = match.home || {};
  const away = match.away || {};
  return {
    id: String(match.id),
    title: `${home.name || 'Home'} vs ${away.name || 'Away'}`,
    league: match.league || match.series || 'Cricket',
    status: match.status || 'scheduled',
    isLive: isLive(match),
    kickoffUtc: match.kickoff_utc || null,
    home: { name: home.name || 'Home', shortName: home.short_name || '' },
    away: { name: away.name || 'Away', shortName: away.short_name || '' },
    score: match.score || null
  };
}

async function pollOnce() {
  if (!config.bigBalls.apiKey || inFlight) return;
  inFlight = (async () => {
    const state = await readState();
    if (providerDisabled || state.backoffUntil > Date.now()) return;
    try {
      const listResponse = await upstreamJson('/v1/cricket/matches?status=live&limit=50');
      const rawMatches = Array.isArray(listResponse.data) ? listResponse.data : [];
      const details = { ...state.details };
      const live = rawMatches.filter(isLive);
      const liveMatches = live.map(normalizeMatch).filter((match) => match.id !== 'undefined');
      const liveIds = new Set(liveMatches.map((match) => match.id));
      const recentlyFinished = state.matches
        .filter((match) => !match.isLive || !liveIds.has(match.id))
        .map((match) => match.isLive ? { ...match, isLive: false, status: 'finished' } : match);
      let seedFinished = [];
      if (state.matches.length === 0) {
        try {
          const finishedResponse = await upstreamJson('/v1/cricket/matches?status=finished&limit=10');
          seedFinished = (Array.isArray(finishedResponse.data) ? finishedResponse.data : []).map(normalizeMatch);
        } catch (err) {
          console.warn('[BigBallsData] Recent results refresh failed:', err.message);
        }
      }
      const finishedById = new Map([...seedFinished, ...recentlyFinished].map((match) => [match.id, match]));
      const recentFinished = [...finishedById.values()].slice(0, 10);
      const matches = [...liveMatches, ...recentFinished];

      for (const match of live) {
        const detail = details[String(match.id)] || {};
        const result = await upstreamJson(`/v1/cricket/matches/${encodeURIComponent(match.id)}/state`);
        details[String(match.id)] = { ...detail, state: result.data || null, updatedAt: new Date().toISOString() };
      }

      const finishedWithoutCard = recentFinished.find((m) => !details[String(m.id)]?.scorecardFetchedAt);
      if (finishedWithoutCard) {
        const result = await upstreamJson(`/v1/cricket/matches/${encodeURIComponent(finishedWithoutCard.id)}/scorecard`);
        details[String(finishedWithoutCard.id)] = {
          ...details[String(finishedWithoutCard.id)], scorecard: result.data || null,
          scorecardAvailable: result.meta?.available !== false, scorecardFetchedAt: new Date().toISOString(), updatedAt: new Date().toISOString()
        };
      }

      const keepIds = new Set(matches.filter((m) => m.isLive).map((m) => m.id));
      for (const match of recentFinished) keepIds.add(String(match.id));
      for (const id of Object.keys(details)) if (!keepIds.has(id)) delete details[id];
      const pendingScorecard = recentFinished.some((match) => !details[String(match.id)]?.scorecardFetchedAt);
      currentPollIntervalMs = calculatePollInterval(live.length, await getUsage(), msToUtcReset() / 1000, pendingScorecard);
      await writeState({ ...state, matches, details, lastUpdated: new Date().toISOString(), backoffUntil: 0 });
    } catch (err) {
      const permanent = err.status >= 400 && err.status < 500 && err.status !== 429;
      providerDisabled = permanent;
      const backoffMs = err.status === 429 && err.retryAfterMs
        ? err.retryAfterMs
        : Math.min(15 * 60_000, 30_000 * 2 ** Math.min(5, (state.failures || 0)));
      await writeState({ ...state, failures: (state.failures || 0) + 1, backoffUntil: Date.now() + backoffMs });
      console.warn('[BigBallsData] Background refresh failed:', err.message);
      currentPollIntervalMs = Math.max(currentPollIntervalMs, 60_000);
    }
  })();
  try { await inFlight; } finally { inFlight = null; }
}

export function calculatePollInterval(activeMatches, usedToday, secondsUntilReset, pendingScorecard = false) {
  const remaining = remainingDailyBudget(config.bigBalls.dailyRequestLimit, config.bigBalls.reserveRequests, usedToday);
  if ((activeMatches <= 0 && !pendingScorecard) || remaining < 2 || secondsUntilReset <= 0) return config.bigBalls.idlePollIntervalMs;
  const callsPerCycle = Math.max(1, activeMatches + 1 + Number(pendingScorecard));
  return Math.max(config.bigBalls.minPollIntervalMs, Math.ceil(callsPerCycle * secondsUntilReset * 1000 / remaining));
}

function schedule(delayMs) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    await pollOnce();
    schedule(currentPollIntervalMs);
  }, delayMs);
  timer.unref?.();
}

export function startBigBallsScheduler() {
  if (!config.bigBalls.apiKey || timer) return false;
  pollOnce().finally(() => schedule(currentPollIntervalMs));
  return true;
}

export async function getLiveMatches() {
  const state = await readState();
  return { matches: state.matches, last_updated: state.lastUpdated, stale: !state.lastUpdated || Date.now() - Date.parse(state.lastUpdated) > currentPollIntervalMs * 2 };
}

export async function getLiveMatch(matchId) {
  const state = await readState();
  const match = state.matches.find((item) => item.id === matchId);
  if (!match) return null;
  return { match, ...(state.details[matchId] || {}), last_updated: state.lastUpdated, stale: !state.lastUpdated || Date.now() - Date.parse(state.lastUpdated) > currentPollIntervalMs * 2 };
}

export async function getBigBallsHealth() {
  const state = await readState();
  const usedToday = await getUsage();
  return {
    provider_status: !config.bigBalls.apiKey ? 'not_configured' : providerDisabled ? 'needs_key_or_access' : state.lastUpdated ? 'ready' : 'warming',
    used_today: usedToday,
    remaining_budget: Math.max(0, config.bigBalls.dailyRequestLimit - config.bigBalls.reserveRequests - usedToday),
    active_live_matches: state.matches.filter((match) => match.isLive).length,
    current_poll_interval_seconds: Math.ceil(currentPollIntervalMs / 1000),
    next_reset_utc: new Date(Date.now() + msToUtcReset()).toISOString()
  };
}
