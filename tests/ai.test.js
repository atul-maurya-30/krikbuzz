import test from 'node:test';
import assert from 'node:assert/strict';
import { stripThinking, isBlockVerdict } from '../server/ai.js';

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
