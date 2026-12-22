import React from 'react';
import { Bell, LogIn, Shield, User } from 'lucide-react';

const TABS = [
  { id: 'commentary', label: 'Commentary' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'chat', label: 'Fan Chat' },
  { id: 'ask', label: 'Ask AI' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'news', label: 'News' }
];

export function KbTopbar({
  wsStatus,
  wicketAlerts,
  onToggleAlerts,
  user,
  onLogout,
  onOpenAuth,
  activeTab,
  onTabChange
}) {
  const isLive = wsStatus === 'live';
  const statusLabel = isLive ? 'LIVE' : wsStatus === 'offline' ? 'OFFLINE' : 'UPDATING';

  return (
    <header className="kb-header">
      <div className="kb-header__inner">
        <div className="kb-header__brand">
          <span className="kb-header__wordmark">krikbuzz</span>
          <span className="kb-live-pill" aria-live="polite">
            {isLive && <span className="kb-live-pill__dot" aria-hidden="true" />}
            {statusLabel}
          </span>
        </div>

        <div className="kb-header__controls">
          <button
            type="button"
            className={`kb-header__btn ${wicketAlerts ? 'kb-header__btn--alert-on' : ''}`}
            onClick={onToggleAlerts}
            aria-label={wicketAlerts ? 'Disable wicket notifications' : 'Enable wicket notifications'}
            title="Wicket Notifications"
          >
            <Bell size={14} aria-hidden="true" />
          </button>

          {user ? (
            <button
              type="button"
              className={`kb-header__btn ${user.role === 'admin' ? 'kb-header__btn--admin' : ''}`}
              onClick={onLogout}
              title={`Signed in as ${user.name} (${user.role}) - click to logout`}
            >
              {user.role === 'admin' ? <Shield size={13} aria-hidden="true" /> : <User size={13} aria-hidden="true" />}
              <span>{user.role === 'admin' ? 'Admin' : user.name.split(' ')[0]} · Out</span>
            </button>
          ) : (
            <button type="button" className="kb-header__btn" onClick={onOpenAuth} aria-label="Sign In or Sign Up">
              <LogIn size={14} aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>

      <nav className="kb-subnav" aria-label="Match sections">
        <div className="kb-subnav__inner">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`kb-subnav__tab ${activeTab === t.id ? 'kb-subnav__tab--active' : ''}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </header>
  );
}
