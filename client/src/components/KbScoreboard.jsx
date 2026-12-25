import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Shield } from 'lucide-react';
import { KbBallBadge } from './KbBallBadge.jsx';
import { calcEconomy, calcStrikeRate, formatOvers } from '../utils/kbScoreboard.js';

export function KbScoreboard({
  match,
  view,
  loading,
  wsStatus,
  user,
  simulatorRunning,
  simBusy,
  onSimulate
}) {
  const firstInnings = (view.inningsList || []).find((i) => i.innings === 1);
  const showTarget = view.innings === 2 && firstInnings;
  const target = showTarget ? firstInnings.runs + 1 : 0;
  const runsNeeded = showTarget ? Math.max(0, target - view.runs) : 0;
  const ballsRemaining = showTarget ? Math.max(0, view.maxOvers * 6 - view.legalBalls) : 0;
  const reqRunRate = showTarget && ballsRemaining > 0
    ? ((runsNeeded / ballsRemaining) * 6).toFixed(2)
    : '0.00';
  const teamShort = view.battingTeam === 'Australia' ? 'AUS' : 'IND';
  const latestRecentBall = view.recentBalls[view.recentBalls.length - 1];
  const currentOverBalls = latestRecentBall
    ? view.recentBalls.filter((ball) => ball.innings === latestRecentBall.innings && ball.over === latestRecentBall.over)
    : [];
  const lastSeenSeqRef = useRef(0);
  const recentScrollRef = useRef(null);
  const followLatestRecentRef = useRef(true);
  const [activeMoment, setActiveMoment] = useState(null);

  useEffect(() => {
    const strip = recentScrollRef.current;
    if (strip && followLatestRecentRef.current) strip.scrollLeft = strip.scrollWidth;
  }, [view.latestSeq, view.recentBalls.length]);

  useEffect(() => {
    const seq = view.latestSeq || 0;
    if (seq === 0) return;
    if (lastSeenSeqRef.current === 0) {
      lastSeenSeqRef.current = seq;
      return;
    }
    if (seq > lastSeenSeqRef.current) {
      lastSeenSeqRef.current = seq;
      if (view.lastEventType) {
        setActiveMoment({ seq, type: view.lastEventType });
      }
    }
  }, [view.latestSeq, view.lastEventType]);

  useEffect(() => {
    if (!activeMoment) return;
    const t = setTimeout(() => setActiveMoment(null), 2400);
    return () => clearTimeout(t);
  }, [activeMoment]);

  const momentLabel =
    activeMoment?.type === 'six'
      ? 'SIX!'
      : activeMoment?.type === 'four'
      ? 'FOUR!'
      : activeMoment?.type === 'wicket'
      ? 'WICKET!'
      : '';

  return (
    <section className="kb-card" aria-label="Live Scoreboard">
      <div className="kb-card__header">
        <div className="kb-score__title">
          {match?.title || 'IND vs AUS · T20 Live'} · Innings {view.innings}
          <span className="kb-score__subtitle">{view.maxOvers} overs</span>
        </div>
        <span className="kb-score__status">
          {(showTarget && runsNeeded <= 0) || (view.inningsEnded && view.innings === 2)
            ? 'Match Complete'
            : wsStatus === 'live'
            ? 'In Progress'
            : wsStatus === 'offline'
            ? 'Offline'
            : 'Loading...'}
        </span>
      </div>

      {loading && view.latestSeq === 0 ? (
        <div className="kb-score__hero kb-skel-group" role="status" aria-label="Loading live scoreboard">
          <div className="kb-skel-row kb-skel-row--between">
            <span className="kb-skel kb-skel--lg" style={{ width: 155 }} />
            <span className="kb-skel kb-skel--sm" style={{ width: 96 }} />
          </div>
          <span className="kb-skel kb-skel--sm" style={{ width: '58%' }} />
          <div className="kb-skel-row" style={{ marginTop: 6 }}>
            <span className="kb-skel kb-skel--md" style={{ width: '44%' }} />
            <span className="kb-skel kb-skel--md" style={{ width: '44%' }} />
          </div>
          <div className="kb-skel-row">
            <span className="kb-skel kb-skel--md" style={{ width: '62%' }} />
          </div>
          <div className="kb-skel-row" style={{ marginTop: 6, gap: 6 }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className="kb-skel kb-skel--circle" />
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="kb-score__hero">
            <div className="kb-score__main" aria-live="polite">
              <span className="kb-score__runs">
                {teamShort} {view.runs}/{view.wickets}
              </span>
              <span className="kb-score__overs">({view.overs})</span>
            </div>
            <div className="kb-score__rates">
              <span>CRR: <strong>{view.runRate}</strong></span>
              {showTarget ? (
                <span>RRR: <strong>{reqRunRate}</strong></span>
              ) : (
                <span>Proj. ({view.maxOvers} ov): <strong>{view.projectedScore}</strong></span>
              )}
            </div>
            {showTarget && (
              <div className="kb-score__target">
                {runsNeeded > 0
                  ? `Need ${runsNeeded} off ${ballsRemaining} balls · ${firstInnings.battingTeam}: ${firstInnings.runs}/${firstInnings.wickets} (${firstInnings.overs} ov) · Target: ${target}`
                  : `Target reached (${target}) · ${firstInnings.battingTeam}: ${firstInnings.runs}/${firstInnings.wickets} (${firstInnings.overs} ov)`}
              </div>
            )}
            {view.lastEventStatus && (
              <div className="kb-score__status-row" aria-live="polite">
                <span className="kb-muted">{view.lastEventStatus}</span>
                {activeMoment && (
                  <span
                    key={activeMoment.seq}
                    className={`kb-moment kb-moment--${activeMoment.type}`}
                  >
                    {(activeMoment.type === 'four' || activeMoment.type === 'six') && (
                      <svg className="kb-moment__svg" viewBox="0 0 34 26" width="34" height="26" aria-hidden="true">
                        <g className="kb-moment__bat">
                          <rect x="6" y="4" width="5" height="15" rx="1.5" fill="currentColor" />
                          <rect x="7.5" y="0.5" width="2" height="4.5" rx="1" fill="currentColor" />
                        </g>
                        <circle
                          className={`kb-moment__ball kb-moment__ball--${activeMoment.type}`}
                          cx="14"
                          cy="16"
                          r="2.8"
                          fill="currentColor"
                        />
                      </svg>
                    )}
                    <span>{momentLabel}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="kb-stats-grid">
            <div className="kb-stats-grid__pane">
              <table className="kb-table">
                <thead>
                  <tr>
                    <th>Batter</th>
                    <th className="kb-table__num">R</th>
                    <th className="kb-table__num">B</th>
                    <th className="kb-table__num">4s</th>
                    <th className="kb-table__num">6s</th>
                    <th className="kb-table__num">SR</th>
                  </tr>
                </thead>
                <tbody>
                  {view.striker ? (
                    <>
                      <tr>
                        <td className="kb-table__player">{view.striker.name} *</td>
                        <td className="kb-table__num"><strong>{view.striker.runs}</strong></td>
                        <td className="kb-table__num">{view.striker.balls}</td>
                        <td className="kb-table__num">{view.striker.fours}</td>
                        <td className="kb-table__num">{view.striker.sixes}</td>
                        <td className="kb-table__num">{calcStrikeRate(view.striker.runs, view.striker.balls)}</td>
                      </tr>
                      {view.nonStriker && (
                        <tr>
                          <td className="kb-table__player--soft">{view.nonStriker.name}</td>
                          <td className="kb-table__num"><strong>{view.nonStriker.runs}</strong></td>
                          <td className="kb-table__num">{view.nonStriker.balls}</td>
                          <td className="kb-table__num">{view.nonStriker.fours}</td>
                          <td className="kb-table__num">{view.nonStriker.sixes}</td>
                          <td className="kb-table__num">{calcStrikeRate(view.nonStriker.runs, view.nonStriker.balls)}</td>
                        </tr>
                      )}
                    </>
                  ) : (
                    <tr>
                      <td colSpan={6} className="kb-muted">Waiting for first ball...</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="kb-stats-grid__pane">
              <table className="kb-table">
                <thead>
                  <tr>
                    <th>Bowler</th>
                    <th className="kb-table__num">O</th>
                    <th className="kb-table__num">M</th>
                    <th className="kb-table__num">R</th>
                    <th className="kb-table__num">W</th>
                    <th className="kb-table__num">ECO</th>
                  </tr>
                </thead>
                <tbody>
                  {view.currentBowler ? (
                    <tr>
                      <td className="kb-table__player">{view.currentBowler.name} *</td>
                      <td className="kb-table__num">{formatOvers(view.currentBowler.legalBalls)}</td>
                      <td className="kb-table__num">{view.currentBowler.maidens || 0}</td>
                      <td className="kb-table__num">{view.currentBowler.runs}</td>
                      <td className="kb-table__num"><strong>{view.currentBowler.wickets}</strong></td>
                      <td className="kb-table__num">{calcEconomy(view.currentBowler.runs, view.currentBowler.legalBalls)}</td>
                    </tr>
                  ) : (
                    <tr>
                      <td colSpan={6} className="kb-muted">No bowler yet</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="kb-recent" aria-label="Recent delivery results">
            <span className="kb-recent__label kb-recent__label--last10">Last 10:</span>
            <span className="kb-recent__label kb-recent__label--over">
              Over {latestRecentBall?.over ?? view.currentOver}:
            </span>
            <div
              ref={recentScrollRef}
              className="kb-recent__track"
              aria-label="Recent delivery results"
              tabIndex={0}
              onScroll={() => {
                const strip = recentScrollRef.current;
                if (strip) {
                  followLatestRecentRef.current = strip.scrollWidth - strip.clientWidth - strip.scrollLeft <= 12;
                }
              }}
            >
              <div className="kb-recent__items kb-recent__items--last10">
                {view.recentBalls.map((b, index) => (
                  <React.Fragment key={b.seq}>
                    {b.over > 0 && (index === 0 || view.recentBalls[index - 1].innings !== b.innings || view.recentBalls[index - 1].over !== b.over) && (
                      <span className="kb-recent__over">Ov {b.over}</span>
                    )}
                    <KbBallBadge runs={b.runs} isWicket={b.isWicket} extraType={b.extraType} size="sm" />
                  </React.Fragment>
                ))}
              </div>
              <div className="kb-recent__items kb-recent__items--over">
                {currentOverBalls.length > 0 ? currentOverBalls.map((ball) => (
                  <KbBallBadge key={ball.seq} runs={ball.runs} isWicket={ball.isWicket} extraType={ball.extraType} size="sm" />
                )) : <span className="kb-recent__empty">No balls yet</span>}
              </div>
            </div>
          </div>

          {user?.role === 'admin' && (
            <div className="kb-admin-bar" aria-label="Admin Simulator Controls">
              <div className="kb-admin-bar__top">
                <span className="kb-admin-bar__title">
                  <Shield size={14} aria-hidden="true" />
                  Match Controls
                </span>
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={() => onSimulate(simulatorRunning ? { action: 'stop' } : { action: 'start' })}
                  className="kb-admin-bar__btn kb-admin-bar__btn--emerald"
                >
                  {simulatorRunning ? <Pause size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
                  {simulatorRunning ? 'Pause Auto' : 'Resume Auto'}
                </button>
              </div>
              <div className="kb-admin-bar__actions">
                {['0', '1', '4', '6'].map((o) => (
                  <button key={o} type="button" disabled={simBusy} className="kb-admin-bar__btn" onClick={() => onSimulate({ action: 'step', outcome: o })}>
                    {o}
                  </button>
                ))}
                <button type="button" disabled={simBusy} className="kb-admin-bar__btn kb-admin-bar__btn--wicket" onClick={() => onSimulate({ action: 'step', outcome: 'W' })}>
                  W
                </button>
                <button type="button" disabled={simBusy} className="kb-admin-bar__btn" onClick={() => onSimulate({ action: 'step', outcome: 'WD' })}>
                  WD
                </button>
                <button type="button" disabled={simBusy} className="kb-admin-bar__btn kb-admin-bar__btn--dark" onClick={() => onSimulate({ action: 'end_innings' })}>
                  End Innings
                </button>
                <button type="button" disabled={simBusy} className="kb-admin-bar__btn" onClick={() => onSimulate({ action: 'reset' })}>
                  New Match
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
