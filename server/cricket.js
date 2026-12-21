// Krikbuzz Live — Cricket Domain Engine · Created by Atul (India AI Open · Round 2, Dec 2026)
export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

export function getBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted, actual) {
  if (predicted === actual) return 10;
  const diff = Math.abs(VALID_BUCKETS.indexOf(predicted) - VALID_BUCKETS.indexOf(actual));
  return diff === 1 ? 3 : 0;
}

export function computeScoreboard(balls, match = {}) {
  const inningsMap = new Map();
  const batsmen = new Map();
  const bowlers = new Map();

  for (const ball of balls) {
    const inn = Number(ball.innings || 1);
    if (!inningsMap.has(inn)) {
      inningsMap.set(inn, {
        innings: inn,
        battingTeam: inn === 1 ? (match.teamA || 'India') : (match.teamB || 'Australia'),
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        totalDeliveries: 0,
        overs: '0.0',
        runRate: '0.00'
      });
    }

    const st = inningsMap.get(inn);
    const totalRuns = Number(ball.runs || 0) + Number(ball.extras || 0);
    st.runs += totalRuns;
    st.totalDeliveries += 1;
    if (ball.isWicket) st.wickets += 1;
    if (ball.isLegal !== false) st.legalBalls += 1;

    st.overs = `${Math.floor(st.legalBalls / 6)}.${st.legalBalls % 6}`;
    st.runRate = st.legalBalls > 0 ? ((st.runs / st.legalBalls) * 6).toFixed(2) : '0.00';

    if (ball.batsman) {
      if (!batsmen.has(ball.batsman)) {
        batsmen.set(ball.batsman, { name: ball.batsman, runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
      }
      const b = batsmen.get(ball.batsman);
      b.runs += Number(ball.runs || 0);
      // Cricket law: wides do NOT count as balls faced; no-balls DO count
      if (ball.extraType !== 'wide') b.balls += 1;
      if (ball.runs === 4) b.fours += 1;
      if (ball.runs === 6) b.sixes += 1;
      if (ball.isWicket) b.out = true;
    }

    if (ball.bowler) {
      if (!bowlers.has(ball.bowler)) {
        bowlers.set(ball.bowler, { name: ball.bowler, runs: 0, legalBalls: 0, wickets: 0 });
      }
      const bw = bowlers.get(ball.bowler);
      bw.runs += totalRuns;
      if (ball.isLegal !== false) bw.legalBalls += 1;
      if (ball.isWicket) bw.wickets += 1;
    }
  }

  const inningsList = Array.from(inningsMap.values()).sort((a, b) => a.innings - b.innings);
  const current = inningsList[inningsList.length - 1] || {
    innings: 1,
    battingTeam: match.teamA || 'India',
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    totalDeliveries: 0,
    overs: '0.0',
    runRate: '0.00'
  };

  const currentOver = Math.floor(current.legalBalls / 6) + 1;
  const maxOvers = Number(match.oversPerInnings || 5);
  const currentInningsEnded = current.legalBalls >= maxOvers * 6 || current.wickets >= 10;

  let nextPredictable = null;
  if (!currentInningsEnded) {
    const startedCurrentOver = balls.some(
      (b) => Number(b.innings || 1) === current.innings && Number(b.over) === currentOver
    );
    const candidateOver = startedCurrentOver ? currentOver + 1 : currentOver;
    if (candidateOver <= maxOvers) {
      nextPredictable = { innings: current.innings, over: candidateOver };
    } else if (current.innings === 1) {
      nextPredictable = { innings: 2, over: 1 };
    }
  } else if (current.innings === 1) {
    nextPredictable = { innings: 2, over: 1 };
  }

  const topBatsmen = Array.from(batsmen.values())
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const topBowlers = Array.from(bowlers.values())
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);

  return {
    currentInnings: current.innings,
    currentOver,
    nextPredictable,
    runs: current.runs,
    wickets: current.wickets,
    legalBalls: current.legalBalls,
    overs: current.overs,
    runRate: current.runRate,
    battingTeam: current.battingTeam,
    inningsList,
    topBatsmen,
    topBowlers,
    lastBall: balls[balls.length - 1] || null
  };
}
