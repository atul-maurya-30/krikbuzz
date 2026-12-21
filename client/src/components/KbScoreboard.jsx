import React from 'react';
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
  adminStatus,
  onSimulate
}) {
  const firstInnings = (view.inningsList || []).find((i) => i.innings === 1);
  const showTarget = view.innings === 2 && firstInnings;
  const teamShort = view.battingTeam === 'Australia' ? 'AUS' : 'IND';

  return (
    <section className="kb-card" aria-label="Live Scoreboard">
      <div className="kb-card__header">
        <div className="kb-score__title">
          {match?.title || 'IND vs AUS · T20 Live Demo'} · Innings {view.innings}
          <span className="kb-score__subtitle">{view.maxOvers}-over format</span>
        </div>
        <span className="kb-score__status">
          {wsStatus === 'live' ? 'In Progress' : wsStatus === 'disconnected' ? 'Paused (Offline)' : 'Reconnecting...'}
        </span>
      </div>

      {loading ? (
        <div className="kb-empty">Loading live match...</div>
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
              <span>Proj. ({view.maxOvers} ov): <strong>{view.projectedScore}</strong></span>
            </div>
            {showTarget && (
              <div className="kb-score__target">
                {firstInnings.battingTeam}: {firstInnings.runs}/{firstInnings.wickets} ({firstInnings.overs} ov) · Target: {firstInnings.runs + 1}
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

          <div className="kb-recent">
            <span className="kb-recent__label">Recent:</span>
            {view.currentOverBalls.length === 0 ? (
              <span className="kb-recent__empty">New over starting...</span>
            ) : (
              view.currentOverBalls.map((b) => (
                <KbBallBadge key={b.seq} runs={b.runs} isWicket={b.isWicket} extraType={b.extraType} size="sm" />
              ))
            )}
          </div>

          {user?.role === 'admin' && (
            <div className="kb-admin-bar" aria-label="Admin Simulator Controls">
              <div className="kb-admin-bar__top">
                <span className="kb-admin-bar__title">
                  <Shield size={14} aria-hidden="true" />
                  Admin Simulator (POST /api/matches/{match?.id || 'demo'}/simulate)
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
                  New Cycle
                </button>
                {adminStatus && <span className="kb-muted" role="status">{adminStatus}</span>}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
