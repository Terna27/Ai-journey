import { useEffect, useState, useCallback } from 'react';
import AdminNav from '../../../components/admin/AdminNav';
import AdminAdsNav from '../../../components/admin/AdminAdsNav';
import AdminBadge from '../../../components/admin/AdminBadge';
import AdminPager from '../../../components/admin/AdminPager';
import { useAuth } from '../../../context/AuthContext';
import {
  approveAdminAdsCreative,
  getAdminAdsCreatives,
  rejectAdminAdsCreative,
} from '../../../lib/adminAdsApi';
import type { AdminCreativeSummary } from '../../../types/ads';

const STATUS_OPTIONS = [
  { value: '', label: 'All Moderation States' },
  { value: 'pending', label: 'Pending Moderation' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

function statusBadgeTone(status: string): 'ok' | 'warn' | 'neutral' | 'danger' {
  switch (status) {
    case 'approved':
      return 'ok';
    case 'pending':
      return 'warn';
    case 'rejected':
      return 'danger';
    default:
      return 'neutral';
  }
}

export default function AdminAdsCreativesPage() {
  const { token } = useAuth();
  const [creatives, setCreatives] = useState<AdminCreativeSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;

  // Reject Modal
  const [rejectingCreative, setRejectingCreative] = useState<AdminCreativeSummary | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [modalError, setModalError] = useState('');

  // Media Preview Modal
  const [previewCreative, setPreviewCreative] = useState<AdminCreativeSummary | null>(null);

  const loadCreatives = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoading(true);
      setError('');
      const offset = (page - 1) * limit;
      const res = await getAdminAdsCreatives(token, statusFilter, limit, offset);
      setCreatives(res.creatives);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load creatives');
    } finally {
      setIsLoading(false);
    }
  }, [token, statusFilter, page]);

  useEffect(() => {
    void loadCreatives();
  }, [loadCreatives]);

  const handleApprove = async (creative: AdminCreativeSummary) => {
    if (!token) return;
    const confirmed = window.confirm(
      `Approve creative "${creative.name}" for campaign "${creative.campaign_name}"?`,
    );
    if (!confirmed) return;

    try {
      setIsSubmittingAction(true);
      await approveAdminAdsCreative(token, creative.id);
      setActionMessage(`Creative "${creative.name}" approved.`);
      await loadCreatives();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve creative');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const openRejectModal = (creative: AdminCreativeSummary) => {
    setRejectingCreative(creative);
    setRejectReason('');
    setModalError('');
  };

  const closeRejectModal = () => {
    setRejectingCreative(null);
    setRejectReason('');
    setModalError('');
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !rejectingCreative) return;

    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setModalError('A rejection reason is required.');
      return;
    }

    try {
      setIsSubmittingAction(true);
      setModalError('');
      await rejectAdminAdsCreative(token, rejectingCreative.id, trimmed);
      setActionMessage(`Creative "${rejectingCreative.name}" rejected.`);
      closeRejectModal();
      await loadCreatives();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to reject creative');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h2>Advertising Creatives</h2>
        </div>

        <span className="text-button">{total} creatives</span>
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

        <div className="admin-toolbar" style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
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
            onClick={() => loadCreatives()}
            disabled={isLoading}
          >
            Refresh
          </button>
        </div>

        {isLoading ? (
          <section className="content-panel">
            <p>Loading creative assets...</p>
          </section>
        ) : creatives.length === 0 ? (
          <section className="content-panel">
            <h3>No creative assets found</h3>
            <p>No creatives match the current filter.</p>
          </section>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Media Type</th>
                    <th>Campaign & Advertiser</th>
                    <th>Destination URL</th>
                    <th>Status</th>
                    <th>Uploaded</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {creatives.map((cr) => (
                    <tr key={cr.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          {cr.media_type === 'image' && (
                            <img
                              src={cr.public_url}
                              alt={cr.name}
                              style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 6, cursor: 'pointer' }}
                              onClick={() => setPreviewCreative(cr)}
                            />
                          )}
                          {cr.media_type === 'audio' && (
                            <button
                              type="button"
                              onClick={() => setPreviewCreative(cr)}
                              title="Preview audio creative"
                              style={{
                                width: 48,
                                height: 48,
                                borderRadius: 6,
                                border: '1px solid rgba(255, 94, 58, 0.35)',
                                background: 'rgba(255, 94, 58, 0.12)',
                                color: '#FF8A65',
                                fontWeight: 800,
                                fontSize: '0.72rem',
                                cursor: 'pointer',
                              }}
                            >
                              MP3
                            </button>
                          )}
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{cr.name}</div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                              {(cr.file_size_bytes / 1024).toFixed(1)} KB &bull; {cr.mime_type}
                              {cr.width && cr.height && ` &bull; ${cr.width}x${cr.height}`}
                              {cr.duration_seconds && ` &bull; ${cr.duration_seconds}s`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span style={{ textTransform: 'uppercase', fontSize: '0.78rem', fontWeight: 600 }}>
                          {cr.media_type}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{cr.campaign_name}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                          {cr.advertiser_name}
                        </div>
                      </td>
                      <td>
                        <a
                          href={cr.destination_url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: '0.82rem', color: 'var(--color-primary, #ff5e3a)', wordBreak: 'break-all' }}
                        >
                          {cr.destination_url.length > 35 ? cr.destination_url.slice(0, 35) + '...' : cr.destination_url}
                        </a>
                      </td>
                      <td>
                        <AdminBadge tone={statusBadgeTone(cr.moderation_status)}>
                          {cr.moderation_status}
                        </AdminBadge>
                        {cr.moderation_reason && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-danger, #ef4444)', marginTop: 2 }}>
                            {cr.moderation_reason}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                        {new Date(cr.created_at).toLocaleDateString()}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 8 }}>
                          <button
                            type="button"
                            className="admin-btn sm"
                            onClick={() => setPreviewCreative(cr)}
                          >
                            Preview
                          </button>

                          {cr.moderation_status !== 'approved' && (
                            <button
                              type="button"
                              className="admin-btn sm primary"
                              disabled={isSubmittingAction}
                              onClick={() => handleApprove(cr)}
                            >
                              Approve
                            </button>
                          )}

                          {cr.moderation_status !== 'rejected' && (
                            <button
                              type="button"
                              className="admin-btn sm danger"
                              disabled={isSubmittingAction}
                              onClick={() => openRejectModal(cr)}
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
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

      {/* MEDIA PREVIEW MODAL */}
      {previewCreative && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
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
              maxWidth: 720,
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: 28,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0 }}>Creative Asset: {previewCreative.name}</h3>
              <button
                type="button"
                className="text-button"
                onClick={() => setPreviewCreative(null)}
                style={{ fontSize: '1.2rem', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            <div style={{ textAlign: 'center', background: '#000', borderRadius: 8, overflow: 'hidden', padding: 12, marginBottom: 16 }}>
              {previewCreative.media_type === 'image' && (
                <img
                  src={previewCreative.public_url}
                  alt={previewCreative.name}
                  style={{ maxWidth: '100%', maxHeight: 420, objectFit: 'contain' }}
                />
              )}
              {previewCreative.media_type === 'video' && (
                <video
                  src={previewCreative.public_url}
                  controls
                  style={{ maxWidth: '100%', maxHeight: 420 }}
                />
              )}
              {previewCreative.media_type === 'audio' && (
                <div style={{ padding: '40px 20px' }}>
                  <audio src={previewCreative.public_url} controls style={{ width: '100%' }} />
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '0.88rem' }}>
              <div>
                <span style={{ color: 'var(--admin-text-muted, #94a3b8)' }}>Destination URL: </span>
                <a href={previewCreative.destination_url} target="_blank" rel="noreferrer" style={{ color: 'var(--color-primary, #ff5e3a)' }}>
                  {previewCreative.destination_url}
                </a>
              </div>
              <div>
                <span style={{ color: 'var(--admin-text-muted, #94a3b8)' }}>Moderation Status: </span>
                <AdminBadge tone={statusBadgeTone(previewCreative.moderation_status)}>
                  {previewCreative.moderation_status}
                </AdminBadge>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
              <button
                type="button"
                className="admin-btn primary"
                onClick={() => setPreviewCreative(null)}
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECT MODAL */}
      {rejectingCreative && (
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
              Reject Creative: {rejectingCreative.name}
            </h3>
            <p style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.88rem', lineHeight: 1.5, margin: '0 0 16px' }}>
              Specify the moderation standard that this asset failed so the advertiser can replace it.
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
                  style={{ width: '100%', minHeight: 90, resize: 'vertical' }}
                  placeholder="e.g. Asset violates aspect ratio requirements or contains prohibited branding..."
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
