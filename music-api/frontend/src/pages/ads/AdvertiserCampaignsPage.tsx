import { useEffect, useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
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

export default function AdvertiserCampaignsPage() {
  const { token } = useAuth();
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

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

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      const matchesSearch =
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.objective.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.plan_name && c.plan_name.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesStatus =
        statusFilter === 'all' || c.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [campaigns, searchQuery, statusFilter]);

  return (
    <div className="advertiser-container">
      {/* Title & Action */}
      <div className="advertiser-page-title-row">
        <div>
          <h1 className="advertiser-page-heading">Campaigns</h1>
          <div className="advertiser-page-subheading">
            Manage, edit, and track your active and draft ad campaigns.
          </div>
        </div>

        <NavLink to="/advertiser/campaigns/new" className="ad-btn ad-btn-primary">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          New Campaign
        </NavLink>
      </div>

      {/* Main Table Card */}
      <div className="ad-table-card">
        {/* Toolbar: Search & Status Filters */}
        <div className="ad-table-toolbar">
          <div className="ad-search-box">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              className="ad-search-input"
              placeholder="Search campaigns by name or objective..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--ad-text-muted)' }}>Status:</span>
            <select
              className="ad-form-select"
              style={{ width: 'auto', padding: '6px 12px', fontSize: '0.85rem' }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses ({campaigns.length})</option>
              <option value="draft">Drafts ({campaigns.filter((c) => c.status === 'draft').length})</option>
              <option value="pending_review">Pending Review ({campaigns.filter((c) => c.status === 'pending_review').length})</option>
              <option value="active">Active ({campaigns.filter((c) => c.status === 'active').length})</option>
              <option value="paused">Paused ({campaigns.filter((c) => c.status === 'paused').length})</option>
              <option value="completed">Completed ({campaigns.filter((c) => c.status === 'completed').length})</option>
              <option value="rejected">Rejected ({campaigns.filter((c) => c.status === 'rejected').length})</option>
            </select>
          </div>
        </div>

        {/* Content */}
        {isLoading ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--ad-text-muted)' }}>
            <div style={{ display: 'inline-block', width: 32, height: 32, border: '3px solid rgba(255, 94, 58, 0.2)', borderTopColor: '#FF5E3A', borderRadius: '50%', animation: 'adSpin 0.8s linear infinite' }} />
            <p style={{ marginTop: 12 }}>Loading campaigns...</p>
          </div>
        ) : error ? (
          <div style={{ padding: '28px 20px', color: '#EF4444' }}>
            {error}
          </div>
        ) : filteredCampaigns.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--ad-bg-subtle)', color: 'var(--ad-text-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="8" y1="12" x2="16" y2="12" />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--ad-text-main)', margin: '0 0 6px' }}>
              {searchQuery || statusFilter !== 'all' ? 'No matching campaigns' : 'No campaigns yet'}
            </h3>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem', margin: '0 0 20px' }}>
              {searchQuery || statusFilter !== 'all'
                ? 'Try adjusting your search criteria or clear your status filters.'
                : 'Create your first campaign to launch your ads on Salemx.'}
            </p>
            {searchQuery || statusFilter !== 'all' ? (
              <button
                type="button"
                className="ad-btn ad-btn-secondary ad-btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
              >
                Clear Filters
              </button>
            ) : (
              <NavLink to="/advertiser/campaigns/new" className="ad-btn ad-btn-primary ad-btn-sm">
                Create First Campaign
              </NavLink>
            )}
          </div>
        ) : (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Campaign Name</th>
                  <th>Objective</th>
                  <th>Plan & Budget</th>
                  <th>Status</th>
                  <th>Schedule</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCampaigns.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <NavLink to={`/advertiser/campaigns/${c.id}`} className="ad-table-link">
                        {c.name}
                      </NavLink>
                      <div style={{ fontSize: '0.78rem', color: 'var(--ad-text-dim)' }}>
                        ID #{c.id}
                      </div>
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>
                      {c.objective.replace(/_/g, ' ')}
                    </td>
                    <td>
                      <div><strong>{formatMoney(c.budget_amount, c.currency)}</strong></div>
                      {c.plan_name ? (
                        <span style={{ fontSize: '0.76rem', color: 'var(--ad-text-muted)' }}>
                          Plan: {c.plan_name}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.76rem', color: 'var(--ad-text-dim)' }}>
                          Custom budget
                        </span>
                      )}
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
                      {c.start_date ? new Date(c.start_date).toLocaleDateString() : 'Immediate'}
                      {c.end_date && ` → ${new Date(c.end_date).toLocaleDateString()}`}
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--ad-text-dim)' }}>
                      {new Date(c.created_at).toLocaleDateString()}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <NavLink
                        to={`/advertiser/campaigns/${c.id}`}
                        className="ad-btn ad-btn-secondary ad-btn-sm"
                      >
                        View Details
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
