import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, MessageSquare, Send } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

function formatTime(iso) {
  if (!iso) return 'Just now';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function KbFanChat({ matchId, messages, loading, user, token, onNeedAuth, onAuthExpired }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          setError('');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  async function send(e) {
    e.preventDefault();
    setError('');
    if (!token) {
      onNeedAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;
    setSending(true);
    try {
      await kbFetch(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: { text: clean }
      });
      setText('');
    } catch (err) {
      if (err.status === 401) {
        onAuthExpired?.();
        return;
      }
      if (err.status === 429) setCooldown(10);
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="kb-card kb-panel" aria-label="Live Fan Chat">
      <div className="kb-card__header">
        <span className="kb-card__eyebrow">
          <MessageSquare size={14} color="var(--kb-emerald-text)" aria-hidden="true" />
          Live Fan Chat
        </span>
        <span className="kb-muted">Keep it respectful</span>
      </div>

      <div ref={scrollRef} className="kb-panel__scroll" role="log" aria-live="polite">
        {loading && messages.length === 0 ? (
          <div className="kb-skel-group" role="status" aria-label="Loading chat messages">
            {[0, 1, 2].map((i) => (
              <div key={i} className="kb-skel-group" style={{ padding: '6px 2px', gap: 5 }}>
                <span className="kb-skel kb-skel--sm" style={{ width: 88 }} />
                <span className="kb-skel kb-skel--md" style={{ width: i === 1 ? '68%' : '86%' }} />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="kb-empty">No messages yet. Cheer for your team!</div>
        ) : (
          messages.map((m) => {
            const isAdmin = m.userRole === 'admin';
            const isMe = user?.id && m.userId === user.id;
            const authorClass = isAdmin
              ? 'kb-chat__author kb-chat__author--admin'
              : isMe
              ? 'kb-chat__author kb-chat__author--me'
              : 'kb-chat__author';

            return (
              <div key={m.id}>
                <div className="kb-chat__meta">
                  <span className={authorClass}>{m.userName}</span>
                  {isAdmin && <span className="kb-chat__admin-tag">Admin</span>}
                  <span className="kb-chat__time">{formatTime(m.createdAt)}</span>
                </div>
                <p className="kb-chat__bubble">{m.text}</p>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <div className="kb-banner kb-banner--red" style={{ margin: '0 12px 8px' }} role="alert">
          <span className="kb-banner__body">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>{error}</span>
          </span>
        </div>
      )}

      <form className="kb-panel__form" onSubmit={send}>
        <input
          className="kb-input"
          type="text"
          autoComplete="off"
          maxLength={500}
          disabled={cooldown > 0}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={token ? 'Write a message...' : 'Sign in to join fan chat...'}
          aria-label="Chat message"
        />
        <button type="submit" className="kb-btn-primary" disabled={sending || cooldown > 0} aria-label="Send chat message">
          {cooldown > 0 ? `${cooldown}s` : <Send size={16} aria-hidden="true" />}
        </button>
      </form>
    </section>
  );
}
