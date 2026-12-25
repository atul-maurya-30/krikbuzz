export function calcStrikeRate(runs, balls) {
  if (!balls) return '0.00';
  return ((runs / balls) * 100).toFixed(2);
}

export function calcEconomy(runs, legalBalls) {
  if (!legalBalls) return '0.00';
  return ((runs / legalBalls) * 6).toFixed(2);
}

export function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function computeInningsBreakdown(innBalls) {
  const battersMap = new Map();
  const bowlersMap = new Map();
  const overRunsByBowler = new Map();
  const activeBattersOrder = [];
  const extras = { total: 0, wides: 0, noballs: 0 };

  for (const ball of innBalls) {
    const extraRuns = Number(ball.extras || 0);
    const totalRuns = Number(ball.runs || 0) + extraRuns;
    extras.total += extraRuns;
    if (ball.extraType === 'wide') extras.wides += extraRuns || 1;
    if (ball.extraType === 'noball') extras.noballs += extraRuns || 1;

    if (ball.batsman) {
      if (!battersMap.has(ball.batsman)) {
        battersMap.set(ball.batsman, { name: ball.batsman, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, wicketType: null });
        activeBattersOrder.push(ball.batsman);
      }
      const b = battersMap.get(ball.batsman);
      b.runs += Number(ball.runs || 0);
      if (ball.extraType !== 'wide') b.balls += 1;
      if (ball.runs === 4) b.fours += 1;
      if (ball.runs === 6) b.sixes += 1;
      if (ball.isWicket) {
        b.out = true;
        b.wicketType = ball.wicketType || 'out';
      }
    }

    if (ball.bowler) {
      if (!bowlersMap.has(ball.bowler)) {
        bowlersMap.set(ball.bowler, { name: ball.bowler, runs: 0, legalBalls: 0, wickets: 0, maidens: 0 });
      }
      const bw = bowlersMap.get(ball.bowler);
      bw.runs += totalRuns;
      if (ball.isLegal !== false) bw.legalBalls += 1;
      if (ball.isWicket) bw.wickets += 1;

      const ovKey = `${ball.over}:${ball.bowler}`;
      if (!overRunsByBowler.has(ovKey)) {
        overRunsByBowler.set(ovKey, { bowler: ball.bowler, runs: 0, legal: 0 });
      }
      const ovEntry = overRunsByBowler.get(ovKey);
      ovEntry.runs += totalRuns;
      if (ball.isLegal !== false) ovEntry.legal += 1;
    }
  }

  for (const ovEntry of overRunsByBowler.values()) {
    if (ovEntry.legal === 6 && ovEntry.runs === 0) {
      const bw = bowlersMap.get(ovEntry.bowler);
      if (bw) bw.maidens += 1;
    }
  }

  return {
    batters: activeBattersOrder.map((name) => battersMap.get(name)),
    bowlers: Array.from(bowlersMap.values()),
    battersMap,
    bowlersMap,
    activeBattersOrder,
    extras
  };
}

export function computeMatchView(balls, match) {
  const maxOvers = Number(match?.oversPerInnings || 5);
  const inningsMap = new Map();

  for (const ball of balls) {
    const inn = Number(ball.innings || 1);
    if (!inningsMap.has(inn)) {
      inningsMap.set(inn, {
        innings: inn,
        battingTeam: inn === 1 ? (match?.teamA || 'India') : (match?.teamB || 'Australia'),
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        balls: []
      });
    }
    const st = inningsMap.get(inn);
    st.runs += Number(ball.runs || 0) + Number(ball.extras || 0);
    if (ball.isWicket) st.wickets += 1;
    if (ball.isLegal !== false) st.legalBalls += 1;
    st.overs = formatOvers(st.legalBalls);
    st.balls.push(ball);
  }

  const rawInningsList = Array.from(inningsMap.values()).sort((a, b) => a.innings - b.innings);
  const inningsList = rawInningsList.map((st) => {
    const bd = computeInningsBreakdown(st.balls);
    const rr = st.legalBalls > 0 ? ((st.runs / st.legalBalls) * 6).toFixed(2) : '0.00';
    return {
      innings: st.innings,
      battingTeam: st.battingTeam,
      runs: st.runs,
      wickets: st.wickets,
      legalBalls: st.legalBalls,
      overs: st.overs,
      runRate: rr,
      batters: bd.batters,
      bowlers: bd.bowlers,
      extras: bd.extras
    };
  });

  const cur = rawInningsList[rawInningsList.length - 1] || {
    innings: 1,
    battingTeam: match?.teamA || 'India',
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    balls: []
  };

  // Derive current striker, non-striker, and bowler strictly from the active innings balls
  const { battersMap, bowlersMap, activeBattersOrder } = computeInningsBreakdown(cur.balls);

  const lastBall = cur.balls[cur.balls.length - 1] || null;
  const notOutBatters = activeBattersOrder
    .map((name) => battersMap.get(name))
    .filter((b) => b && !b.out);

  // Striker first (most recently on strike), then non-striker
  let striker = null;
  let nonStriker = null;
  if (lastBall?.batsman && battersMap.has(lastBall.batsman) && !battersMap.get(lastBall.batsman).out) {
    striker = battersMap.get(lastBall.batsman);
    nonStriker = notOutBatters.find((b) => b.name !== striker.name) || null;
  } else {
    striker = notOutBatters[notOutBatters.length - 1] || battersMap.get(activeBattersOrder[activeBattersOrder.length - 1]) || null;
    nonStriker = notOutBatters.filter((b) => b.name !== striker?.name)[0] || null;
  }

  const currentBowler = lastBall?.bowler ? bowlersMap.get(lastBall.bowler) || null : null;

  // Current active over balls & runs
  const currentOverNumber = Math.floor(cur.legalBalls / 6) + 1;
  const inningsEnded = cur.legalBalls >= maxOvers * 6 || cur.wickets >= 10;
  const activeOverBalls = cur.balls.filter((b) => Number(b.over) === currentOverNumber);
  const currentOverBalls = activeOverBalls.map((b) => ({
    seq: b.seq,
    runs: b.runs,
    isWicket: b.isWicket,
    extraType: b.extraType
  }));
  const recentBalls = cur.balls.slice(-10).map((b) => ({
    seq: b.seq,
    innings: Number(b.innings || cur.innings),
    over: Number(b.over || 0),
    runs: b.runs,
    isWicket: b.isWicket,
    extraType: b.extraType
  }));
  const currentOverRuns = activeOverBalls.reduce((sum, b) => sum + Number(b.runs || 0) + Number(b.extras || 0), 0);
  const ballsLeftInOver = 6 - (cur.legalBalls % 6);

  let nextPredictable = null;
  if (!inningsEnded) {
    const startedCurrentOver = activeOverBalls.length > 0;
    const candidate = startedCurrentOver ? currentOverNumber + 1 : currentOverNumber;
    if (candidate <= maxOvers) {
      nextPredictable = { innings: cur.innings, over: candidate };
    } else if (cur.innings === 1) {
      nextPredictable = { innings: 2, over: 1 };
    }
  } else if (cur.innings === 1) {
    nextPredictable = { innings: 2, over: 1 };
  }

  const runRateNum = cur.legalBalls > 0 ? (cur.runs / cur.legalBalls) * 6 : 0;
  const projectedScore = Math.round(runRateNum * maxOvers);
  const spinBowlers = new Set(['Kuldeep Yadav', 'Adam Zampa']);

  let lastEventStatus = 'Waiting for first delivery...';
  let lastEventType = null;
  if (lastBall) {
    if (lastBall.isWicket) {
      lastEventType = 'wicket';
      lastEventStatus = lastBall.wicketType === 'lbw' || lastBall.wicketType === 'caught'
        ? 'Wicket! Umpire review & new batter coming in...'
        : 'Wicket! New batter walking to the crease...';
    } else if (lastBall.runs === 6) {
      lastEventType = 'six';
      lastEventStatus = 'Six! Retrieving ball from the crowd...';
    } else if (lastBall.runs === 4) {
      lastEventType = 'four';
      lastEventStatus = 'Boundary! Returning ball from the rope...';
    } else if (lastBall.isLegal !== false && lastBall.ballInOver === 6) {
      lastEventStatus = 'Over complete · Changing ends (Stop Clock)';
    } else if (lastBall.extraType === 'noball') {
      lastEventStatus = 'No-ball! Free hit coming up...';
    } else if (lastBall.extraType === 'wide') {
      lastEventStatus = 'Wide ball · Reloading delivery...';
    } else if (spinBowlers.has(lastBall.bowler)) {
      lastEventStatus = 'Spin attack · Quick turnaround...';
    } else {
      lastEventStatus = 'Bowler walking back to the mark...';
    }
  }

  return {
    innings: cur.innings,
    battingTeam: cur.battingTeam,
    runs: cur.runs,
    wickets: cur.wickets,
    legalBalls: cur.legalBalls,
    overs: cur.overs,
    runRate: runRateNum.toFixed(2),
    projectedScore,
    maxOvers,
    currentOver: currentOverNumber,
    inningsEnded,
    currentOverBalls,
    recentBalls,
    currentOverRuns,
    ballsLeftInOver,
    nextPredictable,
    striker,
    nonStriker,
    currentBowler,
    inningsList,
    latestSeq: lastBall?.seq || 0,
    lastEventStatus,
    lastEventType
  };
}
