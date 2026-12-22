import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

let handle;
let baseUrl;
let wsBaseUrl;
let closeDb;
let resetRateLimits;
let tempDbPath;
let stepSimulation;
let resetCycle;

test.before(async () => {
  // Isolate tests from .env live MongoDB Atlas & live Groq API keys
  tempDbPath = path.join(os.tmpdir(), `krikbuzz-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
  process.env.MONGODB_URI = '';
  process.env.SQLITE_PATH = tempDbPath;
  process.env.GROQ_API_KEY = '';
  process.env.GEMINI_API_KEY = '';
  process.env.REDIS_URL = '';
  process.env.NODE_ENV = 'test';
  process.env.DEMO_OVERS_PER_INNINGS = '5';
  process.env.BALL_RETENTION_CYCLES = '2';

  const indexMod = await import('../server/index.js');
  const dbMod = await import('../server/db.js');
  const rlMod = await import('../server/rateLimit.js');
  const simMod = await import('../server/simulator.js');

  closeDb = dbMod.closeDb;
  resetRateLimits = rlMod.resetRateLimits;
  stepSimulation = simMod.stepSimulation;
  resetCycle = simMod.resetCycle;

  handle = await indexMod.startServer({ port: 0, enableSimulator: false });
  baseUrl = `http://localhost:${handle.port}`;
  wsBaseUrl = `ws://localhost:${handle.port}`;
});

test.after(async () => {
  handle?.wss?.close();
  if (handle?.httpServer) {
    await new Promise((resolve) => handle.httpServer.close(resolve));
  }
  if (closeDb) await closeDb();
  for (const suffix of ['', '-shm', '-wal']) {
    try { fs.unlinkSync(`${tempDbPath}${suffix}`); } catch {}
  }
});

test('GET /api/health returns { status: "ok" } and malformed JSON returns JSON 400', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });

  const badJson = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad json'
  });
  assert.equal(badJson.status, 400);
  assert.deepEqual(await badJson.json(), { error: 'Invalid JSON body' });
});

test('Auth validation, fan role enforcement, and /simulate 401/403/200', async () => {
  const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 12345 })
  });
  assert.equal(badLogin.status, 400);

  const unauthSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, { method: 'POST' });
  assert.equal(unauthSim.status, 401);

  const email = `fan_${Date.now()}@test.com`;
  const signup = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123', name: 'Test Fan', role: 'admin' })
  });
  assert.equal(signup.status, 201);
  const signupData = await signup.json();
  assert.equal(signupData.user.role, 'fan');
  assert.equal(signupData.user.password_hash, undefined);

  const fanSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${signupData.token}` }
  });
  assert.equal(fanSim.status, 403);

  const adminData = await (await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@123' })
  })).json();
  assert.equal(adminData.user.role, 'admin');

  const adminSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminData.token}` },
    body: JSON.stringify({ action: 'step', outcome: '4' })
  });
  assert.equal(adminSim.status, 200);
  const simData = await adminSim.json();
  assert.ok(simData.ball.seq >= 1);
  assert.equal(simData.ball.runs, 4);

  const badOutcome = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminData.token}` },
    body: JSON.stringify({ action: 'step', outcome: 'INVALID' })
  });
  assert.equal(badOutcome.status, 400);
});

test('Matches, balls replay endpoint, Ask length cap, and unknown WS matchId closes 4404', async () => {
  const mData = await (await fetch(`${baseUrl}/api/matches`)).json();
  const demo = mData.matches.find((m) => m.id === 'demo');
  assert.ok(demo);
  assert.equal(typeof demo.simulatorRunning, 'boolean');

  const liveResponse = await fetch(`${baseUrl}/api/live/matches`);
  assert.equal(liveResponse.status, 200);
  const liveData = await liveResponse.json();
  assert.ok(Array.isArray(liveData.matches));
  assert.equal(typeof liveData.stale, 'boolean');
  const liveHealth = await (await fetch(`${baseUrl}/api/live/health`)).json();
  assert.equal(typeof liveHealth.used_today, 'number');
  assert.equal(typeof liveHealth.remaining_budget, 'number');

  const bData = await (await fetch(`${baseUrl}/api/matches/demo/balls?since=0`)).json();
  assert.ok(Array.isArray(bData.balls) && bData.balls.length >= 1);

  const bigAsk = await fetch(`${baseUrl}/api/matches/demo/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'x'.repeat(301) })
  });
  assert.equal(bigAsk.status, 400);

  const askRes = await fetch(`${baseUrl}/api/matches/demo/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'Who is the top scorer?' })
  });
  assert.equal(askRes.status, 200);
  const askData = await askRes.json();
  assert.ok(typeof askData.answer === 'string' && askData.answer.length > 5);

  const closeCode = await new Promise((resolve) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=missing-match&since=0`);
    ws.once('close', (code) => resolve(code));
  });
  assert.equal(closeCode, 4404);
});

test('Predictions: over > oversPerInnings 400, locked 409, valid 201, duplicate 409, cycle reset race-safe & monotonic', async () => {
  const { token: fanToken, user: fanUser } = await (await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'fan@krikbuzz.live', password: 'Fan@123' })
  })).json();

  const outOfBounds = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 6, bucket: '6-10' })
  });
  assert.equal(outOfBounds.status, 400);

  const locked = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' })
  });
  assert.equal(locked.status, 409);

  const ok = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 3, bucket: '6-10' })
  });
  assert.equal(ok.status, 201);

  const dup = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 3, bucket: '11+' })
  });
  assert.equal(dup.status, 409);

  const lbRes = await (await fetch(`${baseUrl}/api/matches/demo/leaderboard`)).json();
  assert.ok(Array.isArray(lbRes.leaderboard));

  // Finish Over 1 (5 left), Over 2 (6), and Over 3 (6) with 1-run legal balls -> Over 3 = 6 runs ("6-10") => +10 pts
  const { token: adminToken } = await (await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@123' })
  })).json();
  for (let i = 0; i < 17; i++) {
    const stepRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'step', outcome: '1' })
    });
    assert.equal(stepRes.status, 200);
  }
  const scoredLb = await (await fetch(`${baseUrl}/api/matches/demo/leaderboard`)).json();
  const fanRow = scoredLb.leaderboard.find((row) => row.userId === fanUser.id);
  assert.ok(fanRow, 'Predicted fan should appear on leaderboard');
  assert.equal(fanRow.points, 10);
  assert.equal(fanRow.exactHits, 1);

  // Concurrent stepSimulation + resetCycle must serialize cleanly and keep seq monotonic
  const beforeBalls = await (await fetch(`${baseUrl}/api/matches/demo/balls?since=0`)).json();
  const lastSeqBefore = beforeBalls.balls[beforeBalls.balls.length - 1].seq;

  await Promise.all([stepSimulation('demo'), resetCycle('demo'), stepSimulation('demo')]);
  await resetCycle('demo');
  await stepSimulation('demo');
  await resetCycle('demo');
  const finalBall = await stepSimulation('demo');
  assert.ok(finalBall.seq > lastSeqBefore);

  // Old cycle 1 balls should have been pruned with BALL_RETENTION_CYCLES=2
  const retained = await (await fetch(`${baseUrl}/api/matches/demo/balls?since=0`)).json();
  assert.ok(retained.balls.every((b) => b.cycle >= finalBall.cycle - 1));
});

test('Fan chat: 400 validation does not consume rate limit; 422 abuse & 429 rate limit work', async () => {
  resetRateLimits();
  const missingChat = await fetch(`${baseUrl}/api/matches/missing-match/chat`);
  assert.equal(missingChat.status, 404);

  const email = `chat_${Date.now()}@test.com`;
  const { token } = await (await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123', name: 'Chat Tester' })
  })).json();

  // 5 invalid empty requests must NOT burn the 5-message rate-limit quota
  for (let i = 0; i < 5; i++) {
    const empty = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: '   ' })
    });
    assert.equal(empty.status, 400);
  }

  const oversized = await fetch(`${baseUrl}/api/matches/demo/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text: 'a'.repeat(501) })
  });
  assert.equal(oversized.status, 400);

  const abuse = await fetch(`${baseUrl}/api/matches/demo/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text: 'you are an idiot' })
  });
  assert.equal(abuse.status, 422);

  // Fresh user for pure 5-message rate-limit verification
  const email2 = `rl_${Date.now()}@test.com`;
  const { token: token2 } = await (await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email2, password: 'Password123', name: 'Rate Tester' })
  })).json();

  for (let i = 0; i < 5; i++) {
    const r = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token2}` },
      body: JSON.stringify({ text: `Nice shot India ${i}!` })
    });
    assert.equal(r.status, 201);
    const body = await r.json();
    assert.equal(body.message.userRole, 'fan');
  }
  const rateLimited = await fetch(`${baseUrl}/api/matches/demo/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token2}` },
    body: JSON.stringify({ text: 'One too many messages' })
  });
  assert.equal(rateLimited.status, 429);
});

test('WebSocket 50-client <1s fan-out and strictly increasing replay ordering', async () => {
  const { token: adminToken } = await (await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@123' })
  })).json();

  const mData = await (await fetch(`${baseUrl}/api/matches`)).json();
  const currentSeq = mData.matches.find((m) => m.id === 'demo')?.lastSeq || 0;

  const clients = await Promise.all(
    Array.from({ length: 50 }, () => new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=${currentSeq}`);
      ws.once('open', () => resolve(ws));
      ws.once('error', reject);
    }))
  );

  const start = Date.now();
  const waiters = clients.map((ws) => new Promise((resolve) => {
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') resolve({ seq: msg.seq, ms: Date.now() - start });
    });
  }));

  await fetch(`${baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: 'step' })
  });

  const results = await Promise.all(waiters);
  assert.equal(results.length, 50);
  assert.ok(results.every((r) => r.ms < 1000));
  clients.forEach((ws) => ws.close());

  const replayed = await new Promise((resolve) => {
    const seqs = [];
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=0`);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') seqs.push(msg.seq);
    });
    setTimeout(() => {
      ws.close();
      resolve(seqs);
    }, 250);
  });
  assert.ok(replayed.length >= 2);
  for (let i = 1; i < replayed.length; i++) {
    assert.ok(replayed[i] > replayed[i - 1], 'Replayed seq must be strictly increasing');
  }
});
