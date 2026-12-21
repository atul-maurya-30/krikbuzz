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
        legalBalls: 0,
        overs: '0.0'
      });
    }
    const st = map.get(inn);
    st.runs += Number(ball.runs || 0) + Number(ball.extras || 0);
    if (ball.isWicket) st.wickets += 1;
    if (ball.isLegal !== false) st.legalBalls += 1;
    st.overs = `${Math.floor(st.legalBalls / 6)}.${st.legalBalls % 6}`;
  }
  const list = Array.from(map.values()).sort((a, b) => a.innings - b.innings);
  const cur = list[list.length - 1] || {
    innings: 1,
    battingTeam: match?.teamA || 'India',
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0'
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
    runRate: cur.legalBalls > 0 ? ((cur.runs / cur.legalBalls) * 6).toFixed(2) : '0.00',
    currentOver,
    nextPredictable,
    inningsList: list
  };
}

export default function App() {
  const matchId = 'demo';
  const [match, setMatch] = useState(null);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [lastOverResult, setLastOverResult] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const [myPreds, setMyPreds] = useState([]);
  const [tab, setTab] = useState('feed');
  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [resetPendingBall, setResetPendingBall] = useState(false);
  const [error, setError] = useState('');
  const [isOfflineNotice, setIsOfflineNotice] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [wicketAlerts, setWicketAlerts] = useState(false);
  const [simBusy, setSimBusy] = useState(false);
  const [adminStatus, setAdminStatus] = useState('');

  const [token, setToken] = useState(() => localStorage.getItem('kb_token') || '');
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('kb_user') || 'null'); } catch { return null; }
  });

  const tokenRef = useRef(token);
  tokenRef.current = token;
  const wicketAlertsRef = useRef(false);
  wicketAlertsRef.current = wicketAlerts;

  const handleAuthExpired = useCallback(() => {
    localStorage.removeItem('kb_token');
    localStorage.removeItem('kb_user');
    setToken('');
    setUser(null);
    setMyPreds([]);
    setShowAuth(true);
    setError('Session expired — please sign in again.');
    setIsOfflineNotice(false);
  }, []);

  const refreshMyPredictions = useCallback(() => {
    if (!tokenRef.current) return;
    kbFetch(`/api/matches/${matchId}/predictions/mine`, { token: tokenRef.current })
      .then((d) => setMyPreds(d.predictions || []))
      .catch((err) => {
        if (err.status === 401) handleAuthExpired();
      });
  }, [matchId, handleAuthExpired]);

  const { balls, wsStatus, setBalls } = useKbMatchStream({
    matchId,
    initialCycle: match?.currentCycle || 1,
    ready: hydrated,
    wicketAlertsRef,
    onChat: (msg) => {
      setChat((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-49), msg]));
    },
    onLeaderboard: (msg) => {
      setLeaderboard(msg.leaderboard || []);
      if (msg.over && msg.actualBucket) {
        setLastOverResult({
          innings: msg.innings,
          over: msg.over,
          overRuns: msg.overRuns,
          actualBucket: msg.actualBucket
        });
      }
      refreshMyPredictions();
    },
    onSummary: (item) => {
      setSummaries((prev) => [...prev.filter((s) => s.innings !== item.innings), item]);
    },
    onCycleReset: () => {
      setSummaries([]);
      setMyPreds([]);
      setLastOverResult(null);
      setResetPendingBall(true);
      localStorage.removeItem(`kb_offline_${matchId}`);
    },
    onReconnect: () => {
      kbFetch(`/api/matches/${matchId}/balls?since=0`)
        .then((d) => {
          const fresh = d.balls || [];
          if (fresh.length === 0) return;
          const bySeq = new Map(fresh.map((b) => [b.seq, b]));
          setBalls((prev) => prev.map((b) => (bySeq.has(b.seq) && bySeq.get(b.seq).commentary ? { ...b, commentary: bySeq.get(b.seq).commentary } : b)));
        })
        .catch(() => {});
    }
  });

  useEffect(() => {
    if (wsStatus === 'live' && isOfflineNotice) {
      setError('');
      setIsOfflineNotice(false);
    }
  }, [wsStatus, isOfflineNotice]);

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
        if (active) {
          setError('Offline mode — showing cached scorecard if available.');
          setIsOfflineNotice(true);
        }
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
    setError('');
    setIsOfflineNotice(false);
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
      setIsOfflineNotice(false);
      return;
    }
    if (!wicketAlerts) {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setWicketAlerts(true);
        setError('');
      } else {
        setError('Notification permission was denied.');
        setIsOfflineNotice(false);
      }
    } else {
      setWicketAlerts(false);
    }
  }

  async function handleSimulate(action) {
    setSimBusy(true);
    setAdminStatus('');
    try {
      const data = await kbFetch(`/api/matches/${matchId}/simulate`, { method: 'POST', token, body: { action } });
      setAdminStatus(`Status: ${data.status}`);
      setError('');
    } catch (err) {
      if (err.status === 401) {
        handleAuthExpired();
      } else {
        setError(err.message);
        setIsOfflineNotice(false);
      }
    } finally {
      setSimBusy(false);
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

      {error && (
        <div className="kb-alert kb-alert--error kb-row kb-row--between" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="kb-alert__close"
            onClick={() => { setError(''); setIsOfflineNotice(false); }}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}
      {showAuth && <KbAuthPanel onAuthSuccess={handleAuthSuccess} onClose={() => setShowAuth(false)} />}

      <KbScoreboard
        match={match}
        scoreboard={scoreboard}
        loading={loading}
        user={user}
        onSimulate={handleSimulate}
        simBusy={simBusy}
        adminStatus={adminStatus}
      />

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
          lastOverResult={lastOverResult}
          onNeedAuth={() => setShowAuth(true)}
          onAuthExpired={handleAuthExpired}
        />
      )}
      {tab === 'chat' && (
        <KbFanChat
          matchId={matchId}
          messages={chat}
          loading={loading}
          token={token}
          onNeedAuth={() => setShowAuth(true)}
          onAuthExpired={handleAuthExpired}
        />
      )}
      {tab === 'ask' && <KbAskMatch matchId={matchId} />}

      <footer className="kb-footer">
        Krikbuzz Live · Built by Atul · © 2026
      </footer>
    </main>
  );
}
