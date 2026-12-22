import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScoreboard, getBucket, scorePrediction } from '../server/cricket.js';
import { getNextBallDelayMs } from '../server/simulator.js';

test('computeScoreboard handles wides, no-balls, and legal-ball-only overs', () => {
  const balls = [
    { innings: 1, over: 1, ballInOver: 1, runs: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, batsman: 'Rohit', bowler: 'Starc' },
    { innings: 1, over: 1, ballInOver: 2, runs: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false, batsman: 'Rohit', bowler: 'Starc' },
    { innings: 1, over: 1, ballInOver: 2, runs: 1, extras: 1, extraType: 'noball', isLegal: false, isWicket: false, batsman: 'Rohit', bowler: 'Starc' },
    { innings: 1, over: 1, ballInOver: 2, runs: 2, extras: 0, extraType: null, isLegal: true, isWicket: false, batsman: 'Rohit', bowler: 'Starc' }
  ];
  const sb = computeScoreboard(balls);
  assert.equal(sb.runs, 9);
  assert.equal(sb.legalBalls, 2);
  assert.equal(sb.overs, '0.2');
  assert.equal(sb.runRate, '27.00');
  // Cricket law: Rohit faced 3 balls (legal 4, noball 1, legal 2); wide does NOT count
  assert.equal(sb.topBatsmen[0].runs, 7);
  assert.equal(sb.topBatsmen[0].balls, 3);
  assert.equal(sb.topBowlers[0].runs, 9);
  assert.equal(sb.topBowlers[0].legalBalls, 2);
});

test('prediction buckets and 10/3/0 scoring', () => {
  assert.equal(getBucket(0), '0-5');
  assert.equal(getBucket(5), '0-5');
  assert.equal(getBucket(6), '6-10');
  assert.equal(getBucket(10), '6-10');
  assert.equal(getBucket(11), '11+');

  assert.equal(scorePrediction('0-5', '0-5'), 10);
  assert.equal(scorePrediction('6-10', '6-10'), 10);
  assert.equal(scorePrediction('11+', '11+'), 10);
  assert.equal(scorePrediction('0-5', '6-10'), 3);
  assert.equal(scorePrediction('11+', '6-10'), 3);
  assert.equal(scorePrediction('0-5', '11+'), 0);
  assert.equal(scorePrediction('11+', '0-5'), 0);
});

test('nextPredictable allows Over 2 right after Over 1 ends and never emits Over 6 in a 5-over innings', () => {
  const over1Balls = Array.from({ length: 6 }, (_, i) => ({
    innings: 1, over: 1, ballInOver: i + 1, runs: 1, extras: 0, isLegal: true, isWicket: false, batsman: 'A', bowler: 'B'
  }));
  const afterOver1 = computeScoreboard(over1Balls, { oversPerInnings: 5 });
  assert.deepEqual(afterOver1.nextPredictable, { innings: 1, over: 2 });

  const over5Started = [
    ...Array.from({ length: 24 }, (_, i) => ({
      innings: 1, over: Math.floor(i / 6) + 1, ballInOver: (i % 6) + 1, runs: 1, extras: 0, isLegal: true, isWicket: false, batsman: 'A', bowler: 'B'
    })),
    { innings: 1, over: 5, ballInOver: 1, runs: 2, extras: 0, isLegal: true, isWicket: false, batsman: 'A', bowler: 'B' }
  ];
  const inOver5 = computeScoreboard(over5Started, { oversPerInnings: 5 });
  assert.deepEqual(inOver5.nextPredictable, { innings: 2, over: 1 });
});

test('getNextBallDelayMs applies ICC-scaled variable pacing within <= 2950ms in spec-safe mode', () => {
  const spinDot = getNextBallDelayMs({ bowler: 'Kuldeep Yadav', runs: 0, isWicket: false, isLegal: true, ballInOver: 2 }, { realisticPace: false, maxIntervalMs: 2950, rand: 0.5 });
  const paceDot = getNextBallDelayMs({ bowler: 'Jasprit Bumrah', runs: 0, isWicket: false, isLegal: true, ballInOver: 2 }, { realisticPace: false, maxIntervalMs: 2950, rand: 0.5 });
  const four = getNextBallDelayMs({ bowler: 'Jasprit Bumrah', runs: 4, isWicket: false, isLegal: true, ballInOver: 2 }, { realisticPace: false, maxIntervalMs: 2950, rand: 0.5 });
  const six = getNextBallDelayMs({ bowler: 'Jasprit Bumrah', runs: 6, isWicket: false, isLegal: true, ballInOver: 2 }, { realisticPace: false, maxIntervalMs: 2950, rand: 0.5 });
  const overEnd = getNextBallDelayMs({ bowler: 'Jasprit Bumrah', runs: 1, isWicket: false, isLegal: true, ballInOver: 6 }, { realisticPace: false, maxIntervalMs: 2950, rand: 0.5 });
  const wicketDrs = getNextBallDelayMs({ bowler: 'Jasprit Bumrah', runs: 0, isWicket: true, isLegal: true, ballInOver: 3 }, { realisticPace: false, maxIntervalMs: 2950, rand: 0.1 });

  assert.ok(spinDot >= 2400 && spinDot < paceDot && paceDot < four && four < six && six < overEnd && overEnd <= wicketDrs);
  assert.ok([spinDot, paceDot, four, six, overEnd, wicketDrs].every((ms) => ms <= 2950));

  const realSix = getNextBallDelayMs({ bowler: 'Jasprit Bumrah', runs: 6, isWicket: false, isLegal: true, ballInOver: 2 }, { realisticPace: true, rand: 0.5 });
  const realDrs = getNextBallDelayMs({ bowler: 'Jasprit Bumrah', runs: 0, isWicket: true, isLegal: true, ballInOver: 3 }, { realisticPace: true, rand: 0.1 });
  assert.ok(realSix >= 11_000 && realDrs >= 18_000);
});

test('innings-filtered computeScoreboard prevents Innings 1 batters leaking into Innings 2 summary', () => {
  const match = { teamA: 'India', teamB: 'Australia', oversPerInnings: 5 };
  const bothInnings = [
    { innings: 1, over: 1, ballInOver: 1, runs: 60, extras: 0, isLegal: true, isWicket: false, batsman: 'Shubman Gill', bowler: 'Pat Cummins' },
    { innings: 2, over: 1, ballInOver: 1, runs: 4, extras: 0, isLegal: true, isWicket: false, batsman: 'Mitchell Marsh', bowler: 'Jasprit Bumrah' }
  ];
  const inn2Only = bothInnings.filter((b) => Number(b.innings) === 2);
  const inn2Sb = computeScoreboard(inn2Only, match);
  assert.equal(inn2Sb.topBatsmen[0].name, 'Mitchell Marsh');
  assert.ok(!inn2Sb.topBatsmen.some((b) => b.name === 'Shubman Gill'));
  assert.equal(inn2Sb.topBowlers[0].name, 'Jasprit Bumrah');
});
