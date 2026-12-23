import React from 'react';
import { Bell, LogIn, Shield, Sparkles, User } from 'lucide-react';

const HEADER_TABS = [
  { id: 'commentary', label: 'Commentary' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'news', label: 'News' }
];

export function KbTopbar({
  wsStatus,
  wicketAlerts,
  onToggleAlerts,
  user,
  onLogout,
  onOpenAuth,
  mainTab,
  onMainTabChange,
  onOpenAsk
}) {
  const isLive = wsStatus === 'live';
  const statusLabel = isLive ? 'LIVE' : wsStatus === 'offline' ? 'OFFLINE' : 'UPDATING';

  return (
    <header className="kb-header">
      <div className="kb-header__inner">
        <div className="kb-header__left">
          <div className="kb-header__brand">
            <span className="kb-header__wordmark">krikbuzz</span>
            <span className="kb-live-pill" aria-live="polite">
              {isLive && <span className="kb-live-pill__dot" aria-hidden="true" />}
              {statusLabel}
            </span>
          </div>

          <nav className="kb-header__nav" aria-label="Primary sections">
            {HEADER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onMainTabChange?.(t.id)}
                className={`kb-header__nav-btn ${mainTab === t.id ? 'kb-header__nav-btn--active' : ''}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="kb-header__controls">
          {onOpenAsk && (
            <button
              type="button"
              className="kb-header__btn kb-header__btn--ask"
              onClick={onOpenAsk}
              aria-label="Open Ask the Match"
              title="Ask the Match"
            >
              <Sparkles size={14} aria-hidden="true" />
            </button>
          )}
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
    </header>
  );
}
