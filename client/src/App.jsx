// Krikbuzz Live — Created by Atul (India AI Open · Round 2, Dec 2026)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { kbFetch } from './api/kbClient.js';
import { useKbMatchStream } from './hooks/useKbMatchStream.js';
import { KbTopbar } from './components/KbTopbar.jsx';
import { KbAuthPanel } from './components/KbAuthPanel.jsx';
import { KbScoreboard } from './components/KbScoreboard.jsx';
import { KbBallFeed } from './components/KbBallFeed.jsx';
import { KbPredictions } from './components/KbPredictions.jsx';
import { KbFanChat } from './components/KbFanChat.jsx';
import { KbAskMatch } from './components/KbAskMatch.jsx';

function computeClientScoreboard(balls, match) {
  const map = new Map();
  for (const ball of balls) {
    const inn = Number(ball.innings || 1);
    if (!map.has(inn)) {
      map.set(inn, {
        innings: inn,
        battingTeam: inn === 1 ? (match?.teamA || 'India') : (match?.teamB || 'Australia'),
        runs: 0,
        wickets: 0,
        legalBalls: 0
      });
    }
    const st = map.get(inn);
    st.runs += Number(ball.runs || 0) + Number(ball.extras || 0);
    if (ball.isWicket) st.wickets += 1;
    if (ball.isLegal !== false) st.legalBalls += 1;
  }
  const list = Array.from(map.values()).sort((a, b) => a.innings - b.innings);
  const cur = list[list.length - 1] || {
    innings: 1,
    battingTeam: match?.teamA || 'India',
    runs: 0,
    wickets: 0,
    legalBalls: 0
  };
  const currentOver = Math.floor(cur.legalBalls / 6) + 1;
  const maxOvers = Number(match?.oversPerInnings || 5);
  const inningsEnded = cur.legalBalls >= maxOvers * 6 || cur.wickets >= 10;

  let nextPredictable = null;
  if (!inningsEnded) {
    const startedCurrentOver = balls.some(
      (b) => Number(b.innings || 1) === cur.innings && Number(b.over) === currentOver
    );
    const candidate = startedCurrentOver ? currentOver + 1 : currentOver;
    if (candidate <= maxOvers) {
      nextPredictable = { innings: cur.innings, over: candidate };
    } else if (cur.innings === 1) {
      nextPredictable = { innings: 2, over: 1 };
    }
  } else if (cur.innings === 1) {
    nextPredictable = { innings: 2, over: 1 };
  }

  return {
    ...cur,
    overs: `${Math.floor(cur.legalBalls / 6)}.${cur.legalBalls % 6}`,
    runRate: cur.legalBalls > 0 ? ((cur.runs / cur.legalBalls) * 6).toFixed(2) : '0.00',
    currentOver,
    nextPredictable
  };
}

export default function App() {
  const matchId = 'demo';
  const [match, setMatch] = useState(null);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [myPreds, setMyPreds] = useState([]);
  const [tab, setTab] = useState('feed');
  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [resetPendingBall, setResetPendingBall] = useState(false);
  const [error, setError] = useState('');
  const [showAuth, setShowAuth] = useState(false);
  const [wicketAlerts, setWicketAlerts] = useState(false);

  const [token, setToken] = useState(() => localStorage.getItem('kb_token') || '');
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('kb_user') || 'null'); } catch { return null; }
  });

  const tokenRef = useRef(token);
  tokenRef.current = token;
  const wicketAlertsRef = useRef(false);
  wicketAlertsRef.current = wicketAlerts;

  const refreshMyPredictions = useCallback(() => {
    if (!tokenRef.current) return;
    kbFetch(`/api/matches/${matchId}/predictions/mine`, { token: tokenRef.current })
      .then((d) => setMyPreds(d.predictions || []))
      .catch(() => {});
  }, [matchId]);

  const { balls, wsStatus } = useKbMatchStream({
    matchId,
    initialCycle: match?.currentCycle || 1,
    ready: hydrated,
    wicketAlertsRef,
    onChat: (msg) => {
      setChat((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-49), msg]));
    },
    onLeaderboard: (lb) => {
      setLeaderboard(lb);
      refreshMyPredictions();
    },
    onSummary: (item) => {
      setSummaries((prev) => [...prev.filter((s) => s.innings !== item.innings), item]);
    },
    onCycleReset: () => {
      setSummaries([]);
      setMyPreds([]);
      setResetPendingBall(true);
      localStorage.removeItem(`kb_offline_${matchId}`);
    }
  });

  useEffect(() => {
    if (balls.length > 0 && resetPendingBall) {
      setResetPendingBall(false);
    }
  }, [balls.length, resetPendingBall]);

  const scoreboard = useMemo(() => {
    if (balls.length > 0) {
      const sb = computeClientScoreboard(balls, match);
      localStorage.setItem(
        `kb_offline_${matchId}`,
        JSON.stringify({ match, sb, cycle: match?.currentCycle || 1, updatedAt: Date.now() })
      );
      return sb;
    }
    if (resetPendingBall) {
      return computeClientScoreboard([], match);
    }
    try {
      const cached = JSON.parse(localStorage.getItem(`kb_offline_${matchId}`) || 'null');
      if (cached?.sb) return cached.sb;
    } catch {}
    return computeClientScoreboard([], match);
  }, [balls, match, resetPendingBall]);

  useEffect(() => {
    let active = true;
    Promise.all([
      kbFetch('/api/matches'),
      kbFetch(`/api/matches/${matchId}/chat`),
      kbFetch(`/api/matches/${matchId}/leaderboard`),
      kbFetch(`/api/matches/${matchId}/summaries`)
    ])
      .then(([mData, cData, lData, sData]) => {
        if (!active) return;
        const demo = (mData.matches || []).find((m) => m.id === matchId);
        if (demo) setMatch(demo);
        setChat(cData.messages || []);
        setLeaderboard(lData.leaderboard || []);
        setSummaries(sData.summaries || []);
      })
      .catch(() => {
        if (active) setError('Offline mode — showing cached scorecard if available.');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setHydrated(true);
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!token) {
      setMyPreds([]);
      return;
    }
    refreshMyPredictions();
  }, [token, refreshMyPredictions]);

  function handleAuthSuccess(newToken, newUser) {
    localStorage.setItem('kb_token', newToken);
    localStorage.setItem('kb_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
    setShowAuth(false);
  }

  function handleLogout() {
    localStorage.removeItem('kb_token');
    localStorage.removeItem('kb_user');
    setToken('');
    setUser(null);
  }

  async function toggleWicketAlerts() {
    if (!('Notification' in window)) {
      setError('Browser notifications are not supported on this device/browser.');
      return;
    }
    if (!wicketAlerts) {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setWicketAlerts(true);
        setError('');
      } else {
        setError('Notification permission was denied.');
      }
    } else {
      setWicketAlerts(false);
    }
  }

  async function handleSimulate(action) {
    try {
      await kbFetch(`/api/matches/${matchId}/simulate`, { method: 'POST', token, body: { action } });
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="kb-shell">
      <KbTopbar
        wsStatus={wsStatus}
        wicketAlerts={wicketAlerts}
        onToggleAlerts={toggleWicketAlerts}
        user={user}
        onLogout={handleLogout}
        onToggleAuth={() => setShowAuth((v) => !v)}
      />

      {error && <div className="kb-alert kb-alert--error" role="alert">{error}</div>}
      {showAuth && <KbAuthPanel onAuthSuccess={handleAuthSuccess} />}

      <KbScoreboard match={match} scoreboard={scoreboard} loading={loading} user={user} onSimulate={handleSimulate} />

      <nav className="kb-tabs" aria-label="Match Sections">
        {[
          ['feed', 'Ball Feed'],
          ['predict', 'Predict'],
          ['chat', 'Fan Chat'],
          ['ask', 'Ask AI']
        ].map(([id, label]) => (
          <button key={id} type="button" className={`kb-tab ${tab === id ? 'kb-tab--active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {tab === 'feed' && <KbBallFeed balls={balls} summaries={summaries} />}
      {tab === 'predict' && (
        <KbPredictions
          matchId={matchId}
          scoreboard={scoreboard}
          token={token}
          myPreds={myPreds}
          setMyPreds={setMyPreds}
          leaderboard={leaderboard}
          onNeedAuth={() => setShowAuth(true)}
        />
      )}
      {tab === 'chat' && <KbFanChat matchId={matchId} messages={chat} token={token} onNeedAuth={() => setShowAuth(true)} />}
      {tab === 'ask' && <KbAskMatch matchId={matchId} />}

      <footer className="kb-footer">
        Krikbuzz Live · Built by Atul · © 2026
      </footer>
    </main>
  );
}
