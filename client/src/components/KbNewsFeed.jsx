import React, { useEffect, useState } from 'react';
import { ExternalLink, Newspaper } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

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

export function KbNewsFeed() {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    kbFetch('/api/news')
      .then((d) => {
        if (active) setArticles(d.articles || []);
      })
      .catch(() => {
        if (active) setError('Could not load cricket news right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <section className="kb-card" aria-label="Cricket News">
      <div className="kb-card__header">
        <span className="kb-card__eyebrow">
          <Newspaper size={14} color="#009270" aria-hidden="true" />
          Cricket News
        </span>
        <span className="kb-muted">Official RSS headlines</span>
      </div>

      {loading ? (
        <div className="kb-empty">Loading latest headlines...</div>
      ) : error ? (
        <div className="kb-empty">{error}</div>
      ) : articles.length === 0 ? (
        <div className="kb-empty">No news headlines available right now.</div>
      ) : (
        articles.map((item, idx) => (
          <article key={`${item.link}-${idx}`} className="kb-feed__item">
            <div className="kb-feed__text-col">
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: 'var(--kb-text)',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  textDecoration: 'none',
                  lineHeight: 1.35
                }}
              >
                <span>{item.title}</span>
                <ExternalLink size={13} color="#009270" aria-hidden="true" style={{ flexShrink: 0 }} />
              </a>
              {item.summary && (
                <p className="kb-feed__text" style={{ marginTop: 4, color: 'var(--kb-text-muted)' }}>
                  {item.summary}
                </p>
              )}
              <div className="kb-muted" style={{ marginTop: 4, fontSize: '0.72rem' }}>
                {item.source}{item.pubDate ? ` · ${formatPubDate(item.pubDate)}` : ''}
              </div>
            </div>
          </article>
        ))
      )}
    </section>
  );
}
