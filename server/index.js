// Krikbuzz Live — Created by Atul (India AI Open · Round 2, Dec 2026)
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { config } from './config.js';
import {
  initDb,
  getUserByEmail,
  createUser,
  getMatches,
  getMatchById,
  getBallsSince,
  getCycleBalls,
  createPrediction,
  getUserPredictions,
  getLeaderboard,
  insertChatMessage,
  getRecentChat,
  getInningsSummaries,
  getRecentMatchSummaries,
  isDuplicateError
} from './db.js';
import { hashPassword, verifyPassword, signToken, requireAuth, requireAdmin } from './auth.js';
import { computeScoreboard, VALID_BUCKETS } from './cricket.js';
import { createSlidingRateLimiter } from './rateLimit.js';
import { moderateChatMessage, answerMatchQuestion } from './ai.js';
import { getCricketNews, getLiveScoresRss } from './news.js';
import { attachWebSocketServer, broadcastToMatch, initRedisPubSub } from './wsHub.js';
import { getBigBallsHealth, getLiveMatch, getLiveMatches, startBigBallsScheduler } from './bigballs.js';
import {
  startSimulator,
  stopSimulator,
  stepSimulation,
  resetCycle,
  isSimulatorRunning,
  triggerEndInnings,
  VALID_OUTCOMES
} from './simulator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '..', 'client', 'dist');
const allowChat = createSlidingRateLimiter({ limit: 5, windowMs: 10_000 });
const allowAsk = createSlidingRateLimiter({ limit: 15, windowMs: 60_000 });
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function serverError(res, err) {
  console.error('[API Error]', err);
  return res.status(500).json({ error: 'Internal server error' });
}

export function createApp() {
  const app = express();
  app.use(cors({
    origin: config.allowedOrigins.length > 0 ? config.allowedOrigins : !config.isProduction
  }));
  app.use(express.json({ limit: '64kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Author', 'Atul');
    next();
  });
  app.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
    return next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/auth/signup', async (req, res) => {
    try {
      const { email, password, name } = req.body || {};
      if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
        return res.status(400).json({ error: 'email, password, and name must be strings' });
      }
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = name.trim();
      if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 254) {
        return res.status(400).json({ error: 'Valid email is required' });
      }
      if (!cleanName || cleanName.length > 80) {
        return res.status(400).json({ error: 'name must be 1 to 80 characters' });
      }
      if (password.length < 6 || password.length > 128) {
        return res.status(400).json({ error: 'password must be 6 to 128 characters' });
      }
      if (await getUserByEmail(cleanEmail)) {
        return res.status(409).json({ error: 'Email already registered' });
      }
      const passwordHash = await hashPassword(password);
      // Always enforce 'fan' role on public signup
      const user = await createUser({ email: cleanEmail, name: cleanName, passwordHash, role: 'fan' });
      const token = signToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      if (isDuplicateError(err)) {
        return res.status(409).json({ error: 'Email already registered' });
      }
      return serverError(res, err);
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return res.status(400).json({ error: 'email and password strings are required' });
      }
      const user = await getUserByEmail(email);
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
      const safeUser = { id: user.id, email: user.email, name: user.name, role: user.role };
      res.json({ token: signToken(safeUser), user: safeUser });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/matches', async (_req, res) => {
    try {
      const matches = await getMatches();
      const enriched = await Promise.all(
        matches.map(async (m) => {
          const balls = await getCycleBalls(m.id, m.currentCycle);
          return { ...m, simulatorRunning: isSimulatorRunning(m.id), scoreboard: computeScoreboard(balls, m) };
        })
      );
      res.json({ matches: enriched });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/matches/:id/balls', async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });
      const balls = await getBallsSince(req.params.id, req.query.since);
      res.json({ balls });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.post('/api/matches/:id/predictions', requireAuth, async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });

      const { innings, over, bucket } = req.body || {};
      if (!VALID_BUCKETS.includes(bucket)) {
        return res.status(400).json({ error: 'bucket must be "0-5", "6-10", or "11+"' });
      }
      const innNum = Number(innings);
      const overNum = Number(over);
      const maxOvers = match.oversPerInnings || config.demoOversPerInnings;
      if (
        !Number.isInteger(innNum) || innNum < 1 || innNum > 2 ||
        !Number.isInteger(overNum) || overNum < 1 || overNum > maxOvers
      ) {
        return res.status(400).json({ error: `Invalid innings (1-2) or over (1-${maxOvers})` });
      }

      const cycleBalls = await getCycleBalls(req.params.id, match.currentCycle);
      const sb = computeScoreboard(cycleBalls, match);
      const overStarted =
        innNum < sb.currentInnings ||
        (innNum === sb.currentInnings && cycleBalls.some((b) => b.innings === innNum && b.over >= overNum));

      if (overStarted) {
        return res.status(409).json({ error: 'Over has already started; predictions are locked' });
      }

      try {
        const prediction = await createPrediction({
          matchId: req.params.id,
          cycle: match.currentCycle,
          userId: req.user.id,
          userName: req.user.name,
          innings: innNum,
          over: overNum,
          bucket
        });
        res.status(201).json({ prediction });
      } catch (dbErr) {
        if (isDuplicateError(dbErr)) {
          return res.status(409).json({ error: 'You already submitted a prediction for this over' });
        }
        throw dbErr;
      }
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/matches/:id/predictions/mine', requireAuth, async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });
      const predictions = await getUserPredictions(req.params.id, match.currentCycle, req.user.id);
      res.json({ predictions });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/matches/:id/leaderboard', async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });
      res.json({ leaderboard: await getLeaderboard(req.params.id, match.currentCycle) });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/matches/:id/chat', async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });
      res.json({ messages: await getRecentChat(req.params.id, 50) });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });

      const { text } = req.body || {};
      if (typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: 'text is required' });
      }
      const cleanText = text.trim();
      if (cleanText.length > 500) {
        return res.status(400).json({ error: 'text must be 500 characters or less' });
      }
      if (!allowChat(req.user.id)) {
        return res.status(429).json({ error: 'Rate limit exceeded: max 5 messages per 10 seconds' });
      }
      const mod = await moderateChatMessage(cleanText);
      if (!mod.allowed) {
        return res.status(422).json({ error: mod.reason || 'Message blocked by AI moderation' });
      }
      const message = await insertChatMessage({
        matchId: req.params.id,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        text: cleanText
      });
      broadcastToMatch(req.params.id, { type: 'chat', message });
      res.status(201).json({ message });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.post('/api/matches/:id/ask', async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });

      const ipKey = req.ip || req.socket?.remoteAddress || 'anon';
      if (!allowAsk(ipKey)) {
        return res.status(429).json({ error: 'Too many Ask requests. Please wait a minute.' });
      }
      const { question } = req.body || {};
      if (typeof question !== 'string' || !question.trim()) {
        return res.status(400).json({ error: 'question is required' });
      }
      const cleanQuestion = question.trim();
      if (cleanQuestion.length > 300) {
        return res.status(400).json({ error: 'question must be 300 characters or less' });
      }
      const cycleBalls = await getCycleBalls(req.params.id, match.currentCycle);
      const sb = computeScoreboard(cycleBalls, match);
      const answer = await answerMatchQuestion(cleanQuestion, match, sb, cycleBalls);
      res.json({ answer });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/matches/:id/summaries', async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });
      const [summaries, recentMatches] = await Promise.all([
        getInningsSummaries(req.params.id, match.currentCycle),
        getRecentMatchSummaries(req.params.id, match.currentCycle, 5)
      ]);
      res.json({ summaries, recentMatches });
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/news', async (_req, res) => {
    try {
      res.json(await getCricketNews());
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/live-scores', async (_req, res) => {
    try {
      res.json(await getLiveScoresRss());
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/live/matches', async (_req, res) => {
    try {
      res.json(await getLiveMatches());
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/live/matches/:matchId', async (req, res) => {
    try {
      const result = await getLiveMatch(req.params.matchId);
      if (!result) return res.status(404).json({ error: 'Live match not found' });
      res.json(result);
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.get('/api/live/health', async (_req, res) => {
    try {
      res.json(await getBigBallsHealth());
    } catch (err) {
      return serverError(res, err);
    }
  });

  app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
    try {
      const match = await getMatchById(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found' });

      const action = req.body?.action || 'step';
      if (action === 'start') {
        startSimulator(req.params.id, config.simulatorIntervalMs);
        return res.json({ status: 'started', matchId: req.params.id, simulatorRunning: true });
      }
      if (action === 'stop') {
        stopSimulator(req.params.id);
        return res.json({ status: 'stopped', matchId: req.params.id, simulatorRunning: false });
      }
      if (action === 'reset') {
        const cycle = await resetCycle(req.params.id);
        return res.json({ status: 'reset', matchId: req.params.id, cycle });
      }
      if (action === 'end_innings') {
        const result = await triggerEndInnings(req.params.id);
        return res.json({ status: 'innings_ended', matchId: req.params.id, ...result });
      }
      const outcome = req.body?.outcome;
      if (outcome !== undefined && outcome !== null && !VALID_OUTCOMES.includes(String(outcome))) {
        return res.status(400).json({ error: `Invalid outcome. Allowed: ${VALID_OUTCOMES.join(', ')}` });
      }
      const ball = await stepSimulation(req.params.id, outcome !== undefined && outcome !== null ? String(outcome) : null);
      res.json({ status: 'stepped', ball });
    } catch (err) {
      return serverError(res, err);
    }
  });

  if (fs.existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  return app;
}

export async function startServer({ port = config.port, enableSimulator = config.enableSimulator } = {}) {
  await initDb();
  await initRedisPubSub();
  const app = createApp();
  const httpServer = http.createServer(app);
  const wss = attachWebSocketServer(httpServer);

  await new Promise((resolve) => httpServer.listen(port, resolve));
  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  console.log(`[Server] Krikbuzz Live listening on http://localhost:${actualPort}`);

  if (enableSimulator) {
    startSimulator('demo', config.simulatorIntervalMs);
    startBigBallsScheduler();
  }
  return { app, httpServer, wss, port: actualPort };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startServer().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}
