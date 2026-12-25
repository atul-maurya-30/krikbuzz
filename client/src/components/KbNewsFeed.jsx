import React from 'react';
import { Newspaper } from 'lucide-react';

function formatPubDate(raw) {
  if (!raw) return '';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return '';
  const diffMin = Math.floor((Date.now() - dt.getTime()) / 60_000);
  if (diffMin >= 0 && diffMin < 60) return `${Math.max(1, diffMin)}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr >= 0 && diffHr < 24) return `${diffHr}h ago`;
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function KbNewsFeed({ articles = [], loading = false, error = '', limit = 12, title = 'Cricket News', onSelect }) {
  const shown = articles.slice(0, limit);

  return (
    <section className="kb-card" aria-label={title}>
      <div className="kb-card__header">
        <span className="kb-card__eyebrow">
          <Newspaper size={14} color="var(--kb-emerald-text)" aria-hidden="true" />
          {title}
        </span>
        <span className="kb-muted">Official RSS headlines</span>
      </div>

      {loading && shown.length === 0 ? (
        <div className="kb-news-grid" role="status" aria-label="Loading latest cricket news">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="kb-news-grid__item kb-skel-group">
              <span className="kb-skel kb-skel--md" style={{ width: '88%' }} />
              <span className="kb-skel kb-skel--sm" style={{ width: '96%' }} />
              <span className="kb-skel kb-skel--sm" style={{ width: '52%' }} />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="kb-empty">{error}</div>
      ) : shown.length === 0 ? (
        <div className="kb-empty">No news headlines available right now.</div>
      ) : (
        <div className="kb-news-grid">
          {shown.map((item, idx) => (
            <article key={`${item.link}-${idx}`} className="kb-news-grid__item">
              <button
                type="button"
                className="kb-news__link"
                onClick={() => onSelect?.(item)}
              >
                <span>{item.title}</span>
              </button>
              {item.summary && (
                <p className="kb-news__summary">{item.summary}</p>
              )}
              <div className="kb-muted" style={{ marginTop: 4, fontSize: '0.72rem' }}>
                {item.source}{item.pubDate ? ` · ${formatPubDate(item.pubDate)}` : ''}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
