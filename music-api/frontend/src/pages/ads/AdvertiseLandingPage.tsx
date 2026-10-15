import { useState } from 'react';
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
      <section style={{ padding: '70px 24px 50px', textAlign: 'center', background: 'radial-gradient(circle at 50% 10%, rgba(255, 94, 58, 0.12) 0%, transparent 60%)' }}>
        <div style={{ maxWidth: 840, margin: '0 auto' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 14px', borderRadius: 9999, background: 'rgba(255, 94, 58, 0.12)', border: '1px solid rgba(255, 94, 58, 0.25)', color: 'var(--ad-primary)', fontSize: '0.85rem', fontWeight: 600, marginBottom: 20 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--ad-primary)' }} />
            Next-Gen Streaming & Video Advertising
          </div>

          <h1 style={{ fontSize: 'clamp(2.2rem, 5vw, 3.5rem)', fontWeight: 900, lineHeight: 1.15, letterSpacing: '-0.03em', color: 'var(--ad-text-main)', margin: '0 0 20px' }}>
            Amplify Your Brand to Millions of <span style={{ background: 'linear-gradient(135deg, #FF5E3A, #D62828)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Active Listeners</span>
          </h1>

          <p style={{ fontSize: '1.15rem', color: 'var(--ad-text-muted)', lineHeight: 1.6, maxWidth: 680, margin: '0 auto 36px' }}>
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
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <h2 style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--ad-text-main)', letterSpacing: '-0.02em', margin: '0 0 10px' }}>
            Why Advertise on Salemx?
          </h2>
          <p style={{ color: 'var(--ad-text-muted)', fontSize: '1rem', maxWidth: 560, margin: '0 auto' }}>
            High-converting native placements engineered specifically for audio and short-form video streaming.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
          <div className="ad-form-card" style={{ margin: 0 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(255, 94, 58, 0.1)', color: 'var(--ad-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 20V10M18 20V4M6 20v-4" />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--ad-text-main)', margin: '0 0 8px' }}>Deep Listener Engagement</h3>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.9rem', lineHeight: 1.5, margin: 0 }}>
              Connect with users during peak immersion moments—while discovering new music, playlists, and watching viral video reels.
            </p>
          </div>

          <div className="ad-form-card" style={{ margin: 0 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(16, 185, 129, 0.1)', color: '#10B981', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--ad-text-main)', margin: '0 0 8px' }}>High-Impact Native Formats</h3>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.9rem', lineHeight: 1.5, margin: 0 }}>
              Blend seamlessly into the player UI and reels feed with crisp visual banners and full-screen vertical video creatives.
            </p>
          </div>

          <div className="ad-form-card" style={{ margin: 0 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(59, 130, 246, 0.1)', color: '#3B82F6', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="m4.93 4.93 4.24 4.24M14.83 9.17l4.24-4.24M14.83 14.83l4.24 4.24M9.17 14.83l-4.24 4.24" />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--ad-text-main)', margin: '0 0 8px' }}>Direct Traffic & Conversion</h3>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.9rem', lineHeight: 1.5, margin: 0 }}>
              Direct listeners to your website, tickets page, merch store, or streaming profiles with custom call-to-action buttons.
            </p>
          </div>

          <div className="ad-form-card" style={{ margin: 0 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(168, 85, 247, 0.1)', color: '#A855F7', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--ad-text-main)', margin: '0 0 8px' }}>Transparent Self-Service</h3>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.9rem', lineHeight: 1.5, margin: 0 }}>
              Manage your campaigns, upload creative assets to Cloudflare R2, and monitor moderation status in real-time.
            </p>
          </div>
        </div>
      </section>

      {/* Advertising Placements Breakdown */}
      <section style={{ background: 'var(--ad-bg-subtle)', borderTop: '1px solid var(--ad-border)', borderBottom: '1px solid var(--ad-border)', padding: '60px 24px' }}>
        <div className="advertiser-container" style={{ padding: 0 }}>
          <div style={{ textAlign: 'center', marginBottom: 44 }}>
            <h2 style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--ad-text-main)', letterSpacing: '-0.02em', margin: '0 0 10px' }}>
              Advertising Formats & Inventory
            </h2>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '1rem', maxWidth: 600, margin: '0 auto' }}>
              Designed to deliver maximum visibility while preserving a world-class listening and viewing experience.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 24 }}>
            {/* Music Feed Banner */}
            <div className="ad-form-card" style={{ margin: 0, display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <span className="ad-badge ad-badge-active">Available Now</span>
                <span style={{ fontSize: '0.8rem', color: 'var(--ad-text-dim)' }}>Music Section</span>
              </div>
              <h3 style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--ad-text-main)', margin: '0 0 8px' }}>Music Feed Banner</h3>
              <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.9rem', lineHeight: 1.5, margin: '0 0 16px', flex: 1 }}>
                Prominently displayed banner graphics in the music feed, artist profile pages, and category views. Ideal for release launches, concerts, and brand awareness.
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 20px', borderTop: '1px solid var(--ad-border)', paddingTop: 12 }}>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ Formats: JPG, PNG, WebP (Images)</li>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ Direct Click URL integration</li>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ Native responsive placement</li>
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
            <div className="ad-form-card" style={{ margin: 0, display: 'flex', flexDirection: 'column', border: '1px solid var(--ad-primary)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <span className="ad-badge ad-badge-active">Featured Inventory</span>
                <span style={{ fontSize: '0.8rem', color: 'var(--ad-text-dim)' }}>Reels Section</span>
              </div>
              <h3 style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--ad-text-main)', margin: '0 0 8px' }}>Reels Feed Sponsored</h3>
              <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.9rem', lineHeight: 1.5, margin: '0 0 16px', flex: 1 }}>
                Full-screen vertical videos seamlessly integrated between user reels. Drives maximum attention with high completion rates and immediate action buttons.
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 20px', borderTop: '1px solid var(--ad-border)', paddingTop: 12 }}>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ Formats: MP4, MOV, WebM (9:16 Video)</li>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ Up to 30s high-definition video</li>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ Interactive CTA overlay</li>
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
            <div className="ad-form-card" style={{ margin: 0, display: 'flex', flexDirection: 'column', opacity: 0.85 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <span className="ad-badge ad-badge-draft">Coming Soon</span>
                <span style={{ fontSize: '0.8rem', color: 'var(--ad-text-dim)' }}>Audio Streams</span>
              </div>
              <h3 style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--ad-text-main)', margin: '0 0 8px' }}>Audio Interstitials</h3>
              <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.9rem', lineHeight: 1.5, margin: '0 0 16px', flex: 1 }}>
                High-recall studio audio advertisements played during listening sessions for free-tier users, accompanied by synchronized companion cover art.
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 20px', borderTop: '1px solid var(--ad-border)', paddingTop: 12 }}>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ Formats: MP3, AAC, M4A (Audio)</li>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ In review with platform operations</li>
                <li style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)', padding: '4px 0' }}>✓ Guaranteed auditory delivery</li>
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
        <div className="ad-form-card" style={{ maxWidth: 840, margin: '0 auto', padding: '48px 32px', background: 'linear-gradient(135deg, rgba(255, 94, 58, 0.08) 0%, rgba(214, 40, 40, 0.04) 100%)', border: '1px solid var(--ad-border-strong)' }}>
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
