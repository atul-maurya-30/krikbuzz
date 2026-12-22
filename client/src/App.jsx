// Krikbuzz Live — Created by Atul (India AI Open · Round 2, Dec 2026)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, X } from 'lucide-react';
import { kbFetch } from './api/kbClient.js';
import { useKbMatchStream } from './hooks/useKbMatchStream.js';
import { computeMatchView } from './utils/kbScoreboard.js';
import { KbTopbar } from './components/KbTopbar.jsx';
import { KbAuthModal } from './components/KbAuthModal.jsx';
import { KbScoreboard } from './components/KbScoreboard.jsx';
import { KbBallFeed } from './components/KbBallFeed.jsx';
import { KbFullScorecard } from './components/KbFullScorecard.jsx';
import { KbPredictions } from './components/KbPredictions.jsx';
import { KbFanChat } from './components/KbFanChat.jsx';
import { KbAskMatch } from './components/KbAskMatch.jsx';
import { KbLeaderboard } from './components/KbLeaderboard.jsx';
import { KbNewsFeed } from './components/KbNewsFeed.jsx';

export default function App() {
  const matchId = 'demo';
  const [match, setMatch] = useState(null);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [lastOverResult, setLastOverResult] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const [recentMatches, setRecentMatches] = useState([]);
  const [myPreds, setMyPreds] = useState([]);
  const [tab, setTab] = useState('commentary');
  const [loading, setLoading] = useState(true);
  const [resetPendingBall, setResetPendingBall] = useState(false);
  const [banner, setBanner] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [wicketAlerts, setWicketAlerts] = useState(false);
  const [simulatorRunning, setSimulatorRunning] = useState(true);
  const [simBusy, setSimBusy] = useState(false);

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
    setBanner({ tone: 'red', text: 'Session expired. Please sign in again.' });
  }, []);

  const refreshMyPredictions = useCallback(() => {
    if (!tokenRef.current) return;
    kbFetch(`/api/matches/${matchId}/predictions/mine`, { token: tokenRef.current })
      .then((d) => setMyPreds(d.predictions || []))
      .catch((err) => {
        if (err.status === 401) handleAuthExpired();
      });
  }, [matchId, handleAuthExpired]);

  const ballsRef = useRef([]);
  const { balls, wsStatus, setBalls } = useKbMatchStream({
    matchId,
    initialCycle: match?.currentCycle || 1,
    ready: !loading,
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
      setSummaries((prev) => [
        ...prev.filter((s) => !s.previous && s.innings !== item.innings),
        { ...item, previous: false }
      ]);
    },
    onCycleReset: () => {
      setSummaries((prev) => prev.map((s) => ({ ...s, previous: true })));
      setMyPreds([]);
      setLastOverResult(null);
      setResetPendingBall(true);
      localStorage.removeItem(`kb_offline_${matchId}`);
      kbFetch(`/api/matches/${matchId}/summaries`)
        .then((sData) => setRecentMatches(sData.recentMatches || []))
        .catch(() => {});
    },
    onReconnect: () => {
      const firstBlank = ballsRef.current.find((b) => !b.commentary);
      if (!firstBlank) return;
      kbFetch(`/api/matches/${matchId}/balls?since=${Math.max(0, firstBlank.seq - 1)}`)
        .then((d) => {
          const fresh = d.balls || [];
          if (fresh.length === 0) return;
          const bySeq = new Map(fresh.map((b) => [b.seq, b]));
          setBalls((prev) => prev.map((b) => (bySeq.has(b.seq) && bySeq.get(b.seq).commentary ? { ...b, commentary: bySeq.get(b.seq).commentary } : b)));
        })
        .catch(() => {});
    }
  });
  ballsRef.current = balls;

  useEffect(() => {
    if (wsStatus === 'live' && banner?.offline) setBanner(null);
  }, [wsStatus, banner]);

  useEffect(() => {
    if (balls.length > 0 && resetPendingBall) setResetPendingBall(false);
  }, [balls.length, resetPendingBall]);

  const view = useMemo(() => {
    if (balls.length > 0) return computeMatchView(balls, match);
    if (resetPendingBall) return computeMatchView([], match);
    try {
      const cached = JSON.parse(localStorage.getItem(`kb_offline_${matchId}`) || 'null');
      if (cached?.view) return cached.view;
    } catch {}
    return computeMatchView([], match);
  }, [balls, match, resetPendingBall]);

  // Persist offline scorecard snapshot in an effect rather than inside useMemo
  useEffect(() => {
    if (balls.length === 0) return;
    localStorage.setItem(
      `kb_offline_${matchId}`,
      JSON.stringify({ match, view, cycle: match?.currentCycle || 1, updatedAt: Date.now() })
    );
  }, [matchId, match, view.innings, view.runs, view.wickets, view.legalBalls, balls.length]);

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
        if (demo) {
          setMatch(demo);
          if (typeof demo.simulatorRunning === 'boolean') setSimulatorRunning(demo.simulatorRunning);
        }
        setChat(cData.messages || []);
        setLeaderboard(lData.leaderboard || []);
        setSummaries(sData.summaries || []);
        setRecentMatches(sData.recentMatches || []);
      })
      .catch(() => {
        if (active) {
          const hasSaved = Boolean(localStorage.getItem(`kb_offline_${matchId}`));
          setBanner({
            tone: 'green',
            offline: true,
            text: hasSaved
              ? "You're offline. Showing the last saved score."
              : 'No connection. Reconnect to load the live match.'
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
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
    setBanner(null);
  }

  function handleLogout() {
    localStorage.removeItem('kb_token');
    localStorage.removeItem('kb_user');
    setToken('');
    setUser(null);
  }

  async function toggleWicketAlerts() {
    if (!('Notification' in window)) {
      setBanner({ tone: 'red', text: 'Browser notifications are not supported on this browser.' });
      return;
    }
    if (!wicketAlerts) {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setWicketAlerts(true);
        setBanner({ tone: 'green', text: 'Wicket notifications enabled for this open tab.' });
      } else {
        setBanner({ tone: 'red', text: 'Notification permission was denied.' });
      }
    } else {
      setWicketAlerts(false);
    }
  }

  async function handleSimulate(payload) {
    setSimBusy(true);
    try {
      const data = await kbFetch(`/api/matches/${matchId}/simulate`, { method: 'POST', token, body: payload });
      if (typeof data.simulatorRunning === 'boolean') setSimulatorRunning(data.simulatorRunning);
    } catch (err) {
      if (err.status === 401) handleAuthExpired();
      else setBanner({ tone: 'red', text: err.message });
    } finally {
      setSimBusy(false);
    }
  }

  const bannerClass = banner?.tone === 'green' ? 'kb-banner kb-banner--green' : 'kb-banner kb-banner--red';

  return (
    <div>
      <KbTopbar
        wsStatus={wsStatus}
        wicketAlerts={wicketAlerts}
        onToggleAlerts={toggleWicketAlerts}
        user={user}
        onLogout={handleLogout}
        onOpenAuth={() => setShowAuth(true)}
        activeTab={tab}
        onTabChange={setTab}
      />

      <main className="kb-main">
        {banner && (
          <div className={bannerClass} role={banner.tone === 'red' ? 'alert' : 'status'} aria-live="polite">
            <div className="kb-banner__body">
              <Activity size={16} aria-hidden="true" />
              <span>{banner.text}</span>
            </div>
            <button type="button" className="kb-banner__close" onClick={() => setBanner(null)} aria-label="Dismiss banner">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}

        <KbScoreboard
          match={match}
          view={view}
          loading={loading}
          wsStatus={wsStatus}
          user={user}
          simulatorRunning={simulatorRunning}
          simBusy={simBusy}
          onSimulate={handleSimulate}
        />

        {tab === 'commentary' && <KbBallFeed balls={balls} summaries={summaries} recentMatches={recentMatches} />}
        {tab === 'scorecard' && <KbFullScorecard view={view} />}
        {tab === 'predictions' && (
          <KbPredictions
            matchId={matchId}
            view={view}
            token={token}
            myPreds={myPreds}
            setMyPreds={setMyPreds}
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
            user={user}
            token={token}
            onNeedAuth={() => setShowAuth(true)}
            onAuthExpired={handleAuthExpired}
          />
        )}
        {tab === 'ask' && <KbAskMatch matchId={matchId} />}
        {tab === 'leaderboard' && <KbLeaderboard leaderboard={leaderboard} currentUserId={user?.id} />}
        {tab === 'news' && <KbNewsFeed />}
      </main>

      <footer className="kb-footer">
        Krikbuzz Live · Built by Atul · © 2026
      </footer>

      {showAuth && <KbAuthModal onAuthSuccess={handleAuthSuccess} onClose={() => setShowAuth(false)} />}
    </div>
  );
}
