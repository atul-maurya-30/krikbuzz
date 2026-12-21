import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

export function KbFanChat({ matchId, messages, loading, token, onNeedAuth, onAuthExpired }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function send(e) {
    e.preventDefault();
    setError('');
    if (!token) {
      onNeedAuth();
      return;
    }
    if (!text.trim()) return;
    setSending(true);
    try {
      await kbFetch(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: { text: text.trim() }
      });
      setText('');
    } catch (err) {
      if (err.status === 401) {
        onAuthExpired?.();
        return;
      }
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="kb-card" aria-label="Fan Chat">
      {error && <div className="kb-alert kb-alert--error" role="alert">{error}</div>}
      <div className="kb-chat__log" role="log" aria-live="polite">
        {loading ? (
          <div className="kb-muted">Loading chat messages...</div>
        ) : messages.length === 0 ? (
          <div className="kb-muted">No messages yet. Cheer for your team!</div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="kb-chat__msg">
              <span className="kb-chat__author">{m.userName}: </span>
              <span>{m.text}</span>
            </div>
          ))
        )}
      </div>
      <form className="kb-row" onSubmit={send}>
        <input
          className="kb-input"
          placeholder={token ? 'Say something nice... (5 msgs / 10s)' : 'Sign in to join fan chat...'}
          autoComplete="off"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Chat message"
        />
        <button type="submit" className="kb-btn" disabled={sending} aria-label="Send chat message">
          <Send size={15} aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
