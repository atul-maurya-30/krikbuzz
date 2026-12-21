import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

export function KbAuthModal({ onAuthSuccess, onClose }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const body = mode === 'signup' ? { email, password, name } : { email, password };
      const data = await kbFetch(endpoint, { method: 'POST', body });
      onAuthSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function quickLogin(demoEmail, demoPass) {
    setError('');
    setBusy(true);
    try {
      const data = await kbFetch('/api/auth/login', {
        method: 'POST',
        body: { email: demoEmail, password: demoPass }
      });
      onAuthSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="kb-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kb-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="kb-modal">
        <div className="kb-modal__header">
          <h2 id="kb-auth-title" className="kb-modal__title">
            {mode === 'login' ? 'Sign in to krikbuzz' : 'Create Fan Account'}
          </h2>
          <button type="button" className="kb-modal__close" onClick={onClose} aria-label="Close modal">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="kb-modal__body">
          <div className="kb-segmented">
            <button
              type="button"
              className={`kb-segmented__btn ${mode === 'login' ? 'kb-segmented__btn--active' : ''}`}
              onClick={() => { setMode('login'); setError(''); }}
            >
              Login
            </button>
            <button
              type="button"
              className={`kb-segmented__btn ${mode === 'signup' ? 'kb-segmented__btn--active' : ''}`}
              onClick={() => { setMode('signup'); setError(''); }}
            >
              Sign Up
            </button>
          </div>

          <div className="kb-demo-logins">
            <button type="button" className="kb-btn-outline" disabled={busy} onClick={() => quickLogin('fan@krikbuzz.live', 'Fan@123')}>
              Guest Fan
            </button>
            <button type="button" className="kb-btn-outline" disabled={busy} onClick={() => quickLogin('admin@krikbuzz.live', 'Admin@123')}>
              Guest Admin
            </button>
          </div>

          {error && <div className="kb-banner kb-banner--red" role="alert">{error}</div>}

          <form className="kb-section" onSubmit={submit}>
            {mode === 'signup' && (
              <div className="kb-field">
                <label htmlFor="kb-auth-name" className="kb-field__label">Name</label>
                <input
                  id="kb-auth-name"
                  className="kb-input"
                  type="text"
                  autoComplete="name"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Atul Sharma"
                  autoFocus
                  required
                />
              </div>
            )}
            <div className="kb-field">
              <label htmlFor="kb-auth-email" className="kb-field__label">Email</label>
              <input
                id="kb-auth-email"
                className="kb-input"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="fan@krikbuzz.live"
                autoFocus={mode === 'login'}
                required
              />
            </div>
            <div className="kb-field">
              <label htmlFor="kb-auth-password" className="kb-field__label">Password</label>
              <input
                id="kb-auth-password"
                className="kb-input"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={6}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 6 characters"
                required
              />
            </div>
            <button type="submit" className="kb-btn-primary" disabled={busy}>
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
