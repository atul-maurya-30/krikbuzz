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
import { KbPredictions } from './components/KbPredictions.jsx';
import { KbFanChat } from './components/KbFanChat.jsx';
import { KbAskMatch } from './components/KbAskMatch.jsx';
import { KbLeaderboard } from './components/KbLeaderboard.jsx';

export default function App() {
  const matchId = 'demo';
  const [match, setMatch] = useState(null);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [lastOverResult, setLastOverResult] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const [myPreds, setMyPreds] = useState([]);
  const [tab, setTab] = useState('commentary');
  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [resetPendingBall, setResetPendingBall] = useState(false);
  const [banner, setBanner] = useState(null);
  const [isOfflineNotice, setIsOfflineNotice] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [wicketAlerts, setWicketAlerts] = useState(false);
  const [simulatorRunning, setSimulatorRunning] = useState(true);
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
    setBanner({ tone: 'red', text: 'Session expired — please sign in again.' });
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

  const { balls, wsStatus, manualPaused, setBalls, disconnect, reconnect } = useKbMatchStream({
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
    },
    onReplayComplete: ({ sinceSeq, seqs }) => {
      if (seqs.length > 0) {
        const list = seqs.slice(0, 8).map((n) => `#${n}`).join(', ');
        const suffix = seqs.length > 8 ? ` ... #${seqs[seqs.length - 1]}` : '';
        setBanner({
          tone: 'green',
          text: `Reconnected (/ws?matchId=${matchId}&since=${sinceSeq}): Replayed ${seqs.length} missed ball${seqs.length === 1 ? '' : 's'} (${list}${suffix}) in exact order.`
        });
      } else {
        setBanner({
          tone: 'green',
          text: `Reconnected to /ws?matchId=${matchId}&since=${sinceSeq}. Feed is up to date.`
        });
      }
    }
  });

  useEffect(() => {
    if (wsStatus === 'live' && isOfflineNotice) {
      setBanner(null);
      setIsOfflineNotice(false);
    }
  }, [wsStatus, isOfflineNotice]);

  useEffect(() => {
    if (balls.length > 0 && resetPendingBall) setResetPendingBall(false);
  }, [balls.length, resetPendingBall]);

  const view = useMemo(() => {
    if (balls.length > 0) {
      const computed = computeMatchView(balls, match);
      localStorage.setItem(
        `kb_offline_${matchId}`,
        JSON.stringify({ match, view: computed, cycle: match?.currentCycle || 1, updatedAt: Date.now() })
      );
      return computed;
    }
    if (resetPendingBall) return computeMatchView([], match);
    try {
      const cached = JSON.parse(localStorage.getItem(`kb_offline_${matchId}`) || 'null');
      if (cached?.view) return cached.view;
    } catch {}
    return computeMatchView([], match);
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
        if (demo) {
          setMatch(demo);
          if (typeof demo.simulatorRunning === 'boolean') setSimulatorRunning(demo.simulatorRunning);
        }
        setChat(cData.messages || []);
        setLeaderboard(lData.leaderboard || []);
        setSummaries(sData.summaries || []);
      })
      .catch(() => {
        if (active) {
          setBanner({ tone: 'red', text: 'Offline mode — showing cached scorecard if available.' });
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

  function handleToggleConnection() {
    if (manualPaused) {
      reconnect();
    } else {
      const frozenSeq = disconnect();
      setBanner({
        tone: 'amber',
        text: `WebSocket disconnected at seq #${frozenSeq}. Backend simulator continues writing to DB.`
      });
      setIsOfflineNotice(false);
    }
  }

  function handleAuthSuccess(newToken, newUser) {
    localStorage.setItem('kb_token', newToken);
    localStorage.setItem('kb_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
    setShowAuth(false);
    setBanner(null);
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
      setBanner({ tone: 'red', text: 'Browser notifications are not supported on this browser.' });
      setIsOfflineNotice(false);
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
      setIsOfflineNotice(false);
    } else {
      setWicketAlerts(false);
    }
  }

  async function handleSimulate(payload) {
    setSimBusy(true);
    setAdminStatus('');
    try {
      const data = await kbFetch(`/api/matches/${matchId}/simulate`, { method: 'POST', token, body: payload });
      if (typeof data.simulatorRunning === 'boolean') setSimulatorRunning(data.simulatorRunning);
      setAdminStatus(`Status: ${data.status}`);
    } catch (err) {
      if (err.status === 401) {
        handleAuthExpired();
      } else {
        setBanner({ tone: 'red', text: err.message });
        setIsOfflineNotice(false);
      }
    } finally {
      setSimBusy(false);
    }
  }

  const bannerClass =
    banner?.tone === 'green'
      ? 'kb-banner kb-banner--green'
      : banner?.tone === 'amber'
      ? 'kb-banner kb-banner--amber'
      : 'kb-banner kb-banner--red';

  return (
    <div>
      <KbTopbar
        wsStatus={wsStatus}
        latestSeq={view.latestSeq}
        manualPaused={manualPaused}
        onToggleConnection={handleToggleConnection}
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
            <button
              type="button"
              className="kb-banner__close"
              onClick={() => { setBanner(null); setIsOfflineNotice(false); }}
              aria-label="Dismiss banner"
            >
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
          adminStatus={adminStatus}
          onSimulate={handleSimulate}
        />

        {tab === 'commentary' && <KbBallFeed balls={balls} summaries={summaries} latestSeq={view.latestSeq} />}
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
        {tab === 'ask' && <KbAskMatch matchId={matchId} latestSeq={view.latestSeq} />}
        {tab === 'leaderboard' && <KbLeaderboard leaderboard={leaderboard} currentUserId={user?.id} />}
      </main>

      <footer className="kb-footer">
        Krikbuzz Live · Built by Atul · © 2026
      </footer>

      {showAuth && <KbAuthModal onAuthSuccess={handleAuthSuccess} onClose={() => setShowAuth(false)} />}
    </div>
  );
}
