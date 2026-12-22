import test from 'node:test';
import assert from 'node:assert/strict';
import { stripThinking, isBlockVerdict, describeDelivery, generateBallCommentary } from '../server/ai.js';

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

test('describeDelivery and non-event commentary include shot, length/line, and fielding zone', async () => {
  const ball = { seq: 42, bowler: 'Kuldeep Yadav', batsman: 'Steve Smith', runs: 1, extras: 0, extraType: null, isWicket: false };
  const ctx = describeDelivery(ball);
  assert.ok(ctx.length && ctx.line && ctx.shot && ctx.zone);
  const text = await generateBallCommentary(ball);
  assert.ok(text.includes(ctx.zone), `expected zone "${ctx.zone}" in: ${text}`);
  assert.ok(text.includes('Steve Smith') && text.includes('Kuldeep Yadav'));
  assert.match(text, /^[A-Z]/, 'commentary must start with a capital letter');
  assert.match(text, /[.!?]$/);
});

test('lbw dismissal commentary avoids mismatched lofted shot zones', async () => {
  const lbw = { seq: 77, bowler: 'Pat Cummins', batsman: 'Virat Kohli', runs: 0, extras: 0, extraType: null, isWicket: true, wicketType: 'lbw' };
  const ctx = describeDelivery(lbw);
  assert.equal(ctx.zone, 'the stumps');
  const text = await generateBallCommentary(lbw);
  assert.match(text, /^[A-Z]/);
  assert.ok(!text.includes('pull shot') && !text.includes('mid-off'));
});
