import { useEffect, useState, useCallback } from 'react';
import AdminNav from '../../../components/admin/AdminNav';
import AdminAdsNav from '../../../components/admin/AdminAdsNav';
import AdminBadge from '../../../components/admin/AdminBadge';
import AdminPager from '../../../components/admin/AdminPager';
import { useAuth } from '../../../context/AuthContext';
import {
  approveAdminAdsCampaign,
  getAdminAdsCampaigns,
  pauseAdminAdsCampaign,
  rejectAdminAdsCampaign,
} from '../../../lib/adminAdsApi';
import type { AdminCampaignSummary } from '../../../types/ads';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'pending_review', label: 'Pending Review' },
  { value: 'active', label: 'Active' },
  { value: 'approved', label: 'Approved' },
  { value: 'paused', label: 'Paused' },
  { value: 'draft', label: 'Draft' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

function statusBadgeTone(status: string): 'ok' | 'warn' | 'neutral' | 'danger' {
  switch (status) {
    case 'active':
    case 'approved':
      return 'ok';
    case 'pending_review':
    case 'paused':
      return 'warn';
    case 'rejected':
      return 'danger';
    default:
      return 'neutral';
  }
}

export default function AdminAdsCampaignsPage() {
  const { token } = useAuth();
  const [campaigns, setCampaigns] = useState<AdminCampaignSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;

  // Modals & Action States
  const [selectedCampaign, setSelectedCampaign] = useState<AdminCampaignSummary | null>(null);
  const [rejectingCampaign, setRejectingCampaign] = useState<AdminCampaignSummary | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [modalError, setModalError] = useState('');

  const loadCampaigns = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoading(true);
      setError('');
      const offset = (page - 1) * limit;
      const res = await getAdminAdsCampaigns(token, statusFilter, search, limit, offset);
      setCampaigns(res.campaigns);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campaigns');
    } finally {
      setIsLoading(false);
    }
  }, [token, statusFilter, search, page]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  const handleApprove = async (campaign: AdminCampaignSummary) => {
    if (!token) return;
    const confirmed = window.confirm(
      `Approve campaign "${campaign.name}" for advertiser ${campaign.advertiser_name}?`,
    );
    if (!confirmed) return;

    try {
      setIsSubmittingAction(true);
      await approveAdminAdsCampaign(token, campaign.id);
      setActionMessage(`Campaign "${campaign.name}" has been approved.`);
      await loadCampaigns();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve campaign');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handlePause = async (campaign: AdminCampaignSummary) => {
    if (!token) return;
    const confirmed = window.confirm(
      `Pause active campaign "${campaign.name}"? Impressions will temporarily halt.`,
    );
    if (!confirmed) return;

    try {
      setIsSubmittingAction(true);
      await pauseAdminAdsCampaign(token, campaign.id);
      setActionMessage(`Campaign "${campaign.name}" paused.`);
      await loadCampaigns();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to pause campaign');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const openRejectModal = (campaign: AdminCampaignSummary) => {
    setRejectingCampaign(campaign);
    setRejectReason('');
    setModalError('');
  };

  const closeRejectModal = () => {
    setRejectingCampaign(null);
    setRejectReason('');
    setModalError('');
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !rejectingCampaign) return;

    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setModalError('A rejection reason is required.');
      return;
    }

    try {
      setIsSubmittingAction(true);
      setModalError('');
      await rejectAdminAdsCampaign(token, rejectingCampaign.id, trimmed);
      setActionMessage(`Campaign "${rejectingCampaign.name}" rejected.`);
      closeRejectModal();
      await loadCampaigns();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to reject campaign');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h2>Campaign Moderation</h2>
        </div>

        <span className="text-button">{total} campaigns</span>
      </header>

      <AdminNav />
      <AdminAdsNav />

      <section className="section">
        {actionMessage && (
          <div
            className="content-panel"
            style={{
              borderColor: 'var(--color-success, #10b981)',
              background: 'rgba(16, 185, 129, 0.08)',
              marginBottom: 16,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <p style={{ margin: 0, color: 'var(--color-success, #10b981)', fontWeight: 600 }}>
              {actionMessage}
            </p>
            <button type="button" className="text-button" onClick={() => setActionMessage('')}>
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div
            className="content-panel"
            style={{
              borderColor: 'var(--color-danger, #ef4444)',
              background: 'rgba(239, 68, 68, 0.08)',
              marginBottom: 16,
            }}
          >
            <p style={{ margin: 0, color: 'var(--color-danger, #ef4444)' }}>{error}</p>
          </div>
        )}

        <div className="admin-toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
          <input
            type="search"
            className="admin-search"
            placeholder="Search campaign, advertiser or email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            style={{ minWidth: 260 }}
          />

          <select
            className="admin-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="admin-btn"
            onClick={() => loadCampaigns()}
            disabled={isLoading}
          >
            Refresh
          </button>
        </div>

        {isLoading ? (
          <section className="content-panel">
            <p>Loading campaigns...</p>
          </section>
        ) : campaigns.length === 0 ? (
          <section className="content-panel">
            <h3>No campaigns found</h3>
            <p>Try modifying your search or status filter.</p>
          </section>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Advertiser</th>
                    <th>Funding & Budget</th>
                    <th>Assets</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => {
                    const isFullyFunded = c.total_paid_amount >= c.budget_amount;

                    return (
                      <tr key={c.id}>
                        <td>
                          <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>{c.name}</div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                            obj: {c.objective.replace(/_/g, ' ')}
                          </div>
                          {c.rejection_reason && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--color-danger, #ef4444)', marginTop: 4 }}>
                              Rejection: {c.rejection_reason}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.advertiser_name}</div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                            {c.advertiser_email}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{formatMoney(c.budget_amount, c.currency)}</div>
                          <div style={{ fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                            <span style={{ color: isFullyFunded ? 'var(--color-success, #10b981)' : 'var(--color-warning, #f59e0b)' }}>
                              Paid: {formatMoney(c.total_paid_amount, c.currency)}
                            </span>
                            {isFullyFunded && <span title="Fully Funded">&#10003;</span>}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.82rem' }}>
                            {c.creatives_count} creatives &bull; {c.placements_count} placements
                          </div>
                        </td>
                        <td>
                          <AdminBadge tone={statusBadgeTone(c.status)}>
                            {c.status.replace(/_/g, ' ')}
                          </AdminBadge>
                        </td>
                        <td style={{ fontSize: '0.82rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                          {new Date(c.created_at).toLocaleDateString()}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 8 }}>
                            <button
                              type="button"
                              className="admin-btn sm"
                              onClick={() => setSelectedCampaign(c)}
                            >
                              Inspect
                            </button>

                            {c.status === 'pending_review' && (
                              <>
                                <button
                                  type="button"
                                  className="admin-btn sm primary"
                                  disabled={isSubmittingAction}
                                  onClick={() => handleApprove(c)}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="admin-btn sm danger"
                                  disabled={isSubmittingAction}
                                  onClick={() => openRejectModal(c)}
                                >
                                  Reject
                                </button>
                              </>
                            )}

                            {c.status === 'active' && (
                              <button
                                type="button"
                                className="admin-btn sm danger"
                                disabled={isSubmittingAction}
                                onClick={() => handlePause(c)}
                              >
                                Pause
                              </button>
                            )}

                            {c.status === 'paused' && (
                              <button
                                type="button"
                                className="admin-btn sm primary"
                                disabled={isSubmittingAction}
                                onClick={() => handleApprove(c)}
                              >
                                Resume
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <AdminPager
              page={page}
              limit={limit}
              total={total}
              onPageChange={(next) => setPage(next)}
            />
          </>
        )}
      </section>

      {/* INSPECT MODAL */}
      {selectedCampaign && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 20,
          }}
        >
          <div
            style={{
              background: 'var(--admin-card-bg, #18181b)',
              border: '1px solid var(--admin-border, rgba(255, 255, 255, 0.1))',
              borderRadius: 12,
              width: '100%',
              maxWidth: 620,
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: 28,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ margin: 0 }}>Campaign Breakdown: {selectedCampaign.name}</h3>
              <button
                type="button"
                className="text-button"
                onClick={() => setSelectedCampaign(null)}
                style={{ fontSize: '1.2rem', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <small style={{ color: 'var(--admin-text-muted, #94a3b8)', display: 'block' }}>Advertiser</small>
                  <strong>{selectedCampaign.advertiser_name}</strong>
                  <div style={{ fontSize: '0.85rem' }}>{selectedCampaign.advertiser_email}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                    Type: {selectedCampaign.account_type}
                  </div>
                </div>

                <div>
                  <small style={{ color: 'var(--admin-text-muted, #94a3b8)', display: 'block' }}>Status & Verification</small>
                  <AdminBadge tone={statusBadgeTone(selectedCampaign.status)}>
                    {selectedCampaign.status.replace(/_/g, ' ')}
                  </AdminBadge>
                  {selectedCampaign.rejection_reason && (
                    <div style={{ color: 'var(--color-danger, #ef4444)', fontSize: '0.85rem', marginTop: 6 }}>
                      Reason: {selectedCampaign.rejection_reason}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--admin-border, rgba(255,255,255,0.08))', paddingTop: 16 }}>
                <small style={{ color: 'var(--admin-text-muted, #94a3b8)', display: 'block' }}>Financial Funding</small>
                <div style={{ display: 'flex', gap: 24, marginTop: 4 }}>
                  <div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted, #94a3b8)' }}>Required Budget: </span>
                    <strong>{formatMoney(selectedCampaign.budget_amount, selectedCampaign.currency)}</strong>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted, #94a3b8)' }}>Verified Paid: </span>
                    <strong style={{ color: selectedCampaign.total_paid_amount >= selectedCampaign.budget_amount ? 'var(--color-success, #10b981)' : 'var(--color-warning, #f59e0b)' }}>
                      {formatMoney(selectedCampaign.total_paid_amount, selectedCampaign.currency)}
                    </strong>
                  </div>
                </div>
              </div>

              {selectedCampaign.plan_snapshot && (
                <div style={{ borderTop: '1px solid var(--admin-border, rgba(255,255,255,0.08))', paddingTop: 16 }}>
                  <small style={{ color: 'var(--admin-text-muted, #94a3b8)', display: 'block' }}>Immutable Plan Snapshot</small>
                  <div style={{ fontSize: '0.9rem', marginTop: 4 }}>
                    <strong>{selectedCampaign.plan_snapshot.name}</strong> ({selectedCampaign.plan_snapshot.duration_days} Days) &bull; {formatMoney(selectedCampaign.plan_snapshot.price_amount, selectedCampaign.plan_snapshot.currency)}
                  </div>
                  <ul style={{ paddingLeft: 20, margin: '6px 0 0', fontSize: '0.82rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                    {selectedCampaign.plan_snapshot.features?.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div style={{ borderTop: '1px solid var(--admin-border, rgba(255,255,255,0.08))', paddingTop: 16 }}>
                <small style={{ color: 'var(--admin-text-muted, #94a3b8)', display: 'block' }}>Schedule</small>
                <div style={{ fontSize: '0.88rem', marginTop: 4 }}>
                  Start: {selectedCampaign.start_date ? new Date(selectedCampaign.start_date).toLocaleString() : 'Immediate upon launch'}
                  <br />
                  End: {selectedCampaign.end_date ? new Date(selectedCampaign.end_date).toLocaleString() : 'Flexible / duration based'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 24 }}>
              <button type="button" className="admin-btn primary" onClick={() => setSelectedCampaign(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECT MODAL */}
      {rejectingCampaign && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 20,
          }}
        >
          <div
            style={{
              background: 'var(--admin-card-bg, #18181b)',
              border: '1px solid var(--admin-border, rgba(255, 255, 255, 0.1))',
              borderRadius: 12,
              width: '100%',
              maxWidth: 520,
              padding: 28,
            }}
          >
            <h3 style={{ margin: '0 0 8px', color: 'var(--color-danger, #ef4444)' }}>
              Reject Campaign: {rejectingCampaign.name}
            </h3>
            <p style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.88rem', lineHeight: 1.5, margin: '0 0 16px' }}>
              Provide a clear reason for the rejection. This reason will be displayed to the advertiser so they can revise their campaign or upload compliant creatives.
            </p>

            {modalError && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid var(--color-danger, #ef4444)',
                  color: 'var(--color-danger, #ef4444)',
                  padding: '10px 14px',
                  borderRadius: 6,
                  marginBottom: 16,
                  fontSize: '0.88rem',
                }}
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleConfirmReject}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
                  Rejection Reason *
                </label>
                <textarea
                  required
                  className="admin-search"
                  style={{ width: '100%', minHeight: 100, resize: 'vertical' }}
                  placeholder="e.g. Creative artwork violates community guidelines regarding copyright infringement..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 20 }}>
                <button
                  type="button"
                  className="admin-btn"
                  onClick={closeRejectModal}
                  disabled={isSubmittingAction}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-btn danger"
                  disabled={isSubmittingAction}
                >
                  {isSubmittingAction ? 'Submitting...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
