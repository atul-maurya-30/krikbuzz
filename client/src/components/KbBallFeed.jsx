import React from 'react';
import { Radio, Sparkles } from 'lucide-react';
import { KbBallBadge } from './KbBallBadge.jsx';

function splitBullets(summary) {
  return String(summary || '')
    .split('\n')
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
}

export function KbBallFeed({ balls, summaries, recentMatches = [] }) {
  const recent = [...balls].reverse().slice(0, 40);

  return (
    <section className="kb-section" aria-label="Ball-by-Ball Commentary">
      {summaries.map((s) => {
        const bullets = splitBullets(s.summary);
        return (
          <div key={`${s.previous ? 'prev-' : ''}${s.innings}`} className="kb-summary" role="region" aria-label={`Innings ${s.innings} AI Summary`}>
            <div className="kb-summary__head">
              <h2 className="kb-summary__title">
                <Sparkles size={15} aria-hidden="true" />
                {s.previous ? `Previous Match · Innings ${s.innings} Summary` : `Innings ${s.innings} Summary`}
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
          recent.map((b) => {
            const overLabel =
              b.isLegal === false
                ? `${b.over - 1} (${b.extraType === 'wide' ? 'Wd' : 'Nb'})`
                : `${b.over - 1}.${b.ballInOver}`;

            return (
              <article key={b.seq} className="kb-feed__item">
                <div className="kb-feed__over-col">
                  <span className="kb-feed__over">{overLabel}</span>
                </div>
                <KbBallBadge runs={b.runs} isWicket={b.isWicket} extraType={b.extraType} />
                <div className="kb-feed__text-col">
                  {b.commentary ? (
                    <p className="kb-feed__text">{b.commentary}</p>
                  ) : (
                    <div className="kb-feed__pending">
                      <Sparkles size={13} aria-hidden="true" />
                      <span>Writing commentary...</span>
                    </div>
                  )}
                </div>
              </article>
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
