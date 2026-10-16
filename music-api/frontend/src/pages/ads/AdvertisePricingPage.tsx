import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useAdvertiser } from '../../context/AdvertiserContext';
import { getAdvertisingPlans } from '../../lib/adsApi';
import type { AdvertisingPlan } from '../../types/ads';
import { AdvertiserOnboardingModal } from './AdvertiserOnboardingModal';
import './AdvertiserPortal.css';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function AdvertisePricingPage() {
  const { isAuthenticated } = useAuth();
  const { hasAdvertiserAccount, theme, toggleTheme } = useAdvertiser();
  const navigate = useNavigate();

  const [plans, setPlans] = useState<AdvertisingPlan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [selectedPlanForOnboarding, setSelectedPlanForOnboarding] = useState<AdvertisingPlan | null>(null);

  useEffect(() => {
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = theme === 'light' ? '#FFFFFF' : '#0B0B0D';
    return () => {
      document.body.style.backgroundColor = prevBg;
    };
  }, [theme]);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    getAdvertisingPlans()
      .then((data) => {
        if (mounted) {
          setPlans(data || []);
          setError(null);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to load advertising plans');
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectPlan = (plan: AdvertisingPlan) => {
    if (!plan.is_active) return;

    if (!isAuthenticated) {
      navigate('/login', {
        state: {
          from: `/advertiser/campaigns/new?plan_id=${plan.id}`,
          message: 'Sign in to create a campaign with this package.',
        },
      });
      return;
    }

    if (!hasAdvertiserAccount) {
      setSelectedPlanForOnboarding(plan);
      setIsOnboardingOpen(true);
      return;
    }

    navigate(`/advertiser/campaigns/new?plan_id=${plan.id}`);
  };

  return (
    <div className="advertiser-portal-shell" data-advertiser-theme={theme}>
      {/* Header */}
      <header className="advertiser-portal-header">
        <div className="advertiser-portal-header-inner">
          <div className="advertiser-brand-badge">
            <NavLink to="/advertise" style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
              <div className="advertiser-brand-icon">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
              </div>
              <div>
                <div className="advertiser-brand-title">Salemx Ads</div>
                <div className="advertiser-account-meta">Plans & Pricing</div>
              </div>
            </NavLink>
          </div>

          <nav className="advertiser-portal-nav" aria-label="Pricing navigation">
            <NavLink to="/advertise" className="advertiser-nav-item">
              Overview
            </NavLink>
            <NavLink to="/advertise/pricing" end className="advertiser-nav-item active">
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
              <NavLink to="/advertiser/dashboard" className="ad-btn ad-btn-primary ad-btn-sm">
                Dashboard
              </NavLink>
            ) : (
              <NavLink to="/login" className="ad-btn ad-btn-primary ad-btn-sm">
                Sign In
              </NavLink>
            )}
          </div>
        </div>
      </header>

      <div className="advertiser-container">
        {/* Title row */}
        <div style={{ textAlign: 'center', maxWidth: 720, margin: '30px auto 40px' }}>
          <h1 className="advertiser-page-heading" style={{ fontSize: '2.5rem', marginBottom: 12 }}>
            Transparent Advertising Plans
          </h1>
          <p className="advertiser-page-subheading" style={{ fontSize: '1.05rem', lineHeight: 1.5 }}>
            Select a package designed to amplify your reach across Salemx music feeds and video reels. All packages include direct click-through routing and creative asset hosting.
          </p>
        </div>

        {/* Notice regarding pricing governance */}
        <div className="ad-notice ad-notice-info" style={{ maxWidth: 960, margin: '0 auto 32px' }}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 2 }}>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <div>
            <strong>Pricing Notice:</strong> Packages marked as <em>In Review</em> are currently awaiting formal pricing committee confirmation. You may review prospective package features, but bookings for inactive packages will open upon official approval.
          </div>
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <div style={{ display: 'inline-block', width: 36, height: 36, border: '3px solid rgba(255, 94, 58, 0.2)', borderTopColor: '#FF5E3A', borderRadius: '50%', animation: 'adSpin 0.8s linear infinite' }} />
            <p style={{ marginTop: 16, color: 'var(--ad-text-muted)' }}>Loading official advertising packages...</p>
          </div>
        ) : error ? (
          <div className="ad-notice ad-notice-warn" style={{ maxWidth: 600, margin: '40px auto' }}>
            <div>
              <strong>Failed to load plans:</strong> {error}
            </div>
          </div>
        ) : plans.length === 0 ? (
          <div className="ad-form-card" style={{ textAlign: 'center', padding: '60px 20px' }}>
            <p style={{ color: 'var(--ad-text-muted)' }}>No advertising packages currently published.</p>
          </div>
        ) : (
          <div className="ad-pricing-grid" style={{ maxWidth: 1100, margin: '0 auto 50px' }}>
            {plans.map((plan) => {
              const isInactive = !plan.is_active;
              const isFeatured = Boolean(plan.is_featured);

              return (
                <div
                  key={plan.id}
                  className={`ad-plan-card ${isFeatured ? 'featured' : ''} ${isInactive ? 'inactive' : ''}`}
                  style={{
                    opacity: isInactive ? 0.88 : 1,
                    position: 'relative',
                  }}
                >
                  {isInactive ? (
                    <span className="ad-badge ad-badge-draft" style={{ position: 'absolute', top: 18, right: 18 }}>
                      Currently Unavailable
                    </span>
                  ) : isFeatured ? (
                    <span className="ad-plan-badge">Featured</span>
                  ) : null}

                  <h3 className="ad-plan-name">{plan.name}</h3>
                  <div className="ad-plan-desc">{plan.description || 'Full-funnel campaign package across Salemx placements.'}</div>

                  <div className="ad-plan-price-wrap">
                    <span className="ad-plan-price">
                      {formatMoney(plan.price_amount, plan.currency)}
                    </span>
                    <span className="ad-plan-duration">
                      Campaign Duration: {plan.duration_days} Days
                    </span>
                  </div>

                  <ul className="ad-plan-features">
                    {plan.features && plan.features.length > 0 ? (
                      plan.features.map((feat, i) => (
                        <li key={i}>
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>{feat}</span>
                        </li>
                      ))
                    ) : (
                      <>
                        <li>
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>Multi-placement campaign delivery</span>
                        </li>
                        <li>
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>Full Cloudflare R2 media hosting</span>
                        </li>
                        <li>
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>Performance impression tracking</span>
                        </li>
                      </>
                    )}
                  </ul>

                  <button
                    type="button"
                    className={`ad-btn ${isInactive ? 'ad-btn-secondary' : isFeatured ? 'ad-btn-primary' : 'ad-btn-outline'} ad-btn-lg`}
                    disabled={isInactive}
                    aria-disabled={isInactive}
                    aria-label={isInactive ? `${plan.name} is currently unavailable` : `Select ${plan.name} package`}
                    onClick={() => handleSelectPlan(plan)}
                    style={{ width: '100%', cursor: isInactive ? 'not-allowed' : 'pointer' }}
                  >
                    {isInactive ? 'Currently Unavailable' : isFeatured ? 'Advertise Now' : 'Get Started'}
                  </button>

                  {isInactive && (
                    <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: 'var(--ad-text-muted)', textAlign: 'center' }}>
                      This package is awaiting administrator activation and is not available for purchase.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Custom Campaigns Section */}
        <div className="ad-form-card" style={{ maxWidth: 960, margin: '0 auto', textAlign: 'center', padding: '36px 24px' }}>
          <h3 style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--ad-text-main)', margin: '0 0 10px' }}>
            Looking for Custom Budgets or Enterprise Placements?
          </h3>
          <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.92rem', maxWidth: 640, margin: '0 auto 20px', lineHeight: 1.5 }}>
            You can also configure flexible custom campaigns with your preferred daily budgets and custom schedules inside the campaign builder.
          </p>
          {isAuthenticated ? (
            <NavLink to="/advertiser/campaigns/new" className="ad-btn ad-btn-primary">
              Build a Custom Campaign
            </NavLink>
          ) : (
            <NavLink to="/login" className="ad-btn ad-btn-primary">
              Sign In to Build Campaign
            </NavLink>
          )}
        </div>
      </div>

      <AdvertiserOnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => {
          setIsOnboardingOpen(false);
          setSelectedPlanForOnboarding(null);
        }}
        onSuccess={() => {
          setIsOnboardingOpen(false);
          if (selectedPlanForOnboarding) {
            navigate(`/advertiser/campaigns/new?plan_id=${selectedPlanForOnboarding.id}`);
          } else {
            navigate('/advertiser/dashboard');
          }
        }}
      />
    </div>
  );
}
