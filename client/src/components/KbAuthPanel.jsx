import React, { useState } from 'react';
import { kbFetch } from '../api/kbClient.js';

export function KbAuthPanel({ onAuthSuccess }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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
    <section className="kb-card" aria-label="Authentication">
      <div className="kb-row kb-row--between kb-row--wrap" style={{ marginBottom: 10 }}>
        <strong>{mode === 'login' ? 'Log In' : 'Create Fan Account'}</strong>
        <div className="kb-row">
          <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" disabled={busy} onClick={() => quickLogin('fan@krikbuzz.live', 'Fan@123')}>
            Demo Fan
          </button>
          <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" disabled={busy} onClick={() => quickLogin('admin@krikbuzz.live', 'Admin@123')}>
            Demo Admin
          </button>
        </div>
      </div>

      {error && <div className="kb-alert kb-alert--error" role="alert">{error}</div>}

      <form className="kb-stack" onSubmit={submit}>
        {mode === 'signup' && (
          <input className="kb-input" placeholder="Full Name" value={name} onChange={(e) => setName(e.target.value)} required />
        )}
        <input className="kb-input" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className="kb-input" type="password" placeholder="Password (min 6 chars)" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <div className="kb-row kb-row--wrap">
          <button type="submit" className="kb-btn" disabled={busy}>
            {mode === 'login' ? 'Log In' : 'Sign Up'}
          </button>
          <button type="button" className="kb-btn kb-btn--secondary" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'Need an account?' : 'Have an account?'}
          </button>
        </div>
      </form>
    </section>
  );
}
