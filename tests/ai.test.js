import test from 'node:test';
import assert from 'node:assert/strict';
import { stripThinking, isBlockVerdict, generateBallCommentary } from '../server/ai.js';
import { config } from '../server/config.js';

// Keep the ordinary unit tests deterministic and prevent calls to account APIs.
config.groq.apiKey = '';
config.gemini.apiKey = '';

test('stripThinking removes both closed and unclosed <think> blocks', () => {
  assert.equal(stripThinking('<think>internal reasoning</think>Clean answer.'), 'Clean answer.');
  assert.equal(stripThinking('Prefix <think>truncated reasoning without closing tag'), 'Prefix');
  assert.equal(stripThinking('<think>only truncated reasoning'), '');
});

test('isBlockVerdict handles quoted and formatted BLOCK verdicts', () => {
  assert.equal(isBlockVerdict('BLOCK'), true);
  assert.equal(isBlockVerdict('"BLOCK"'), true);
  assert.equal(isBlockVerdict('**BLOCK**'), true);
  assert.equal(isBlockVerdict('Verdict: block'), true);
  assert.equal(isBlockVerdict('ALLOW'), false);
  assert.equal(isBlockVerdict(null), false);
});

test('fallback commentary uses only supplied ball facts', async () => {
  const ball = { seq: 42, bowler: 'Kuldeep Yadav', batsman: 'Steve Smith', runs: 1, extras: 0, extraType: null, isWicket: false };
  const text = await generateBallCommentary(ball);
  assert.equal(text, "Steve Smith scores 1 run off Kuldeep Yadav's delivery.");
});

test('wicket fallback uses the supplied dismissal type only', async () => {
  const lbw = { seq: 77, bowler: 'Pat Cummins', batsman: 'Virat Kohli', runs: 0, extras: 0, extraType: null, isWicket: true, wicketType: 'lbw' };
  const text = await generateBallCommentary(lbw);
  assert.equal(text, "Virat Kohli is out lbw off Pat Cummins's delivery.");
});

test('AI commentary removes dash punctuation and keeps only one sentence', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = config.groq.apiKey;
  const originalModel = config.groq.commentaryModel;
  config.groq.apiKey = 'test-key';
  config.groq.commentaryModel = 'test-commentary-style-cleanup';
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: 'Kohli drives four, that shifts this over. Moreover, pressure rises now.' } }]
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  try {
    const commentary = await generateBallCommentary({
      seq: 78, innings: 1, over: 13, ballInOver: 4, batsman: 'Kohli', bowler: 'Starc',
      runs: 4, extras: 0, extraType: null, isLegal: true, isWicket: false
    });
    assert.equal(commentary, 'Kohli drives four, that shifts this over.');
    assert.ok(!/[\u2013\u2014]/.test(commentary));
  } finally {
    globalThis.fetch = originalFetch;
    config.groq.apiKey = originalKey;
    config.groq.commentaryModel = originalModel;
  }
});

test('AI commentary falls back to ball facts when it uses banned filler', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = config.groq.apiKey;
  const originalModel = config.groq.commentaryModel;
  config.groq.apiKey = 'test-key';
  config.groq.commentaryModel = 'test-commentary-banned-style';
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: 'Overall, Kohli makes a pivotal move.' } }]
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  try {
    const commentary = await generateBallCommentary({
      seq: 79, innings: 1, over: 13, ballInOver: 5, batsman: 'Kohli', bowler: 'Starc',
      runs: 4, extras: 0, extraType: null, isLegal: true, isWicket: false
    });
    assert.equal(commentary, "Kohli scores four off Starc's delivery.");
  } finally {
    globalThis.fetch = originalFetch;
    config.groq.apiKey = originalKey;
    config.groq.commentaryModel = originalModel;
  }
});

test('commentary capitalizes every sentence, uses a/an correctly, and avoids duplicate crisp', async () => {
  for (let seq = 1; seq <= 24; seq += 1) {
    const ball = { seq, bowler: 'Pat Cummins', batsman: 'Virat Kohli', runs: seq % 2 === 0 ? 4 : 0, extras: 0, extraType: null, isWicket: false };
    const text = await generateBallCommentary(ball);
    assert.ok(!/\bcrisp crisp\b/i.test(text), `duplicate crisp in: ${text}`);
    assert.ok(!/\ba [aeiou]/i.test(text), `wrong article in: ${text}`);
    assert.ok(!/toward back to/i.test(text), `awkward zone in: ${text}`);
    assert.ok(!/[.!?]\s+[a-z]/.test(text), `lowercase after sentence end in: ${text}`);
  }
});

test('AI commentary is requested for every delivery without a local daily cap', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = config.groq.apiKey;
  const originalModel = config.groq.commentaryModel;
  let requests = 0;
  config.groq.apiKey = 'test-key';
  config.groq.commentaryModel = 'test-commentary-all-balls';
  globalThis.fetch = async () => {
    requests += 1;
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Kohli nudges the ball for a single.' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  try {
    for (let seq = 1; seq <= 45; seq += 1) {
      const commentary = await generateBallCommentary({
        seq, innings: 1, over: 1, ballInOver: seq, batsman: 'Kohli', bowler: 'Starc',
        runs: 1, extras: 0, extraType: null, isLegal: true, isWicket: false
      });
      assert.equal(commentary, 'Kohli nudges the ball for a single.');
    }
    assert.equal(requests, 45);
  } finally {
    globalThis.fetch = originalFetch;
    config.groq.apiKey = originalKey;
    config.groq.commentaryModel = originalModel;
  }
});

test('Gemini provides commentary when the Groq request is rate limited', async () => {
  const originalFetch = globalThis.fetch;
  const originalGroqKey = config.groq.apiKey;
  const originalGeminiKey = config.gemini.apiKey;
  const originalModel = config.groq.commentaryModel;
  const calls = [];
  config.groq.apiKey = 'test-groq-key';
  config.gemini.apiKey = 'test-gemini-key';
  config.groq.commentaryModel = 'test-commentary-gemini-fallback';
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('generativelanguage.googleapis.com')) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Kohli works a single into the leg side.' }] } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return new Response('', { status: 429 });
  };

  try {
    const commentary = await generateBallCommentary({
      seq: 99, innings: 1, over: 2, ballInOver: 1, batsman: 'Kohli', bowler: 'Starc',
      runs: 1, extras: 0, extraType: null, isLegal: true, isWicket: false
    });
    assert.equal(commentary, 'Kohli works a single into the leg side.');
    assert.equal(calls.length, 2);
    assert.ok(calls[1].includes('generativelanguage.googleapis.com'));
  } finally {
    globalThis.fetch = originalFetch;
    config.groq.apiKey = originalGroqKey;
    config.gemini.apiKey = originalGeminiKey;
    config.groq.commentaryModel = originalModel;
  }
});
