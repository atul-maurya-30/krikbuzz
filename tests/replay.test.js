import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { attachWebSocketServer, broadcastToMatch } from '../server/wsHub.js';

test('WS two-phase replay handles live ball arriving mid-query with zero gaps or duplicates', async () => {
  const httpServer = http.createServer();
  let emitMidReplay;

  const wss = attachWebSocketServer(httpServer, {
    matchChecker: async () => true,
    replayFetcher: async (_matchId, sinceSeq) => {
      // Simulate live ball arriving while async DB query is still in flight
      if (emitMidReplay) emitMidReplay();
      await new Promise((r) => setTimeout(r, 80));
      return [
        { seq: 11, innings: 1, over: 2, ballInOver: 5, runs: 1 },
        { seq: 12, innings: 1, over: 2, ballInOver: 6, runs: 4 },
        { seq: 13, innings: 1, over: 3, ballInOver: 1, runs: 6 }
      ].filter((b) => b.seq > sinceSeq);
    }
  });

  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();

  const received = [];
  const ws = new WebSocket(`ws://localhost:${port}/ws?matchId=race&since=10`);

  emitMidReplay = () => {
    // seq=13 duplicates DB replay (must be deduped); seq=14 is brand new (must arrive right after 13)
    broadcastToMatch('race', { type: 'ball', seq: 13, runs: 6 });
    broadcastToMatch('race', { type: 'ball', seq: 14, runs: 0 });
  };

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type === 'ball') received.push(msg.seq);
  });

  await new Promise((r) => setTimeout(r, 200));
  broadcastToMatch('race', { type: 'ball', seq: 15, runs: 2 });
  await new Promise((r) => setTimeout(r, 100));

  ws.close();
  wss.close();
  await new Promise((resolve) => httpServer.close(resolve));

  assert.deepEqual(received, [11, 12, 13, 14, 15]);
});
