import React from 'react';
import { Trophy } from 'lucide-react';

export function KbLeaderboard({ leaderboard, currentUserId }) {
  return (
    <section className="kb-card" aria-label="Prediction Leaderboard">
      <div className="kb-card__header">
        <span className="kb-card__eyebrow">
          <Trophy size={15} color="var(--kb-emerald-text)" aria-hidden="true" />
          Live Prediction Leaderboard
        </span>
        <span className="kb-muted">All-Time · Auto-scored after each over</span>
      </div>

      {leaderboard.length === 0 ? (
        <div className="kb-empty">No predictions scored yet. Pick an over bucket to climb the board!</div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="kb-table kb-table--lg">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Fan</th>
                <th className="kb-table__num">Exact Hits</th>
                <th className="kb-table__num">Points</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((row, idx) => {
                const isMe = currentUserId && row.userId === currentUserId;
                return (
                  <tr key={row.userId} className={isMe ? 'kb-table__row--me' : ''}>
                    <td><strong>#{idx + 1}</strong></td>
                    <td>
                      {row.name} {isMe && <span style={{ color: 'var(--kb-emerald-text)', fontSize: '0.75rem' }}>(You)</span>}
                    </td>
                    <td className="kb-table__num">{row.exactHits ?? 0}</td>
                    <td className="kb-table__pts">{row.points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
