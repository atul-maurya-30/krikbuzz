import React from 'react';
import { Bell, LogIn, Shield, User, Wifi, WifiOff } from 'lucide-react';

const TABS = [
  { id: 'commentary', label: 'Commentary' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'chat', label: 'Fan Chat' },
  { id: 'ask', label: 'Ask AI' },
  { id: 'leaderboard', label: 'Leaderboard' }
];

export function KbTopbar({
  wsStatus,
  latestSeq,
  manualPaused,
  onToggleConnection,
  wicketAlerts,
  onToggleAlerts,
  user,
  onLogout,
  onOpenAuth,
  activeTab,
  onTabChange
}) {
  const isConnected = wsStatus === 'live';

  return (
    <header className="kb-header">
      <div className="kb-header__inner">
        <div className="kb-header__brand">
          <span className="kb-header__wordmark">krikbuzz</span>
          <span className="kb-live-pill" aria-live="polite">
            <span className="kb-live-pill__dot" aria-hidden="true" />
            {isConnected ? 'LIVE' : wsStatus}
          </span>
        </div>

        <div className="kb-header__controls">
          <div className="kb-ws-chip">
            {isConnected ? (
              <Wifi size={14} color="#a7f3d0" aria-hidden="true" />
            ) : (
              <WifiOff size={14} color="#fde047" aria-hidden="true" />
            )}
            <span className="kb-ws-chip__seq">
              {manualPaused ? `paused @ #${latestSeq}` : `seq #${latestSeq}`}
            </span>
            <button
              type="button"
              onClick={onToggleConnection}
              className={`kb-ws-chip__btn ${manualPaused ? 'kb-ws-chip__btn--warn' : ''}`}
            >
              {manualPaused ? 'Reconnect & Replay' : 'Simulate Disconnect'}
            </button>
          </div>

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
              title={`Signed in as ${user.name} (${user.role}) — click to logout`}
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
