import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import AdminNav from '../../../components/admin/AdminNav';
import AdminAdsNav from '../../../components/admin/AdminAdsNav';
import { useAuth } from '../../../context/AuthContext';
import { getAdminAdsOverview } from '../../../lib/adminAdsApi';
import type { AdminAdOverview } from '../../../types/ads';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function AdminAdsOverviewPage() {
  const { token } = useAuth();
  const [overview, setOverview] = useState<AdminAdOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function loadData() {
      try {
        setIsLoading(true);
        setError('');
        const data = await getAdminAdsOverview(token!);
        if (!cancelled) {
          setOverview(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load advertising metrics');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const stats = overview
    ? [
        { label: 'Total Advertisers', value: overview.total_advertisers.toLocaleString() },
        { label: 'Total Campaigns', value: overview.total_campaigns.toLocaleString() },
        { label: 'Pending Approvals', value: overview.pending_campaigns.toLocaleString(), highlight: overview.pending_campaigns > 0 },
        { label: 'Active Campaigns', value: overview.active_campaigns.toLocaleString() },
        { label: 'Verified Ad Revenue', value: formatMoney(overview.total_revenue_minor) },
        { label: 'Pending Payments', value: overview.pending_payments.toLocaleString() },
        { label: 'Approved Creatives', value: overview.approved_creatives.toLocaleString() },
        { label: 'Rejected Creatives', value: overview.rejected_creatives.toLocaleString() },
      ]
    : [];

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h2>Advertising Overview</h2>
        </div>

        {overview && (
          <span className="text-button">
            Generated {new Date(overview.generated_at).toLocaleString()}
          </span>
        )}
      </header>

      <AdminNav />
      <AdminAdsNav />

      <section className="section">
        {isLoading && (
          <section className="content-panel">
            <p>Loading advertising performance metrics...</p>
          </section>
        )}

        {!isLoading && error && (
          <section className="content-panel">
            <p style={{ color: 'var(--color-danger, #ef4444)' }}>{error}</p>
          </section>
        )}

        {!isLoading && !error && overview && (
          <>
            <div className="admin-stat-grid">
              {stats.map((stat) => (
                <article
                  key={stat.label}
                  className="admin-stat-card"
                  style={stat.highlight ? { borderColor: 'var(--color-warning, #f59e0b)' } : undefined}
                >
                  <p
                    className="admin-stat-value"
                    style={stat.highlight ? { color: 'var(--color-warning, #f59e0b)' } : undefined}
                  >
                    {stat.value}
                  </p>
                  <p className="admin-stat-label">{stat.label}</p>
                </article>
              ))}
            </div>

            <div style={{ marginTop: 32, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
              <section className="content-panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ margin: '0 0 8px' }}>Packages & Pricing</h3>
                  <p style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.9rem', lineHeight: 1.5 }}>
                    Configure tier pricing in NGN, manage feature matrices, activate or deactivate self-serve packages, and designate featured plans.
                  </p>
                </div>
                <div style={{ marginTop: 16 }}>
                  <NavLink to="/admin/advertising/plans" className="admin-btn primary">
                    Manage Plans &rarr;
                  </NavLink>
                </div>
              </section>

              <section className="content-panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ margin: '0 0 8px' }}>Campaign Moderation</h3>
                  <p style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.9rem', lineHeight: 1.5 }}>
                    Review submitted campaigns, verify funding coverage, inspect advertiser details, and approve or reject campaigns with reason audit logs.
                  </p>
                </div>
                <div style={{ marginTop: 16 }}>
                  <NavLink to="/admin/advertising/campaigns" className="admin-btn primary">
                    Review Campaigns ({overview.pending_campaigns}) &rarr;
                  </NavLink>
                </div>
              </section>

              <section className="content-panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ margin: '0 0 8px' }}>Creative Assets</h3>
                  <p style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.9rem', lineHeight: 1.5 }}>
                    Inspect uploaded banners, video reels, and audio creatives before approval. Guard platform branding and community standards.
                  </p>
                </div>
                <div style={{ marginTop: 16 }}>
                  <NavLink to="/admin/advertising/creatives" className="admin-btn primary">
                    Review Creatives &rarr;
                  </NavLink>
                </div>
              </section>

              <section className="content-panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ margin: '0 0 8px' }}>Ad Placements</h3>
                  <p style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.9rem', lineHeight: 1.5 }}>
                    Control Music Feed Banner, Reels Feed Video, and interstitial inventory states across desktop and mobile clients.
                  </p>
                </div>
                <div style={{ marginTop: 16 }}>
                  <NavLink to="/admin/advertising/placements" className="admin-btn primary">
                    Configure Placements &rarr;
                  </NavLink>
                </div>
              </section>
            </div>
          </>
        )}
      </section>
    </>
  );
}
