import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useAdvertiser } from '../../context/AdvertiserContext';
import { AdvertiserOnboardingModal } from '../../pages/ads/AdvertiserOnboardingModal';
import '../../pages/ads/AdvertiserPortal.css';

export function AdvertiserLayout() {
  const { isAuthenticated, isLoadingIdentity } = useAuth();
  const { advertiser, isLoadingAdvertiser, hasAdvertiserAccount, theme, toggleTheme } = useAdvertiser();
  const location = useLocation();
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  useEffect(() => {
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = theme === 'light' ? '#FFFFFF' : '#0B0B0D';
    return () => {
      document.body.style.backgroundColor = prevBg;
    };
  }, [theme]);

  if (isLoadingIdentity || isLoadingAdvertiser) {
    return (
      <div className="advertiser-portal-shell" data-advertiser-theme={theme}>
        <div className="advertiser-container" style={{ textAlign: 'center', padding: '100px 20px' }}>
          <div style={{ display: 'inline-block', width: 36, height: 36, border: '3px solid rgba(255, 94, 58, 0.2)', borderTopColor: '#FF5E3A', borderRadius: '50%', animation: 'adSpin 0.8s linear infinite' }} />
          <p style={{ marginTop: 16, color: 'var(--ad-text-muted)' }}>Loading Advertiser Portal...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: location.pathname + location.search,
          message: 'Please log in to access the Salemx Advertiser Portal.',
        }}
      />
    );
  }

  // If user is authenticated but hasn't created an advertiser profile yet:
  if (!hasAdvertiserAccount) {
    return (
      <div className="advertiser-portal-shell" data-advertiser-theme={theme}>
        <header className="advertiser-portal-header">
          <div className="advertiser-portal-header-inner">
            <div className="advertiser-brand-badge">
              <div className="advertiser-brand-icon">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
              </div>
              <div>
                <div className="advertiser-brand-title">Salemx Ads</div>
                <div className="advertiser-account-meta">Advertiser Portal</div>
              </div>
            </div>

            <div className="advertiser-portal-actions">
              <button
                type="button"
                className="advertiser-theme-btn"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="5" />
                    <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                )}
              </button>

              <NavLink to="/" className="ad-btn ad-btn-outline ad-btn-sm">
                Back to Salemx
              </NavLink>
            </div>
          </div>
        </header>

        <div className="advertiser-container">
          <div style={{ maxWidth: 640, margin: '60px auto', textAlign: 'center' }}>
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, rgba(255, 94, 58, 0.2), rgba(214, 40, 40, 0.2))',
                color: 'var(--ad-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 24px',
              }}
            >
              <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </div>

            <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: 12, color: 'var(--ad-text-main)' }}>
              Welcome to Salemx Ads
            </h1>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '1rem', lineHeight: 1.6, marginBottom: 32 }}>
              Promote your brand, music releases, merchandise, or services directly to engaged music lovers and video viewers across the Salemx platform. Set up your advertiser account to start creating high-impact campaigns.
            </p>

            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ad-btn ad-btn-primary ad-btn-lg"
                onClick={() => setIsOnboardingOpen(true)}
              >
                Create Advertiser Account
              </button>
              <NavLink to="/advertise" className="ad-btn ad-btn-secondary ad-btn-lg">
                Learn About Salemx Ads
              </NavLink>
            </div>
          </div>
        </div>

        <AdvertiserOnboardingModal
          isOpen={isOnboardingOpen}
          onClose={() => setIsOnboardingOpen(false)}
          onSuccess={() => setIsOnboardingOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className="advertiser-portal-shell" data-advertiser-theme={theme}>
      <header className="advertiser-portal-header">
        <div className="advertiser-portal-header-inner">
          <div className="advertiser-brand-badge">
            <NavLink to="/advertiser/dashboard" style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
              <div className="advertiser-brand-icon">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
              </div>
              <div>
                <div className="advertiser-brand-title">Salemx Ads</div>
                <div className="advertiser-account-meta">
                  <span>{advertiser?.display_name || 'Advertiser'}</span>
                  <span className={`ad-badge ad-badge-${advertiser?.verification_status || 'unverified'}`}>
                    {advertiser?.verification_status}
                  </span>
                </div>
              </div>
            </NavLink>
          </div>

          <nav className="advertiser-portal-nav" aria-label="Advertiser navigation">
            <NavLink
              to="/advertiser/dashboard"
              end
              className={({ isActive }) => `advertiser-nav-item ${isActive ? 'active' : ''}`}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
              Dashboard
            </NavLink>
            <NavLink
              to="/advertiser/campaigns"
              end
              className={({ isActive }) => `advertiser-nav-item ${isActive ? 'active' : ''}`}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
              </svg>
              Campaigns
            </NavLink>
            <NavLink
              to="/advertiser/campaigns/new"
              className={({ isActive }) => `advertiser-nav-item ${isActive ? 'active' : ''}`}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              New Campaign
            </NavLink>
            <NavLink
              to="/advertiser/billing"
              className={({ isActive }) => `advertiser-nav-item ${isActive ? 'active' : ''}`}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
                <line x1="1" y1="10" x2="23" y2="10" />
              </svg>
              Billing
            </NavLink>
            <NavLink
              to="/advertise/pricing"
              className={({ isActive }) => `advertiser-nav-item ${isActive ? 'active' : ''}`}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </svg>
              Plans & Pricing
            </NavLink>
          </nav>

          <div className="advertiser-portal-actions">
            <button
              type="button"
              className="advertiser-theme-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? (
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="5" />
                  <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>

            <NavLink to="/" className="ad-btn ad-btn-outline ad-btn-sm">
              Back to Salemx
            </NavLink>
          </div>
        </div>
      </header>

      <Outlet />
    </div>
  );
}
export default AdvertiserLayout;
