import WebSocket from 'ws';

const wsBase = (process.argv[2] || 'ws://localhost:3000').replace(/\/$/, '');
const httpBase = wsBase.replace(/^ws/, 'http');
const CLIENT_COUNT = 50;
const MATCH_ID = 'demo';

// Fetch current lastSeq so clients listen strictly for the NEXT live ball without dropping it
const mData = await (await fetch(`${httpBase}/api/matches`)).json();
const currentSeq = (mData.matches || []).find((m) => m.id === MATCH_ID)?.lastSeq || 0;

console.log(`Connecting ${CLIENT_COUNT} WS clients to ${wsBase}/ws?matchId=${MATCH_ID}&since=${currentSeq} ...`);

const clients = await Promise.all(
  Array.from({ length: CLIENT_COUNT }, (_, idx) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/ws?matchId=${MATCH_ID}&since=${currentSeq}`);
    ws.once('open', () => resolve({ idx, ws }));
    ws.once('error', reject);
  }))
);

console.log(`All ${clients.length} connected. Waiting for next live ball...`);

let firstSeenAt = null;
const results = await Promise.all(
  clients.map(({ idx, ws }) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ idx, seq: null, spreadMs: Infinity }), 10_000);
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          const now = Date.now();
          if (firstSeenAt === null) firstSeenAt = now;
          clearTimeout(timer);
          resolve({ idx, seq: msg.seq, spreadMs: now - firstSeenAt });
        }
      } catch {}
    });
  }))
);

clients.forEach(({ ws }) => ws.close());

const missed = results.filter((r) => r.seq === null);
const maxSpread = Math.max(...results.map((r) => r.spreadMs));

console.log(`Received by ${results.length - missed.length}/${CLIENT_COUNT} clients. Max fan-out spread: ${maxSpread}ms.`);
if (missed.length > 0 || maxSpread >= 1000) {
  process.exit(1);
}
console.log('50-client <1s fan-out check PASSED!');
