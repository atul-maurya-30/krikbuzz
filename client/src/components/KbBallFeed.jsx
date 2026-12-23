import React from 'react';
import { Radio, Sparkles } from 'lucide-react';
import { KbBallBadge } from './KbBallBadge.jsx';

function splitBullets(summary) {
  return String(summary || '')
    .split('\n')
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
}

const KbBallRow = React.memo(function KbBallRow({ ball }) {
  const overLabel =
    ball.isLegal === false
      ? `${ball.over - 1}.${Math.max(0, (ball.ballInOver || 1) - 1)} (${ball.extraType === 'wide' ? 'Wd' : 'Nb'})`
      : `${ball.over - 1}.${ball.ballInOver}`;

  return (
    <article className="kb-feed__item">
      <div className="kb-feed__over-col">
        <span className="kb-feed__over">{overLabel}</span>
      </div>
      <KbBallBadge runs={ball.runs} isWicket={ball.isWicket} extraType={ball.extraType} />
      <div className="kb-feed__text-col">
        {ball.commentary ? (
          <p className="kb-feed__text">{ball.commentary}</p>
        ) : (
          <div className="kb-feed__pending">
            <Sparkles size={13} aria-hidden="true" />
            <span>Writing commentary...</span>
          </div>
        )}
      </div>
    </article>
  );
});

export function KbBallFeed({ balls, summaries, recentMatches = [] }) {
  const recent = [...balls].reverse().slice(0, 40);

  return (
    <section className="kb-section" aria-label="Ball-by-Ball Commentary">
      {summaries.map((s) => {
        const bullets = splitBullets(s.summary);
        return (
          <div key={s.innings} className="kb-summary" role="region" aria-label={`Innings ${s.innings} AI Summary`}>
            <div className="kb-summary__head">
              <h2 className="kb-summary__title">
                <Sparkles size={15} aria-hidden="true" />
                Innings {s.innings} Summary
              </h2>
            </div>
            <ul className="kb-summary__list">
              {bullets.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        );
      })}

      <div className="kb-card">
        <div className="kb-card__header">
          <span className="kb-card__eyebrow">
            <Radio size={14} color="#009270" aria-hidden="true" />
            Ball-by-Ball Commentary
          </span>
        </div>

        {recent.length === 0 ? (
          <div className="kb-empty">Waiting for first delivery...</div>
        ) : (
          recent.map((b, idx) => {
            const prev = idx > 0 ? recent[idx - 1] : null;
            const showDivider = prev && Number(prev.innings || 1) !== Number(b.innings || 1);
            return (
              <React.Fragment key={b.seq}>
                {showDivider && (
                  <div className="kb-feed__divider" role="separator">
                    End of Innings {b.innings || 1} · Start of Innings {prev.innings || 2}
                  </div>
                )}
                <KbBallRow ball={b} />
              </React.Fragment>
            );
          })
        )}
      </div>

      {recentMatches.length > 0 && (
        <div className="kb-card">
          <div className="kb-card__header">
            <span className="kb-card__eyebrow">Recent Matches</span>
            <span className="kb-muted">Last {recentMatches.length} completed</span>
          </div>
          {recentMatches.map((rm) => (
            <div key={rm.cycle} className="kb-feed__item">
              <div className="kb-feed__text-col">
                <strong style={{ display: 'block', fontSize: '0.84rem', marginBottom: 4 }}>
                  IND vs AUS · {rm.createdAt ? new Date(rm.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Completed'}
                </strong>
                <ul className="kb-summary__list">
                  {(rm.inningsSummaries || []).map((inn) => {
                    const firstBullet = splitBullets(inn.summary)[0];
                    return firstBullet ? <li key={inn.innings}>{firstBullet}</li> : null;
                  })}
                </ul>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
