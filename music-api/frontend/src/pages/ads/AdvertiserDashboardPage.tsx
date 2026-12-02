import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useAdvertiser } from '../../context/AdvertiserContext';
import { getAdvertiserCampaigns } from '../../lib/adsApi';
import type { AdCampaign } from '../../types/ads';
import './AdvertiserPortal.css';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function AdvertiserDashboardPage() {
  const { token } = useAuth();
  const { advertiser } = useAdvertiser();

  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;

    let mounted = true;
    setIsLoading(true);
    getAdvertiserCampaigns(token)
      .then((data) => {
        if (mounted) {
          setCampaigns(data || []);
          setError(null);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to load campaigns');
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [token]);

  // Status counts
  const totalCampaigns = campaigns.length;
  const activeCount = campaigns.filter((c) => c.status === 'active').length;
  const pendingCount = campaigns.filter((c) => c.status === 'pending_review').length;
  const draftCount = campaigns.filter((c) => c.status === 'draft').length;
  const totalBudgetMinor = campaigns.reduce((acc, c) => acc + (c.budget_amount || 0), 0);

  const recentCampaigns = [...campaigns]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5);

  return (
    <div className="advertiser-container">
      {/* Title & Actions Row */}
      <div className="advertiser-page-title-row">
        <div>
          <h1 className="advertiser-page-heading">Advertiser Overview</h1>
          <div className="advertiser-page-subheading">
            Welcome back, <strong>{advertiser?.display_name || 'Advertiser'}</strong>
            {advertiser?.company_name && <span> · {advertiser.company_name}</span>}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <NavLink to="/advertiser/campaigns/new" className="ad-btn ad-btn-primary">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Create Campaign
          </NavLink>
          <NavLink to="/advertiser/billing" className="ad-btn ad-btn-secondary">
            View Billing
          </NavLink>
        </div>
      </div>

      {/* Account Verification Callout if not verified */}
      {advertiser?.verification_status === 'unverified' && (
        <div className="ad-notice ad-notice-info">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 2 }}>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <div>
            <strong>Account Pending Verification:</strong> You can create and prepare draft campaigns right now. Live advertising delivery activates once your business profile is reviewed and verified by Salemx trust & safety.
          </div>
        </div>
      )}

      {/* Metric Cards */}
      <div className="advertiser-stats-grid">
        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Total Campaigns</span>
            <div className="ad-stat-icon-wrap">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
            </div>
          </div>
          <div className="ad-stat-value">{isLoading ? '—' : totalCampaigns}</div>
          <div className="ad-stat-footnote">Across all placements</div>
        </div>

        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Active Campaigns</span>
            <div className="ad-stat-icon-wrap" style={{ color: '#10B981' }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>
          </div>
          <div className="ad-stat-value" style={{ color: activeCount > 0 ? '#10B981' : undefined }}>
            {isLoading ? '—' : activeCount}
          </div>
          <div className="ad-stat-footnote">Currently delivering impressions</div>
        </div>

        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">In Review / Draft</span>
            <div className="ad-stat-icon-wrap" style={{ color: '#F59E0B' }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </div>
          </div>
          <div className="ad-stat-value">
            {isLoading ? '—' : `${pendingCount} / ${draftCount}`}
          </div>
          <div className="ad-stat-footnote">Moderation pending / drafts</div>
        </div>

        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Total Allocated Budget</span>
            <div className="ad-stat-icon-wrap" style={{ color: 'var(--ad-primary)' }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <line x1="12" y1="8" x2="12" y2="16" />
                <line x1="8" y1="12" x2="16" y2="12" />
              </svg>
            </div>
          </div>
          <div className="ad-stat-value" style={{ fontSize: '1.5rem' }}>
            {isLoading ? '—' : formatMoney(totalBudgetMinor, campaigns[0]?.currency || 'NGN')}
          </div>
          <div className="ad-stat-footnote">Cumulative campaign budgets</div>
        </div>
      </div>

      {/* Quick Actions & Advertiser Profile Bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, marginBottom: 28 }}>
        {/* Profile Card */}
        <div className="ad-form-card" style={{ margin: 0 }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 16px', color: 'var(--ad-text-main)' }}>
            Advertiser Profile
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.88rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--ad-border)', paddingBottom: 8 }}>
              <span style={{ color: 'var(--ad-text-muted)' }}>Account Name:</span>
              <strong style={{ color: 'var(--ad-text-main)' }}>{advertiser?.display_name}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--ad-border)', paddingBottom: 8 }}>
              <span style={{ color: 'var(--ad-text-muted)' }}>Account Type:</span>
              <span style={{ textTransform: 'capitalize', color: 'var(--ad-text-main)' }}>{advertiser?.account_type}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--ad-border)', paddingBottom: 8 }}>
              <span style={{ color: 'var(--ad-text-muted)' }}>Contact Email:</span>
              <span style={{ color: 'var(--ad-text-main)' }}>{advertiser?.contact_email}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--ad-text-muted)' }}>Verification Status:</span>
              <span className={`ad-badge ad-badge-${advertiser?.verification_status || 'unverified'}`}>
                {advertiser?.verification_status}
              </span>
            </div>
          </div>
        </div>

        {/* Quick Launch Card */}
        <div className="ad-form-card" style={{ margin: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 8px', color: 'var(--ad-text-main)' }}>
              Campaign Quick Actions
            </h2>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem', lineHeight: 1.5, margin: '0 0 16px' }}>
              Launch targeted campaigns on Salemx Music Feed and Video Reels to reach active listeners and viral viewers.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <NavLink to="/advertiser/campaigns/new" className="ad-btn ad-btn-primary ad-btn-sm">
              + New Campaign
            </NavLink>
            <NavLink to="/advertiser/campaigns" className="ad-btn ad-btn-secondary ad-btn-sm">
              All Campaigns ({totalCampaigns})
            </NavLink>
            <NavLink to="/advertise/pricing" className="ad-btn ad-btn-outline ad-btn-sm">
              View Packages
            </NavLink>
          </div>
        </div>
      </div>

      {/* Recent Campaigns Table */}
      <div className="ad-table-card">
        <div className="ad-table-toolbar">
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--ad-text-main)' }}>
            Recent Campaigns
          </h2>
          <NavLink to="/advertiser/campaigns" className="ad-table-link" style={{ fontSize: '0.85rem' }}>
            View all ({campaigns.length}) →
          </NavLink>
        </div>

        {isLoading ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--ad-text-muted)' }}>
            Loading campaigns...
          </div>
        ) : error ? (
          <div style={{ padding: '24px 20px', color: '#EF4444' }}>
            {error}
          </div>
        ) : recentCampaigns.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--ad-bg-subtle)', color: 'var(--ad-text-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--ad-text-main)', margin: '0 0 6px' }}>
              No Campaigns Created Yet
            </h3>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem', margin: '0 0 20px' }}>
              Create your first campaign to begin promoting your music, video, or brand on Salemx.
            </p>
            <NavLink to="/advertiser/campaigns/new" className="ad-btn ad-btn-primary ad-btn-sm">
              Create Your First Campaign
            </NavLink>
          </div>
        ) : (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Campaign Name</th>
                  <th>Objective</th>
                  <th>Budget</th>
                  <th>Status</th>
                  <th>Schedule</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {recentCampaigns.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <NavLink to={`/advertiser/campaigns/${c.id}`} className="ad-table-link">
                        {c.name}
                      </NavLink>
                      {c.plan_name && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--ad-text-dim)' }}>
                          Plan: {c.plan_name}
                        </div>
                      )}
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>
                      {c.objective.replace(/_/g, ' ')}
                    </td>
                    <td>
                      <strong>{formatMoney(c.budget_amount, c.currency)}</strong>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className={`ad-badge ad-badge-${c.status}`}>
                          {c.status.replace(/_/g, ' ')}
                        </span>
                        {c.payment_exempt && (
                          <span className="ad-badge ad-badge-active" style={{ fontSize: '0.68rem' }}>
                            Payment exempt
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>
                      {c.start_date
                        ? new Date(c.start_date).toLocaleDateString()
                        : 'Immediate'}
                      {c.end_date && ` – ${new Date(c.end_date).toLocaleDateString()}`}
                    </td>
                    <td>
                      <NavLink
                        to={`/advertiser/campaigns/${c.id}`}
                        className="ad-btn ad-btn-secondary ad-btn-sm"
                      >
                        Manage
                      </NavLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
