import React from 'react';
import { Shield } from 'lucide-react';

export function KbScoreboard({ match, scoreboard, loading, user, onSimulate }) {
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
          </div>
          {user?.role === 'admin' && (
            <div className="kb-scoreboard__admin" aria-label="Admin Simulator Controls">
              <Shield size={15} color="#38bdf8" aria-hidden="true" />
              <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" onClick={() => onSimulate('step')}>+1 Ball</button>
              <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" onClick={() => onSimulate('start')}>Start</button>
              <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" onClick={() => onSimulate('stop')}>Stop</button>
              <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" onClick={() => onSimulate('reset')}>New Cycle</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
