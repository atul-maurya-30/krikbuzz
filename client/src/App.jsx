// Krikbuzz Live — Created by Atul (India AI Open · Round 2, Dec 2026)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ExternalLink, MessageSquare, Newspaper, Radio, Sparkles, Target, X } from 'lucide-react';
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
import { KbExternalMatchDetails } from './components/KbExternalMatchDetails.jsx';

const RAIL_TABS = [
  { id: 'chat', label: 'Fan Chat' },
  { id: 'leaderboard', label: 'Leaderboard' }
];

export default function App() {
  const matchId = 'demo';
  const [match, setMatch] = useState(null);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [lastOverResult, setLastOverResult] = useState(null);
  const [summaries, setSummaries] = useState([]);
  const [recentMatches, setRecentMatches] = useState([]);
  const [myPreds, setMyPreds] = useState([]);
  const [news, setNews] = useState([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsError, setNewsError] = useState('');
  const [liveMatches, setLiveMatches] = useState([]);
  const [previewItem, setPreviewItem] = useState(null);
  const [previewDetail, setPreviewDetail] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [isAiOpen, setIsAiOpen] = useState(false);

  // Desktop: mainTab controls left column; railTab controls sticky right rail
  const [mainTab, setMainTab] = useState('commentary');
  const [railTab, setRailTab] = useState('chat');
  // Mobile (< 1024px): single active view via bottom nav
  const [mobileNav, setMobileNav] = useState('live');
  const [predictSubTab, setPredictSubTab] = useState('predict');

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
      setSummaries([]);
      setMyPreds([]);
      setChat([]);
      setLeaderboard([]);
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
    if (!previewItem && !isAiOpen) return;
    function onKey(e) {
      if (e.key === 'Escape') {
        if (previewItem) setPreviewItem(null);
        else setIsAiOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewItem, isAiOpen]);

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

  const topPerformer = useMemo(() => {
    const activeInn = (view.inningsList || []).find((i) => i.innings === view.innings);
    const batters = [...(activeInn?.batters || [])].sort((a, b) => b.runs - a.runs);
    const bowlers = [...(activeInn?.bowlers || [])].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
    return { batter: batters[0] || null, bowler: bowlers[0] || null };
  }, [view.inningsList, view.innings]);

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

    kbFetch('/api/news')
      .then((d) => {
        if (active) setNews(d.articles || []);
      })
      .catch(() => {
        if (active) setNewsError('Could not load cricket news right now.');
      })
      .finally(() => {
        if (active) setNewsLoading(false);
      });

    let liveApiMissing = false;
    const loadRssLiveScores = () => kbFetch('/api/live-scores')
      .then((d) => {
        if (!active) return;
        const mapped = (d.matches || []).map((m) => ({
          id: m.link,
          title: m.title,
          summary: m.summary,
          link: m.link,
          pubDate: m.pubDate,
          source: m.source || 'ESPNcricinfo',
          isLive: Boolean(m.isLive),
          isRss: true
        }));
        setLiveMatches(mapped);
      })
      .catch(() => {});

    const refreshLiveMatches = () => {
      if (liveApiMissing) return loadRssLiveScores();
      return kbFetch('/api/live/matches')
        .then((d) => {
          if (!active) return null;
          if (Array.isArray(d.matches) && d.matches.length > 0) {
            setLiveMatches(d.matches);
            return null;
          }
          return loadRssLiveScores();
        })
        .catch((err) => {
          if (err?.status === 404) liveApiMissing = true;
          return loadRssLiveScores();
        });
    };
    refreshLiveMatches();
    const liveTimer = setInterval(refreshLiveMatches, 30_000);

    return () => { active = false; clearInterval(liveTimer); };
  }, []);

  useEffect(() => {
    if (!previewItem?.externalMatch) return undefined;
    let active = true;
    const refresh = () => kbFetch(`/api/live/matches/${encodeURIComponent(previewItem.id)}`)
      .then((detail) => { if (active) setPreviewDetail(detail); })
      .catch(() => { if (active) setPreviewDetail(null); })
      .finally(() => { if (active) setPreviewLoading(false); });
    setPreviewLoading(true);
    refresh();
    const timer = setInterval(refresh, 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [previewItem]);

  function openLiveMatch(liveMatch) {
    setPreviewDetail(null);
    if (liveMatch?.isRss) {
      setPreviewItem(liveMatch);
      return;
    }
    setPreviewItem({ ...liveMatch, externalMatch: true });
  }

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
  const showPulse = topPerformer.batter || topPerformer.bowler;

  const predictionCard = (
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
  );

  const chatCard = (
    <KbFanChat
      matchId={matchId}
      messages={chat}
      loading={loading}
      user={user}
      token={token}
      onNeedAuth={() => setShowAuth(true)}
      onAuthExpired={handleAuthExpired}
    />
  );

  const leaderboardCard = <KbLeaderboard leaderboard={leaderboard} currentUserId={user?.id} />;

  useEffect(() => {
    if (!isAiOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [isAiOpen]);

  function handleMainTab(tab) {
    setMainTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleMobileNav(tab) {
    setMobileNav(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  const miniTeamShort = view.battingTeam === 'Australia' ? 'AUS' : 'IND';
  const miniFirstInn = (view.inningsList || []).find((i) => i.innings === 1);
  const miniRunsNeeded = view.innings === 2 && miniFirstInn ? Math.max(0, miniFirstInn.runs + 1 - view.runs) : 0;
  const miniBallsLeft = Math.max(0, view.maxOvers * 6 - view.legalBalls);
  const miniRateText = view.innings === 2 && miniFirstInn
    ? (miniRunsNeeded > 0 ? `Need ${miniRunsNeeded} off ${miniBallsLeft}` : 'Target reached')
    : `CRR ${view.runRate}`;

  return (
    <div>
      <KbTopbar
        wsStatus={wsStatus}
        wicketAlerts={wicketAlerts}
        onToggleAlerts={toggleWicketAlerts}
        user={user}
        onLogout={handleLogout}
        onOpenAuth={() => setShowAuth(true)}
        mainTab={mainTab}
        onMainTabChange={handleMainTab}
        onOpenAsk={() => setIsAiOpen(true)}
      />

      {mobileNav !== 'live' && (
        <div className="kb-miniscore kb-mobile-only" aria-label="Live score summary">
          <div className="kb-miniscore__left">
            {wsStatus === 'live' && <span className="kb-live-pill__dot" aria-hidden="true" />}
            <strong className="kb-tabular">{miniTeamShort} {view.runs}/{view.wickets} ({view.overs})</strong>
          </div>
          <div className="kb-miniscore__right">
            <span className="kb-muted kb-tabular">{miniRateText}</span>
            <button type="button" className="kb-miniscore__btn" onClick={() => handleMobileNav('live')}>
              Live →
            </button>
          </div>
        </div>
      )}

      {liveMatches.length > 0 && (
        <div className={mobileNav === 'live' ? 'kb-scorestrip' : 'kb-scorestrip kb-desktop-only'} aria-label="Live cricket matches around the world">
          <div className="kb-scorestrip__inner">
            <span className="kb-scorestrip__label">World Live:</span>
            {liveMatches.slice(0, 12).map((lm, idx) => (
              <button
                key={`${lm.id}-${idx}`}
                type="button"
                className="kb-scorestrip__pill"
                onClick={() => openLiveMatch(lm)}
              >
                {lm.isLive && <span className="kb-live-pill__dot" aria-hidden="true" />}
                <span>{lm.title}{lm.score?.home != null ? ` · ${lm.score.home}` : ''}{lm.score?.away != null ? `-${lm.score.away}` : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {banner && (
        <div className="kb-toast">
          <div className={bannerClass} role={banner.tone === 'red' ? 'alert' : 'status'} aria-live="polite">
            <div className="kb-banner__body">
              <Activity size={16} aria-hidden="true" />
              <span>{banner.text}</span>
            </div>
            <button type="button" className="kb-banner__close" onClick={() => setBanner(null)} aria-label="Dismiss banner">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main className="kb-main">

        <div className="kb-layout">
          {/* LEFT MAIN COLUMN (8/12 desktop, full width mobile) */}
          <div className="kb-main-col">
            <div className={mobileNav === 'live' ? '' : 'kb-desktop-only'}>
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
            </div>

            {/* Desktop main tab views (tab switcher lives in top emerald header) */}
            <div className="kb-desktop-only kb-section">
              {mainTab === 'commentary' && <KbBallFeed balls={balls} summaries={summaries} recentMatches={recentMatches} />}
              {mainTab === 'scorecard' && <KbFullScorecard view={view} />}
              {mainTab === 'news' && <KbNewsFeed articles={news} loading={newsLoading} error={newsError} limit={12} onSelect={setPreviewItem} />}
            </div>

            {/* Mobile single-column active view */}
            <div className="kb-mobile-only kb-section">
              {mobileNav === 'live' && (
                <>
                  <div className="kb-subnav kb-subnav--card" role="tablist" aria-label="Live match views">
                    <div className="kb-subnav__inner">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mainTab === 'commentary'}
                        className={`kb-subnav__tab ${mainTab === 'commentary' ? 'kb-subnav__tab--active' : ''}`}
                        onClick={() => handleMainTab('commentary')}
                      >
                        Commentary
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mainTab === 'scorecard'}
                        className={`kb-subnav__tab ${mainTab === 'scorecard' ? 'kb-subnav__tab--active' : ''}`}
                        onClick={() => handleMainTab('scorecard')}
                      >
                        Scorecard
                      </button>
                    </div>
                  </div>
                  {mainTab === 'scorecard' ? (
                    <KbFullScorecard view={view} />
                  ) : (
                    <KbBallFeed balls={balls} summaries={summaries} recentMatches={recentMatches} />
                  )}
                </>
              )}
              {mobileNav === 'predict' && (
                <>
                  <div className="kb-subnav kb-subnav--card" role="tablist" aria-label="Prediction views">
                    <div className="kb-subnav__inner">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={predictSubTab === 'predict'}
                        className={`kb-subnav__tab ${predictSubTab === 'predict' ? 'kb-subnav__tab--active' : ''}`}
                        onClick={() => setPredictSubTab('predict')}
                      >
                        Predictions
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={predictSubTab === 'leaderboard'}
                        className={`kb-subnav__tab ${predictSubTab === 'leaderboard' ? 'kb-subnav__tab--active' : ''}`}
                        onClick={() => setPredictSubTab('leaderboard')}
                      >
                        Leaderboard
                      </button>
                    </div>
                  </div>
                  {predictSubTab === 'leaderboard' ? leaderboardCard : predictionCard}
                </>
              )}
              {mobileNav === 'chat' && <div className="kb-mobile-chat-view">{chatCard}</div>}
              {mobileNav === 'news' && <KbNewsFeed articles={news} loading={newsLoading} error={newsError} limit={12} onSelect={setPreviewItem} />}
            </div>

            {/* Data-grounded Match Pulse (2-col fill below active feed) */}
            {showPulse && (
              <div className={mobileNav === 'live' ? 'kb-pulse-grid' : 'kb-pulse-grid kb-desktop-only'} aria-label="Match Pulse">
                {topPerformer.batter && (
                  <div className="kb-card kb-card__pad">
                    <span className="kb-card__eyebrow">Top Batter</span>
                    <div className="kb-pulse__val">{topPerformer.batter.name}</div>
                    <div className="kb-muted kb-tabular">
                      {topPerformer.batter.runs} runs ({topPerformer.batter.balls}b · {topPerformer.batter.fours}×4 · {topPerformer.batter.sixes}×6)
                    </div>
                  </div>
                )}
                {topPerformer.bowler && (
                  <div className="kb-card kb-card__pad">
                    <span className="kb-card__eyebrow">Top Bowler</span>
                    <div className="kb-pulse__val">{topPerformer.bowler.name}</div>
                    <div className="kb-muted kb-tabular">
                      {topPerformer.bowler.wickets}/{topPerformer.bowler.runs} in {Math.floor(topPerformer.bowler.legalBalls / 6)}.{topPerformer.bowler.legalBalls % 6} ov
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* STICKY RIGHT RAIL (4/12 desktop only) */}
          <aside className="kb-rail kb-desktop-only" aria-label="Predictions, Fan Chat, and Leaderboard">
            {predictionCard}

            <div className="kb-card">
              <div className="kb-subnav kb-subnav--rail" role="tablist" aria-label="Interactive match tools">
                <div className="kb-subnav__inner">
                  {RAIL_TABS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={railTab === t.id}
                      onClick={() => setRailTab(t.id)}
                      className={`kb-subnav__tab kb-subnav__tab--rail ${railTab === t.id ? 'kb-subnav__tab--active' : ''}`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="kb-rail__panel">
                {railTab === 'chat' && chatCard}
                {railTab === 'leaderboard' && leaderboardCard}
              </div>
            </div>
          </aside>
        </div>
      </main>

      <footer className={mobileNav === 'live' ? 'kb-footer' : 'kb-footer kb-desktop-only'}>
        Krikbuzz Live · Built by Atul · © 2026
      </footer>

      {/* Mobile Sticky Bottom Nav (< 1024px) */}
      <nav className="kb-mobile-nav kb-mobile-only" aria-label="Bottom navigation">
        {[
          { id: 'live', label: 'Live', Icon: Radio },
          { id: 'predict', label: 'Predict', Icon: Target },
          { id: 'chat', label: 'Chat', Icon: MessageSquare },
          { id: 'news', label: 'News', Icon: Newspaper }
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={`kb-mobile-nav__btn ${mobileNav === id ? 'kb-mobile-nav__btn--active' : ''}`}
            onClick={() => handleMobileNav(id)}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Floating Ask the Match Button & Responsive Sidebar Drawer */}
      <div
        className={`kb-ai-backdrop ${isAiOpen ? 'kb-ai-backdrop--open' : ''}`}
        aria-hidden="true"
        onClick={() => setIsAiOpen(false)}
      />
      <div
        className={`kb-ai-drawer ${isAiOpen ? 'kb-ai-drawer--open' : ''}`}
        aria-hidden={!isAiOpen}
        inert={!isAiOpen ? '' : undefined}
      >
        <KbAskMatch matchId={matchId} isOpen={isAiOpen} onClose={() => setIsAiOpen(false)} />
      </div>
      <div className={`kb-ai-fab-wrap ${isAiOpen ? 'kb-ai-fab-wrap--hidden' : ''}`}>
        <button
          type="button"
          className="kb-ai-fab"
          onClick={() => setIsAiOpen((prev) => !prev)}
          aria-expanded={isAiOpen}
          aria-label="Open Ask the Match"
        >
          <Sparkles size={16} aria-hidden="true" />
          <span className="kb-ai-fab__label">Ask the Match</span>
        </button>
      </div>

      {showAuth && <KbAuthModal onAuthSuccess={handleAuthSuccess} onClose={() => setShowAuth(false)} />}

      {previewItem && (
        <div
          className="kb-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="kb-preview-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewItem(null);
          }}
        >
          <div className="kb-modal">
            <div className="kb-modal__header">
              <h2 id="kb-preview-title" className="kb-modal__title">
                {previewItem.externalMatch
                  ? (previewItem.isLive ? 'Live Match' : 'Match Centre')
                  : previewItem.isLive ? 'Live Score Update' : previewItem.source || 'Cricket Update'}
              </h2>
              <button
                type="button"
                className="kb-modal__close"
                onClick={() => setPreviewItem(null)}
                aria-label="Close preview"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="kb-modal__body">
              <strong style={{ fontSize: '0.95rem', lineHeight: 1.35 }}>{previewItem.title}</strong>
              {previewItem.externalMatch ? (
                <KbExternalMatchDetails match={previewItem} detail={previewDetail} loading={previewLoading} />
              ) : previewItem.summary && previewItem.summary.trim().toLowerCase() !== String(previewItem.title || '').trim().toLowerCase() && (
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--kb-text-muted)', lineHeight: 1.45 }}>
                  {previewItem.summary}
                </p>
              )}
              {!previewItem.externalMatch && <div className="kb-muted" style={{ fontSize: '0.75rem' }}>
                Source: {previewItem.source || 'Official RSS'}
                {previewItem.pubDate ? ` · ${new Date(previewItem.pubDate).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
              </div>}
              {!previewItem.externalMatch && previewItem.link && (
                <a
                  href={previewItem.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="kb-btn-outline"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, textDecoration: 'none' }}
                >
                  <span>Read original source</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
