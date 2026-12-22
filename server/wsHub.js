// Krikbuzz Live — WebSocket Hub & Two-Phase Replay · Created by Atul (India AI Open · Round 2, Dec 2026)
import { WebSocketServer } from 'ws';
import { createClient } from 'redis';
import { config } from './config.js';
import { getBallsSince, getMatchById } from './db.js';

const INSTANCE_ID = Math.random().toString(36).slice(2, 10);
const clientsByMatch = new Map();
let redisPub = null;
let redisSub = null;
let heartbeatTimer = null;

function localDeliver(matchId, message) {
  const clients = clientsByMatch.get(matchId);
  if (!clients) return;
  const serialized = JSON.stringify(message);

  for (const client of clients) {
    if (client.ws.readyState !== 1) continue;
    if (!client.replayDone) {
      client.pending.push(message);
    } else {
      if (message.type === 'ball' && typeof message.seq === 'number') {
        if (message.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = message.seq;
      }
      client.ws.send(serialized);
    }
  }
}

export async function initRedisPubSub() {
  if (!config.redisUrl) return false;
  try {
    redisPub = createClient({ url: config.redisUrl });
    redisSub = redisPub.duplicate();
    redisPub.on('error', (err) => console.warn('[WS] Redis pub error:', err.message));
    redisSub.on('error', (err) => console.warn('[WS] Redis sub error:', err.message));
    await redisPub.connect();
    await redisSub.connect();
    await redisSub.subscribe('krikbuzz:broadcast', (raw) => {
      try {
        const { origin, matchId, message } = JSON.parse(raw);
        if (origin === INSTANCE_ID) return;
        localDeliver(matchId, message);
      } catch {}
    });
    console.log('[WS] Redis Pub/Sub enabled (G1)');
    return true;
  } catch (err) {
    console.warn('[WS] Redis unavailable, using single-instance hub:', err.message);
    redisPub = null;
    redisSub = null;
    return false;
  }
}

export function getRedisClient() {
  return redisPub?.isReady ? redisPub : null;
}

export function broadcastToMatch(matchId, message) {
  localDeliver(matchId, message);
  if (redisPub) {
    redisPub.publish('krikbuzz:broadcast', JSON.stringify({ origin: INSTANCE_ID, matchId, message })).catch(() => {});
  }
}

export async function acquireSimulatorLease(ttlMs = 6000) {
  if (!redisPub) return true;
  try {
    const key = 'krikbuzz:sim:leader';
    const current = await redisPub.get(key);
    if (current === INSTANCE_ID) {
      await redisPub.pExpire(key, ttlMs);
      return true;
    }
    const ok = await redisPub.set(key, INSTANCE_ID, { NX: true, PX: ttlMs });
    return ok === 'OK';
  } catch {
    return true;
  }
}

export function attachWebSocketServer(httpServer, { replayFetcher = getBallsSince, matchChecker = getMatchById } = {}) {
  const wss = new WebSocketServer({ noServer: true });
  const knownMatches = new Map();
  const MATCH_CACHE_TTL_MS = 60_000;

  heartbeatTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  heartbeatTimer.unref?.();

  wss.on('close', () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  });

  httpServer.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  });

  wss.on('connection', async (ws, _req, url) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceParam = Number(url.searchParams.get('since') || '0');
    const sinceSeq = Number.isFinite(sinceParam) && sinceParam >= 0 ? Math.floor(sinceParam) : 0;

    if (matchChecker) {
      const cachedUntil = knownMatches.get(matchId) || 0;
      if (Date.now() >= cachedUntil) {
        try {
          const exists = await matchChecker(matchId);
          if (!exists) {
            ws.close(4404, 'Match not found');
            return;
          }
          knownMatches.set(matchId, Date.now() + MATCH_CACHE_TTL_MS);
        } catch {
          // Proceed if checker unavailable in isolated environments
        }
      }
    }

    if (!clientsByMatch.has(matchId)) clientsByMatch.set(matchId, new Set());
    const state = { ws, replayDone: false, lastSentSeq: sinceSeq, pending: [] };
    clientsByMatch.get(matchId).add(state);

    ws.on('close', () => {
      const set = clientsByMatch.get(matchId);
      if (set) {
        set.delete(state);
        if (set.size === 0) clientsByMatch.delete(matchId);
      }
    });

    try {
      const maxBatches = sinceSeq > 0 ? 5 : 1;
      let cursor = sinceSeq;
      for (let batch = 0; batch < maxBatches; batch += 1) {
        if (ws.readyState !== 1) break;
        const missed = await replayFetcher(matchId, cursor);
        if (missed.length === 0) break;
        for (const ball of missed) {
          if (ws.readyState !== 1) break;
          if (ball.seq > state.lastSentSeq) {
            ws.send(JSON.stringify({ type: 'ball', ...ball }));
            state.lastSentSeq = ball.seq;
          }
        }
        const batchLast = missed[missed.length - 1]?.seq;
        if (missed.length < config.maxReplayBalls || !batchLast || batchLast <= cursor) break;
        cursor = batchLast;
      }

      for (const msg of state.pending) {
        if (ws.readyState !== 1) break;
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          if (msg.seq <= state.lastSentSeq) continue;
          state.lastSentSeq = msg.seq;
        }
        ws.send(JSON.stringify(msg));
      }
      state.pending = [];
      state.replayDone = true;
    } catch (err) {
      console.error('[WS] Replay error:', err.message);
      state.replayDone = true;
    }
  });

  return wss;
}
