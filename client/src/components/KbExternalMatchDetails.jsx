import React from 'react';

function scoreText(score, side) {
  if (!score) return null;
  if (typeof score[side] === 'number' || typeof score[side] === 'string') return score[side];
  return null;
}

export function KbExternalMatchDetails({ match, detail, loading }) {
  if (loading) return <p className="kb-muted" role="status">Loading match details…</p>;
  if (!detail) return <p className="kb-muted">Match details are not available right now.</p>;

  const state = detail.state || {};
  const card = detail.scorecard;
  const innings = Array.isArray(card?.innings) ? card.innings : [];
  const liveScore = state.runs_scored !== undefined
    ? `${state.runs_scored}/${state.wickets_fallen ?? 0} (${state.overs_bowled ?? '0'} ov)`
    : null;

  return (
    <div className="kb-section">
      <div className="kb-card">
        <div className="kb-card__header">
          <span className="kb-card__eyebrow">{match.league}</span>
          <span className="kb-muted">{detail.stale ? 'Last update may be delayed' : 'Score update available'}</span>
        </div>
        <div className="kb-scorestrip__inner">
          <strong>{match.home.name}</strong>
          <span className="kb-tabular">{scoreText(match.score, 'home') || '—'}</span>
          <span className="kb-muted">v</span>
          <strong>{match.away.name}</strong>
          <span className="kb-tabular">{scoreText(match.score, 'away') || '—'}</span>
        </div>
        {liveScore && <p className="kb-tabular">Innings {state.innings ?? ''}: {liveScore}</p>}
        {state.target != null && <p className="kb-muted">Target: {state.target}</p>}
        {detail.scorecardAvailable === false && <p className="kb-muted">The scorecard is not available for this match yet.</p>}
      </div>

      {innings.map((inn) => (
        <section className="kb-card" key={inn.innings_number} aria-label={`Innings ${inn.innings_number} scorecard`}>
          <div className="kb-card__header">
            <span className="kb-card__eyebrow">Innings {inn.innings_number}</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="kb-table">
              <thead><tr><th>Batting</th><th className="kb-table__num">R</th><th className="kb-table__num">B</th><th className="kb-table__num">4s</th><th className="kb-table__num">6s</th><th className="kb-table__num">SR</th></tr></thead>
              <tbody>
                {(inn.batting || []).map((batter) => (
                  <tr key={batter.player_id || batter.player_name}>
                    <td className="kb-table__player">{batter.player_name}</td><td className="kb-table__num">{batter.runs}</td><td className="kb-table__num">{batter.balls}</td><td className="kb-table__num">{batter.fours}</td><td className="kb-table__num">{batter.sixes}</td><td className="kb-table__num">{batter.strike_rate ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="kb-table">
              <thead><tr><th>Bowling</th><th className="kb-table__num">O</th><th className="kb-table__num">M</th><th className="kb-table__num">R</th><th className="kb-table__num">W</th><th className="kb-table__num">ECO</th></tr></thead>
              <tbody>
                {(inn.bowling || []).map((bowler) => (
                  <tr key={bowler.player_id || bowler.player_name}>
                    <td className="kb-table__player">{bowler.player_name}</td><td className="kb-table__num">{bowler.overs ?? '—'}</td><td className="kb-table__num">{bowler.maidens ?? 0}</td><td className="kb-table__num">{bowler.runs}</td><td className="kb-table__num">{bowler.wickets}</td><td className="kb-table__num">{bowler.economy_rate ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
