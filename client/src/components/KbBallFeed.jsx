import React from 'react';

export function KbBallFeed({ balls, summaries }) {
  const recent = [...balls].reverse().slice(0, 30);

  return (
    <>
      {summaries.map((s) => (
        <div key={s.innings} className="kb-summary" role="region" aria-label={`Innings ${s.innings} AI Summary`}>
          <strong>Innings {s.innings} AI Highlights</strong>
          <div>{s.summary}</div>
        </div>
      ))}
      <section className="kb-card" aria-label="Ball by Ball Commentary">
        {recent.length === 0 ? (
          <div className="kb-muted">Waiting for first delivery...</div>
        ) : (
          recent.map((b) => {
            const pillClass = b.isWicket
              ? 'kb-feed__pill kb-feed__pill--wicket'
              : b.runs === 6
              ? 'kb-feed__pill kb-feed__pill--six'
              : b.runs === 4
              ? 'kb-feed__pill kb-feed__pill--four'
              : 'kb-feed__pill';
            const label = b.isWicket ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : b.runs;

            return (
              <article key={b.seq} className="kb-feed__item">
                <div className={pillClass} aria-label={`Delivery result ${label}`}>{label}</div>
                <div className="kb-feed__body">
                  <div className="kb-feed__title">
                    {b.isLegal === false
                      ? `Over ${b.over - 1} (${b.extraType || 'extra'})`
                      : `Over ${b.over - 1}.${b.ballInOver}`}{' '}
                    · {b.bowler} to {b.batsman}{' '}
                    <span className="kb-muted">#{b.seq}</span>
                  </div>
                  <div className="kb-feed__commentary">
                    {b.commentary || 'Generating AI commentary...'}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>
    </>
  );
}
