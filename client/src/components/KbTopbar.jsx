import React, { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, LogIn, LogOut, Moon, Shield, Sparkles, Sun } from 'lucide-react';
import { handleKbTabKeyDown } from '../utils/kbTabNavigation.js';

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
  onOpenAsk,
  theme,
  onToggleTheme
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const isLive = wsStatus === 'live';
  const statusLabel = isLive ? 'LIVE' : wsStatus === 'offline' ? 'OFFLINE' : 'UPDATING';
  const initial = user?.name ? user.name.trim().charAt(0).toUpperCase() : 'U';
  const shortName = user?.role === 'admin' ? 'Admin' : (user?.name || 'Fan').split(' ')[0];

  useEffect(() => {
    if (!menuOpen) return undefined;
    function onDocClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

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

          <nav className="kb-header__nav" role="tablist" aria-label="Main match views" aria-orientation="horizontal">
            {HEADER_TABS.map((t) => (
              <button
                key={t.id}
                id={`kb-main-tab-desktop-${t.id}`}
                type="button"
                role="tab"
                aria-selected={mainTab === t.id}
                aria-controls="kb-main-panel-desktop"
                tabIndex={mainTab === t.id ? 0 : -1}
                onClick={() => onMainTabChange?.(t.id)}
                onKeyDown={(event) => handleKbTabKeyDown(event, HEADER_TABS, mainTab, (id) => onMainTabChange?.(id), 'kb-main-tab-desktop')}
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
            className="kb-header__btn kb-theme-toggle"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`kb-header__btn kb-header__icon-btn ${wicketAlerts ? 'kb-header__btn--alert-on' : ''}`}
            onClick={onToggleAlerts}
            aria-label={wicketAlerts ? 'Disable wicket notifications' : 'Enable wicket notifications'}
            title="Wicket Notifications"
          >
            <Bell size={14} aria-hidden="true" />
          </button>

          {user ? (
            <div className="kb-account" ref={menuRef}>
              <button
                type="button"
                className={`kb-header__btn kb-account__trigger ${user.role === 'admin' ? 'kb-header__btn--admin' : ''}`}
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
              >
                <span className="kb-account__avatar" aria-hidden="true">
                  {user.role === 'admin' ? <Shield size={12} /> : initial}
                </span>
                <span className="kb-account__name">{shortName}</span>
                <ChevronDown size={13} className={`kb-account__chev ${menuOpen ? 'kb-account__chev--open' : ''}`} aria-hidden="true" />
              </button>

              {menuOpen && (
                <div className="kb-account__menu" role="menu">
                  <div className="kb-account__info">
                    <div className="kb-account__info-top">
                      <strong className="kb-account__full-name">{user.name}</strong>
                      <span className={`kb-account__role ${user.role === 'admin' ? 'kb-account__role--admin' : ''}`}>
                        {user.role === 'admin' ? 'Admin' : 'Fan'}
                      </span>
                    </div>
                    <span className="kb-account__email">{user.email}</span>
                  </div>
                  <div className="kb-account__divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="kb-account__logout"
                    onClick={() => { setMenuOpen(false); onLogout(); }}
                  >
                    <LogOut size={14} aria-hidden="true" />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="kb-header__btn kb-header__btn--auth"
              onClick={onOpenAuth}
              aria-label="Sign In or Sign Up"
              title="Sign In or Sign Up"
            >
              <LogIn size={14} aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
