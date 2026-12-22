import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePollInterval, remainingDailyBudget, utcQuotaDate } from '../server/bigballs.js';
import { config } from '../server/config.js';
import { getNextBallDelayMs } from '../server/simulator.js';

test('daily budget preserves its reserve and stops at the ceiling', () => {
  assert.equal(remainingDailyBudget(1000, 50, 949), 1);
  assert.equal(remainingDailyBudget(1000, 50, 950), 0);
  assert.equal(remainingDailyBudget(1000, 50, 1000), 0);
});

test('quota date rolls over at UTC midnight', () => {
  assert.equal(utcQuotaDate(Date.parse('2026-12-22T23:59:59.999Z')), '2026-12-22');
  assert.equal(utcQuotaDate(Date.parse('2026-12-23T00:00:00.000Z')), '2026-12-23');
});

test('adaptive polling slows as live match count grows and idles when no work remains', () => {
  const oneMatch = calculatePollInterval(1, 0, 86_400);
  const twoMatches = calculatePollInterval(2, 0, 86_400);
  assert.ok(oneMatch >= 15_000);
  assert.ok(twoMatches > oneMatch);
  assert.equal(calculatePollInterval(0, 0, 86_400), 3_600_000);
});

test('polling pauses at the reserved daily budget', () => {
  assert.equal(calculatePollInterval(1, 950, 43_200), 3_600_000);
});

test('demo defaults to spec-safe <=3s pacing and still supports realistic mode', () => {
  assert.equal(config.realisticPace, false);
  assert.equal(getNextBallDelayMs(null), 2000);
  const specSix = getNextBallDelayMs({ runs: 6, isLegal: true, isWicket: false, bowler: 'Jasprit Bumrah' }, { rand: 0.5 });
  assert.ok(specSix >= 2400 && specSix <= 2950);
  assert.equal(getNextBallDelayMs(null, { realisticPace: true }), 8000);
  const realisticSix = getNextBallDelayMs({ runs: 6, isLegal: true, isWicket: false, bowler: 'Jasprit Bumrah' }, { realisticPace: true, rand: 0.5 });
  assert.ok(realisticSix >= 21_000 && realisticSix <= 25_000);
});
