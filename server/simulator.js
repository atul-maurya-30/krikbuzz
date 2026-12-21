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
  saveInningsSummary
} from './db.js';
import { computeScoreboard, getBucket, scorePrediction } from './cricket.js';
import { generateBallCommentary, generateInningsSummary } from './ai.js';
import { broadcastToMatch } from './wsHub.js';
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
const TEAM_A_BOWLERS = ['Jasprit Bumrah', 'Arshdeep Singh', 'Kuldeep Yadav', 'Hardik Pandya'];
const TEAM_B_BOWLERS = ['Pat Cummins', 'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood'];
const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'run out'];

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

function pickOutcome() {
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

async function scoreCompletedOver(matchId, cycle, innings, over, cycleBalls) {
  const overBalls = cycleBalls.filter((b) => b.innings === innings && b.over === over);
  const overRuns = overBalls.reduce((sum, b) => sum + Number(b.runs || 0) + Number(b.extras || 0), 0);
  const actualBucket = getBucket(overRuns);

  const unscored = await getUnscoredPredictionsForOver(matchId, cycle, innings, over);
  if (unscored.length === 0) return;

  await Promise.all(
    unscored.map((pred) => markPredictionScored(pred.id, scorePrediction(pred.bucket, actualBucket)))
  );
  const leaderboard = await getLeaderboard(matchId);
  broadcastToMatch(matchId, { type: 'leaderboard', cycle, innings, over, actualBucket, overRuns, leaderboard });
}

async function advanceAndPrune(matchId) {
  const newCycle = await advanceMatchCycle(matchId);
  if (newCycle === null) return null;
  const keepFromCycle = newCycle - config.ballRetentionCycles + 1;
  pruneOldCycles(matchId, keepFromCycle).catch(() => {});
  broadcastToMatch(matchId, { type: 'match_reset', matchId, cycle: newCycle });
  return newCycle;
}

export function resetCycle(matchId = 'demo') {
  return withMatchLock(matchId, () => advanceAndPrune(matchId));
}

export function stepSimulation(matchId = 'demo') {
  return withMatchLock(matchId, async () => {
    const match = await getMatchById(matchId);
    if (!match) return null;

    let cycle = match.currentCycle;
    let balls = await getCycleBalls(matchId, cycle);
    let sb = computeScoreboard(balls, match);
    const maxOvers = match.oversPerInnings || config.demoOversPerInnings;

    const currentInn = sb.inningsList.find((i) => i.innings === sb.currentInnings);
    const inningsEnded = currentInn && (currentInn.legalBalls >= maxOvers * 6 || currentInn.wickets >= 10);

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
    const batsman = batsmenPool[Math.min(innStat.wickets, batsmenPool.length - 1)];
    const bowler = bowlersPool[(over - 1) % bowlersPool.length];
    const outcome = pickOutcome();

    const savedBall = await insertBallAtomic({
      matchId, cycle, innings, over, ballInOver, ...outcome, batsman, bowler, commentary: ''
    });
    if (!savedBall) return null;

    // Immediate broadcast (<1s) — never blocked by LLM commentary
    broadcastToMatch(matchId, { type: 'ball', ...savedBall });

    // Non-blocking AI commentary
    generateBallCommentary(savedBall)
      .then(async (commentary) => {
        await updateBallCommentary(matchId, savedBall.seq, commentary);
        broadcastToMatch(matchId, { type: 'commentary', seq: savedBall.seq, commentary });
      })
      .catch(() => {});

    const updatedBalls = [...balls, savedBall];
    const newLegal = innStat.legalBalls + (savedBall.isLegal ? 1 : 0);
    if (savedBall.isLegal && newLegal > 0 && newLegal % 6 === 0) {
      await scoreCompletedOver(matchId, cycle, innings, over, updatedBalls);
    }

    const newWickets = innStat.wickets + (savedBall.isWicket ? 1 : 0);
    if (newLegal >= maxOvers * 6 || newWickets >= 10) {
      const updatedSb = computeScoreboard(updatedBalls, match);
      const endedInn = updatedSb.inningsList.find((i) => i.innings === innings);
      if (endedInn) {
        generateInningsSummary(innings, endedInn, updatedSb.topBatsmen, updatedSb.topBowlers)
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
  const id = setInterval(() => {
    stepSimulation(matchId).catch((err) => console.error('[Simulator]', err.message));
  }, intervalMs);
  timers.set(matchId, id);
  console.log(`[Simulator] Running "${matchId}" every ${intervalMs}ms`);
}

export function stopSimulator(matchId = 'demo') {
  const id = timers.get(matchId);
  if (id) {
    clearInterval(id);
    timers.delete(matchId);
  }
}
