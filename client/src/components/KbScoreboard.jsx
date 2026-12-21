import React from 'react';
import { Shield } from 'lucide-react';

export function KbScoreboard({ match, scoreboard, loading, user, onSimulate, simBusy, adminStatus }) {
  const firstInnings = (scoreboard.inningsList || []).find((i) => i.innings === 1);
  const showTarget = scoreboard.innings === 2 && firstInnings;

  return (
    <section className="kb-card" aria-label="Live Scoreboard">
      <div className="kb-scoreboard__meta" style={{ marginBottom: 4 }}>
        {match?.title || 'IND vs AUS · T20 Live Demo'} · Innings {scoreboard.innings}
      </div>
      {loading ? (
        <div className="kb-muted">Loading live match...</div>
      ) : (
        <div className="kb-scoreboard__main">
          <div>
            <div className="kb-scoreboard__score">
              {scoreboard.battingTeam} {scoreboard.runs}/{scoreboard.wickets}
            </div>
            <div className="kb-scoreboard__meta">
              Overs: <strong>{scoreboard.overs}</strong> (legal balls) · CRR: <strong>{scoreboard.runRate}</strong>
            </div>
            {showTarget && (
              <div className="kb-scoreboard__meta" style={{ marginTop: 4 }}>
                {firstInnings.battingTeam}: <strong>{firstInnings.runs}/{firstInnings.wickets}</strong> ({firstInnings.overs} ov) · Target: <strong>{firstInnings.runs + 1}</strong>
              </div>
            )}
          </div>
          {user?.role === 'admin' && (
            <div className="kb-scoreboard__admin" aria-label="Admin Simulator Controls">
              <Shield size={15} color="#38bdf8" aria-hidden="true" />
              <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" disabled={simBusy} onClick={() => onSimulate('step')}>+1 Ball</button>
              <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" disabled={simBusy} onClick={() => onSimulate('start')}>Start</button>
              <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" disabled={simBusy} onClick={() => onSimulate('stop')}>Stop</button>
              <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" disabled={simBusy} onClick={() => onSimulate('reset')}>New Cycle</button>
              {adminStatus && <span className="kb-muted" role="status">{adminStatus}</span>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
