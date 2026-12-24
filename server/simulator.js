import {
  getMatchById,
  getCycleBalls,
  insertBallAtomic,
  advanceMatchCycle,
  pruneOldCycles,
  updateBallCommentary,
  getUnscoredPredictionsForOver,
  markPredictionScored,
  getLeaderboard,
  clearChatMessages,
  saveInningsSummary
} from './db.js';
import { computeScoreboard, getBucket, scorePrediction } from './cricket.js';
import { generateBallCommentary, generateInningsSummary } from './ai.js';
import { broadcastToMatch, acquireSimulatorLease } from './wsHub.js';
import { config } from './config.js';

const TEAM_A_BATSMEN = [
  'Rohit Sharma', 'Shubman Gill', 'Virat Kohli', 'Suryakumar Yadav',
  'Rishabh Pant', 'Hardik Pandya', 'Ravindra Jadeja', 'Axar Patel',
  'Kuldeep Yadav', 'Jasprit Bumrah', 'Arshdeep Singh'
];
const TEAM_B_BATSMEN = [
  'Travis Head', 'Mitchell Marsh', 'Steve Smith', 'Glenn Maxwell',
  'Marcus Stoinis', 'Tim David', 'Josh Inglis', 'Pat Cummins',
  'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood'
];
const TEAM_A_BOWLERS = ['Jasprit Bumrah', 'Arshdeep Singh', 'Kuldeep Yadav', 'Hardik Pandya', 'Ravindra Jadeja'];
const TEAM_B_BOWLERS = ['Pat Cummins', 'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood', 'Glenn Maxwell'];
const SPIN_BOWLERS = new Set(['Kuldeep Yadav', 'Adam Zampa', 'Ravindra Jadeja', 'Glenn Maxwell']);
const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'run out'];

function pickInRange(min, max, rand) {
  const r = typeof rand === 'number' ? rand : Math.random();
  return Math.round(min + r * (max - min));
}

export function getNextBallDelayMs(
  ball,
  { realisticPace = config.realisticPace, maxIntervalMs = config.simulatorIntervalMs, rand } = {}
) {
  if (!ball) return realisticPace ? 8000 : Math.min(2000, maxIntervalMs);

  const isSpin = SPIN_BOWLERS.has(ball.bowler);
  const isOverComplete = ball.isLegal !== false && ball.ballInOver === 6;
  const r = typeof rand === 'number' ? rand : Math.random();

  let delay;
  if (ball.isWicket) {
    const isDrsReview = r < 0.3;
    delay = realisticPace
      ? (isDrsReview ? pickInRange(30_000, 35_000, r) : pickInRange(25_000, 30_000, r))
      : (isDrsReview ? 2950 : pickInRange(2920, 2950, r));
  } else if (ball.runs === 6) {
    delay = realisticPace ? pickInRange(21_000, 25_000, r) : pickInRange(2850, 2920, r);
  } else if (ball.runs === 4) {
    delay = realisticPace ? pickInRange(18_000, 21_000, r) : pickInRange(2750, 2850, r);
  } else if (isOverComplete) {
    delay = realisticPace ? pickInRange(22_000, 26_000, r) : pickInRange(2920, 2950, r);
  } else if (ball.extraType || ball.runs === 2) {
    delay = realisticPace ? pickInRange(16_000, 19_000, r) : pickInRange(2650, 2750, r);
  } else if (isSpin) {
    delay = realisticPace ? pickInRange(10_000, 13_000, r) : pickInRange(2400, 2550, r);
  } else {
    delay = realisticPace ? pickInRange(14_000, 17_000, r) : pickInRange(2550, 2700, r);
  }

  return realisticPace ? delay : Math.min(delay, maxIntervalMs);
}

const timers = new Map();
const matchQueues = new Map();

function withMatchLock(matchId, fn) {
  const prev = matchQueues.get(matchId) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  matchQueues.set(matchId, next);
  next.finally(() => {
    if (matchQueues.get(matchId) === next) matchQueues.delete(matchId);
  });
  return next;
}

export const VALID_OUTCOMES = ['0', '1', '2', '4', '6', 'W', 'WD', 'NB'];

function resolveOutcome(forcedOutcome) {
  if (forcedOutcome === 'W') {
    return { runs: 0, extras: 0, extraType: null, isLegal: true, isWicket: true, wicketType: WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)] };
  }
  if (forcedOutcome === 'WD') {
    return { runs: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false };
  }
  if (forcedOutcome === 'NB') {
    return { runs: 1, extras: 1, extraType: 'noball', isLegal: false, isWicket: false };
  }
  if (forcedOutcome !== null && forcedOutcome !== undefined) {
    return { runs: Number(forcedOutcome), extras: 0, extraType: null, isLegal: true, isWicket: false };
  }
  const r = Math.random();
  if (r < 0.25) return { runs: 0, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.55) return { runs: 1, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.68) return { runs: 2, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.82) return { runs: 4, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.90) return { runs: 6, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.94) return { runs: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false };
  if (r < 0.96) return { runs: 1, extras: 1, extraType: 'noball', isLegal: false, isWicket: false };
  return {
    runs: 0, extras: 0, extraType: null, isLegal: true, isWicket: true,
    wicketType: WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)]
  };
}

function deriveNextStriker(inningsBalls, batsmenPool) {
  let striker = batsmenPool[0];
  let nonStriker = batsmenPool[1];
  let nextIdx = 2;
  let legalCount = 0;

  for (const b of inningsBalls) {
    if (b.isWicket) {
      striker = batsmenPool[Math.min(nextIdx, batsmenPool.length - 1)];
      nextIdx += 1;
    } else if (b.isLegal !== false && (b.runs % 2 === 1)) {
      [striker, nonStriker] = [nonStriker, striker];
    }
    if (b.isLegal !== false) {
      legalCount += 1;
      if (legalCount % 6 === 0) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }
  }
  return striker;
}

async function scoreCompletedOver(matchId, cycle, innings, over, cycleBalls) {
  const overBalls = cycleBalls.filter((b) => b.innings === innings && b.over === over);
  const overRuns = overBalls.reduce((sum, b) => sum + Number(b.runs || 0) + Number(b.extras || 0), 0);
  const actualBucket = getBucket(overRuns);

  const unscored = await getUnscoredPredictionsForOver(matchId, cycle, innings, over);
  if (unscored.length === 0) return;

  await Promise.all(
    unscored.map((pred) => markPredictionScored(pred.id, scorePrediction(pred.bucket, actualBucket)))
  );
  const leaderboard = await getLeaderboard(matchId, cycle);
  broadcastToMatch(matchId, { type: 'leaderboard', cycle, innings, over, actualBucket, overRuns, leaderboard });
}

function hydrateCommentary(matchId, savedBall) {
  generateBallCommentary(savedBall)
    .then(async (commentary) => {
      await updateBallCommentary(matchId, savedBall.seq, commentary);
      broadcastToMatch(matchId, { type: 'commentary', seq: savedBall.seq, commentary });
    })
    .catch(() => {});
}

async function advanceAndPrune(matchId) {
  const newCycle = await advanceMatchCycle(matchId);
  if (newCycle === null) return null;
  const keepFromCycle = newCycle - config.ballRetentionCycles + 1;
  pruneOldCycles(matchId, keepFromCycle).catch(() => {});
  clearChatMessages(matchId).catch(() => {});
  broadcastToMatch(matchId, { type: 'match_reset', matchId, cycle: newCycle });
  return newCycle;
}

export function resetCycle(matchId = 'demo') {
  return withMatchLock(matchId, () => advanceAndPrune(matchId));
}

export function isSimulatorRunning(matchId = 'demo') {
  return timers.has(matchId);
}

function getInningsSummaryStats(balls, match, innings) {
  const innBalls = balls.filter((b) => Number(b.innings || 1) === Number(innings));
  const innSb = computeScoreboard(innBalls, match);
  const innStat = innSb.inningsList.find((i) => i.innings === Number(innings)) || null;
  return { innStat, topBatsmen: innSb.topBatsmen, topBowlers: innSb.topBowlers };
}

export function triggerEndInnings(matchId = 'demo') {
  return withMatchLock(matchId, async () => {
    const match = await getMatchById(matchId);
    if (!match) return null;
    const cycle = match.currentCycle;
    const balls = await getCycleBalls(matchId, cycle);
    const sb = computeScoreboard(balls, match);
    const { innStat: currentInn, topBatsmen, topBowlers } = getInningsSummaryStats(balls, match, sb.currentInnings);

    if (currentInn) {
      generateInningsSummary(sb.currentInnings, currentInn, topBatsmen, topBowlers)
        .then(async (summary) => {
          await saveInningsSummary(matchId, cycle, sb.currentInnings, summary);
          broadcastToMatch(matchId, { type: 'summary', cycle, innings: sb.currentInnings, summary });
        })
        .catch(() => {});
    }

    if (sb.currentInnings === 1) {
      // Immediately start Innings 2 with first ball so UI transitions cleanly
      const bowler = TEAM_A_BOWLERS[0];
      const batsman = TEAM_B_BATSMEN[0];
      const savedBall = await insertBallAtomic({
        matchId, cycle, innings: 2, over: 1, ballInOver: 1,
        ...resolveOutcome('0'), batsman, bowler, commentary: ''
      });
      if (savedBall) {
        broadcastToMatch(matchId, { type: 'ball', ...savedBall });
        hydrateCommentary(matchId, savedBall);
      }
      return { endedInnings: 1, nextInnings: 2 };
    }

    const newCycle = await advanceAndPrune(matchId);
    return { endedInnings: 2, newCycle };
  });
}

export function stepSimulation(matchId = 'demo', forcedOutcome = null) {
  return withMatchLock(matchId, async () => {
    const match = await getMatchById(matchId);
    if (!match) return null;

    let cycle = match.currentCycle;
    let balls = await getCycleBalls(matchId, cycle);
    let sb = computeScoreboard(balls, match);
    const maxOvers = match.oversPerInnings || config.demoOversPerInnings;

    const currentInn = sb.inningsList.find((i) => i.innings === sb.currentInnings);
    const firstInn = sb.inningsList.find((i) => i.innings === 1);
    const chaseComplete = sb.currentInnings === 2 && firstInn && currentInn && currentInn.runs >= firstInn.runs + 1;
    const inningsEnded = currentInn && (currentInn.legalBalls >= maxOvers * 6 || currentInn.wickets >= 10 || chaseComplete);

    let innings = sb.currentInnings;
    if (inningsEnded) {
      if (innings === 1) {
        innings = 2;
      } else {
        // Keep seq strictly monotonic across infinite loops by bumping cycle only
        cycle = await advanceAndPrune(matchId);
        if (cycle === null) return null;
        balls = [];
        sb = computeScoreboard(balls, match);
        innings = 1;
      }
    }

    const innStat = sb.inningsList.find((i) => i.innings === innings) || { legalBalls: 0, wickets: 0 };
    const over = Math.floor(innStat.legalBalls / 6) + 1;
    const ballInOver = (innStat.legalBalls % 6) + 1;

    const batsmenPool = innings === 1 ? TEAM_A_BATSMEN : TEAM_B_BATSMEN;
    const bowlersPool = innings === 1 ? TEAM_B_BOWLERS : TEAM_A_BOWLERS;
    const inningsBalls = balls.filter((b) => Number(b.innings || 1) === innings);
    const batsman = deriveNextStriker(inningsBalls, batsmenPool);
    const bowler = bowlersPool[(over - 1) % bowlersPool.length];
    const outcome = resolveOutcome(forcedOutcome);

    const savedBall = await insertBallAtomic({
      matchId, cycle, innings, over, ballInOver, ...outcome, batsman, bowler, commentary: ''
    });
    if (!savedBall) return null;

    // Immediate broadcast (<1s) — never blocked by LLM commentary
    broadcastToMatch(matchId, { type: 'ball', ...savedBall });
    hydrateCommentary(matchId, savedBall);

    const updatedBalls = [...balls, savedBall];
    const newLegal = innStat.legalBalls + (savedBall.isLegal ? 1 : 0);
    if (savedBall.isLegal && newLegal > 0 && newLegal % 6 === 0) {
      await scoreCompletedOver(matchId, cycle, innings, over, updatedBalls);
    }

    const newWickets = innStat.wickets + (savedBall.isWicket ? 1 : 0);
    const newRuns = Number(innStat.runs || 0) + Number(savedBall.runs || 0) + Number(savedBall.extras || 0);
    const hitTarget = innings === 2 && firstInn && newRuns >= firstInn.runs + 1;
    if (newLegal >= maxOvers * 6 || newWickets >= 10 || hitTarget) {
      const { innStat: endedInn, topBatsmen, topBowlers } = getInningsSummaryStats(updatedBalls, match, innings);
      if (endedInn) {
        generateInningsSummary(innings, endedInn, topBatsmen, topBowlers)
          .then(async (summary) => {
            await saveInningsSummary(matchId, cycle, innings, summary);
            broadcastToMatch(matchId, { type: 'summary', cycle, innings, summary });
          })
          .catch(() => {});
      }
    }

    return savedBall;
  });
}

export function startSimulator(matchId = 'demo', intervalMs = config.simulatorIntervalMs) {
  if (timers.has(matchId)) return;

  function schedule(delayMs) {
    const id = setTimeout(async () => {
      if (!timers.has(matchId)) return;
      let nextDelay = config.realisticPace ? 10_000 : intervalMs;
      try {
        // Keep the lease TTL longer than the max realistic ball sleep (35s) so a sleeping leader never gets preempted.
        const isLeader = await acquireSimulatorLease(45_000);
        if (isLeader) {
          const savedBall = await stepSimulation(matchId);
          nextDelay = getNextBallDelayMs(savedBall, {
            realisticPace: config.realisticPace,
            maxIntervalMs: intervalMs
          });
          await acquireSimulatorLease(Math.max(45_000, nextDelay + 15_000));
        }
      } catch (err) {
        console.error('[Simulator]', err.message);
      }
      if (timers.has(matchId)) {
        schedule(nextDelay);
      }
    }, delayMs);
    timers.set(matchId, id);
  }

  schedule(config.realisticPace ? getNextBallDelayMs(null) : Math.min(1500, intervalMs));
  console.log(`[Simulator] Running "${matchId}" (variable pace, max ${intervalMs}ms, realistic=${config.realisticPace})`);
}

export function stopSimulator(matchId = 'demo') {
  const id = timers.get(matchId);
  if (id) {
    clearTimeout(id);
    timers.delete(matchId);
  }
}
