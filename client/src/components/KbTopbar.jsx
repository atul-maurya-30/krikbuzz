import React from 'react';
import { Bell, Radio, Wifi, WifiOff } from 'lucide-react';

export function KbTopbar({ wsStatus, wicketAlerts, onToggleAlerts, user, onLogout, onToggleAuth }) {
  const badgeClass =
    wsStatus === 'live'
      ? 'kb-badge kb-badge--live'
      : wsStatus === 'reconnecting'
      ? 'kb-badge kb-badge--reconnecting'
      : 'kb-badge kb-badge--offline';

  return (
    <header className="kb-topbar">
      <div className="kb-topbar__brand">
        <Radio size={18} color="#22c55e" aria-hidden="true" />
        <span>Krikbuzz Live</span>
        <span className={badgeClass} aria-live="polite">
          {wsStatus === 'live' ? <Wifi size={12} aria-hidden="true" /> : <WifiOff size={12} aria-hidden="true" />}
          {wsStatus}
        </span>
      </div>

      <div className="kb-topbar__actions">
        <button
          type="button"
          className="kb-btn kb-btn--secondary kb-btn--sm"
          onClick={onToggleAlerts}
          aria-label={wicketAlerts ? 'Disable wicket notifications' : 'Enable wicket notifications'}
          title="Wicket Notifications"
        >
          <Bell size={14} color={wicketAlerts ? '#22c55e' : '#94a3b8'} aria-hidden="true" />
        </button>
        {user ? (
          <button type="button" className="kb-btn kb-btn--secondary kb-btn--sm" onClick={onLogout}>
            {user.name} ({user.role}) · Logout
          </button>
        ) : (
          <button type="button" className="kb-btn kb-btn--sm" onClick={onToggleAuth}>
            Sign In
          </button>
        )}
      </div>
    </header>
  );
}
