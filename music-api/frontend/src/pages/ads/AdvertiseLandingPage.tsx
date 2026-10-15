import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useAdvertiser } from '../../context/AdvertiserContext';
import { AdvertiserOnboardingModal } from './AdvertiserOnboardingModal';
import './AdvertiserPortal.css';

export default function AdvertiseLandingPage() {
  const { isAuthenticated } = useAuth();
  const { hasAdvertiserAccount, theme, toggleTheme } = useAdvertiser();
  const navigate = useNavigate();
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  useEffect(() => {
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = theme === 'light' ? '#FFFFFF' : '#0B0B0D';
    return () => {
      document.body.style.backgroundColor = prevBg;
    };
  }, [theme]);

  const handleCtaClick = () => {
    if (!isAuthenticated) {
      navigate('/login', {
        state: {
          from: '/advertiser/dashboard',
          message: 'Sign in or create an account to start advertising on Salemx.',
        },
      });
      return;
    }

    if (!hasAdvertiserAccount) {
      setIsOnboardingOpen(true);
      return;
    }

    navigate('/advertiser/campaigns/new');
  };

  return (
    <div className="advertiser-portal-shell" data-advertiser-theme={theme}>
      {/* Landing Header */}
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
              <div className="advertiser-account-meta">Reach Music Fans & Reel Viewers</div>
            </div>
          </div>

          <nav className="advertiser-portal-nav" aria-label="Landing navigation">
            <NavLink to="/advertise" end className="advertiser-nav-item active">
              Overview
            </NavLink>
            <NavLink to="/advertise/pricing" className="advertiser-nav-item">
              Pricing & Plans
            </NavLink>
            {isAuthenticated && hasAdvertiserAccount && (
              <NavLink to="/advertiser/dashboard" className="advertiser-nav-item">
                Advertiser Portal
              </NavLink>
            )}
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

            {isAuthenticated ? (
              <button
                type="button"
                className="ad-btn ad-btn-primary ad-btn-sm"
                onClick={handleCtaClick}
              >
                {hasAdvertiserAccount ? 'Go to Dashboard' : 'Start Advertising'}
              </button>
            ) : (
              <NavLink to="/login" className="ad-btn ad-btn-primary ad-btn-sm">
                Sign In
              </NavLink>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="ad-landing-hero">
        <div style={{ maxWidth: 840, margin: '0 auto' }}>
          <div className="ad-hero-badge">
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--ad-primary)' }} />
            Next-Gen Streaming & Video Advertising
          </div>

          <h1 className="ad-hero-title">
            Amplify Your Brand to Millions of <span style={{ background: 'linear-gradient(135deg, #FF5E3A, #D62828)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Active Listeners</span>
          </h1>

          <p className="ad-hero-desc">
            Salemx connects artists, businesses, record labels, and agencies with highly engaged audiences streaming their favorite Afrobeats, Amapiano, Hip-Hop, podcasts, and trending video reels.
          </p>

          <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="ad-btn ad-btn-primary ad-btn-lg"
              onClick={handleCtaClick}
            >
              Get Started with Salemx Ads
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </button>
            <NavLink to="/advertise/pricing" className="ad-btn ad-btn-secondary ad-btn-lg">
              Explore Packages & Pricing
            </NavLink>
          </div>
        </div>
      </section>

      {/* Value Pillars */}
      <section className="advertiser-container" style={{ paddingTop: 30, paddingBottom: 50 }}>
        <div className="ad-section-header">
          <h2 className="ad-section-heading">
            Why Advertise on Salemx?
          </h2>
          <p className="ad-section-subheading">
            High-converting native placements engineered specifically for audio and short-form video streaming.
          </p>
        </div>

        <div className="ad-benefits-grid">
          <div className="ad-form-card ad-benefit-card">
            <div className="ad-benefit-icon-wrap" style={{ background: 'rgba(255, 94, 58, 0.12)', color: 'var(--ad-primary)' }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 20V10M18 20V4M6 20v-4" />
              </svg>
            </div>
            <h3 className="ad-benefit-title">Deep Listener Engagement</h3>
            <p className="ad-benefit-desc">
              Connect with users during peak immersion moments—while discovering new music, playlists, and watching viral video reels.
            </p>
          </div>

          <div className="ad-form-card ad-benefit-card">
            <div className="ad-benefit-icon-wrap" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#059669' }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </div>
            <h3 className="ad-benefit-title">High-Impact Native Formats</h3>
            <p className="ad-benefit-desc">
              Blend seamlessly into the player UI and reels feed with crisp visual banners and full-screen vertical video creatives.
            </p>
          </div>

          <div className="ad-form-card ad-benefit-card">
            <div className="ad-benefit-icon-wrap" style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#2563EB' }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="m4.93 4.93 4.24 4.24M14.83 9.17l4.24-4.24M14.83 14.83l4.24 4.24M9.17 14.83l-4.24 4.24" />
              </svg>
            </div>
            <h3 className="ad-benefit-title">Direct Traffic & Conversion</h3>
            <p className="ad-benefit-desc">
              Direct listeners to your website, tickets page, merch store, or streaming profiles with custom call-to-action buttons.
            </p>
          </div>

          <div className="ad-form-card ad-benefit-card">
            <div className="ad-benefit-icon-wrap" style={{ background: 'rgba(168, 85, 247, 0.12)', color: '#9333EA' }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
            </div>
            <h3 className="ad-benefit-title">Transparent Self-Service</h3>
            <p className="ad-benefit-desc">
              Manage your campaigns, upload creative assets to Cloudflare R2, and monitor moderation status in real-time.
            </p>
          </div>
        </div>
      </section>

      {/* Advertising Placements Breakdown */}
      <section className="ad-landing-inventory-section">
        <div className="advertiser-container" style={{ padding: 0 }}>
          <div className="ad-section-header" style={{ marginBottom: 44 }}>
            <h2 className="ad-section-heading">
              Advertising Formats & Inventory
            </h2>
            <p className="ad-section-subheading">
              Designed to deliver maximum visibility while preserving a world-class listening and viewing experience.
            </p>
          </div>

          <div className="ad-inventory-grid">
            {/* Music Feed Banner */}
            <div className="ad-form-card ad-inventory-card">
              <div className="ad-inventory-header">
                <span className="ad-badge ad-badge-active">Available Now</span>
                <span className="ad-inventory-tag">Music Section</span>
              </div>
              <h3 className="ad-inventory-title">Music Feed Banner</h3>
              <p className="ad-inventory-desc">
                Prominently displayed banner graphics in the music feed, artist profile pages, and category views. Ideal for release launches, concerts, and brand awareness.
              </p>
              <ul className="ad-inventory-features">
                <li>✓ Formats: JPG, PNG, WebP (Images)</li>
                <li>✓ Direct Click URL integration</li>
                <li>✓ Native responsive placement</li>
              </ul>
              <button
                type="button"
                className="ad-btn ad-btn-outline ad-btn-sm"
                onClick={handleCtaClick}
              >
                Create Feed Banner Campaign
              </button>
            </div>

            {/* Reels Feed Sponsored */}
            <div className="ad-form-card ad-inventory-card ad-inventory-featured">
              <div className="ad-inventory-header">
                <span className="ad-badge ad-badge-active">Featured Inventory</span>
                <span className="ad-inventory-tag">Reels Section</span>
              </div>
              <h3 className="ad-inventory-title">Reels Feed Sponsored</h3>
              <p className="ad-inventory-desc">
                Full-screen vertical videos seamlessly integrated between user reels. Drives maximum attention with high completion rates and immediate action buttons.
              </p>
              <ul className="ad-inventory-features">
                <li>✓ Formats: MP4, MOV, WebM (9:16 Video)</li>
                <li>✓ Up to 30s high-definition video</li>
                <li>✓ Interactive CTA overlay</li>
              </ul>
              <button
                type="button"
                className="ad-btn ad-btn-primary ad-btn-sm"
                onClick={handleCtaClick}
              >
                Create Reels Video Campaign
              </button>
            </div>

            {/* Music Audio Interstitial */}
            <div className="ad-form-card ad-inventory-card ad-inventory-upcoming">
              <div className="ad-inventory-header">
                <span className="ad-badge ad-badge-draft">Coming Soon</span>
                <span className="ad-inventory-tag">Audio Streams</span>
              </div>
              <h3 className="ad-inventory-title">Audio Interstitials</h3>
              <p className="ad-inventory-desc">
                High-recall studio audio advertisements played during listening sessions for free-tier users, accompanied by synchronized companion cover art.
              </p>
              <ul className="ad-inventory-features">
                <li>✓ Formats: MP3, AAC, M4A (Audio)</li>
                <li>✓ In review with platform operations</li>
                <li>✓ Guaranteed auditory delivery</li>
              </ul>
              <NavLink to="/advertise/pricing" className="ad-btn ad-btn-secondary ad-btn-sm">
                View Launch Roadmap
              </NavLink>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA Callout */}
      <section className="advertiser-container" style={{ padding: '70px 24px', textAlign: 'center' }}>
        <div className="ad-landing-cta-card">
          <h2 style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--ad-text-main)', letterSpacing: '-0.025em', margin: '0 0 14px' }}>
            Ready to Accelerate Your Growth?
          </h2>
          <p style={{ color: 'var(--ad-text-muted)', fontSize: '1.05rem', lineHeight: 1.6, maxWidth: 600, margin: '0 auto 28px' }}>
            Register your business or artist profile on Salemx Ads today and launch your first campaign in minutes.
          </p>
          <button
            type="button"
            className="ad-btn ad-btn-primary ad-btn-lg"
            onClick={handleCtaClick}
          >
            Start Advertising on Salemx
          </button>
        </div>
      </section>

      <AdvertiserOnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        onSuccess={() => {
          setIsOnboardingOpen(false);
          navigate('/advertiser/campaigns/new');
        }}
      />
    </div>
  );
}
