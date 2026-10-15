import { useEffect, useState, useCallback } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  deleteAdvertiserCampaign,
  deleteCampaignCreative,
  getAdvertiserCampaign,
  getCampaignPayments,
  updateAdvertiserCampaign,
  uploadCreativeMedia,
} from '../../lib/adsApi';
import type {
  AdCampaignWithDetails,
  AdPayment,
  CampaignStatus,
} from '../../types/ads';
import './AdvertiserPortal.css';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getAllowedStatusTransitions(current: CampaignStatus): { value: CampaignStatus; label: string }[] {
  switch (current) {
    case 'draft':
      return [
        { value: 'draft', label: 'Draft (Editing)' },
        { value: 'pending_review', label: 'Submit for Review' },
        { value: 'archived', label: 'Archive' },
      ];
    case 'pending_review':
      return [
        { value: 'pending_review', label: 'Pending Review' },
        { value: 'draft', label: 'Withdraw to Draft' },
        { value: 'archived', label: 'Archive' },
      ];
    case 'approved':
      return [
        { value: 'approved', label: 'Approved (Ready to Launch)' },
        { value: 'active', label: 'Launch / Activate' },
        { value: 'paused', label: 'Pause' },
        { value: 'archived', label: 'Archive' },
      ];
    case 'active':
      return [
        { value: 'active', label: 'Active (Delivering)' },
        { value: 'paused', label: 'Pause Campaign' },
        { value: 'archived', label: 'Archive' },
      ];
    case 'paused':
      return [
        { value: 'paused', label: 'Paused' },
        { value: 'active', label: 'Resume / Activate' },
        { value: 'archived', label: 'Archive' },
      ];
    case 'rejected':
      return [
        { value: 'rejected', label: 'Rejected' },
        { value: 'draft', label: 'Return to Draft for Revisions' },
        { value: 'archived', label: 'Archive' },
      ];
    default:
      return [{ value: current, label: current.replace(/_/g, ' ') }];
  }
}

export default function AdvertiserCampaignDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const navigate = useNavigate();

  const [campaignDetails, setCampaignDetails] = useState<AdCampaignWithDetails | null>(null);
  const [payments, setPayments] = useState<AdPayment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit Campaign Modal / State
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editObjective, setEditObjective] = useState('');
  const [editBudgetMajor, setEditBudgetMajor] = useState('');
  const [editStatus, setEditStatus] = useState<CampaignStatus>('draft');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Upload Creative State
  const [isUploadingCreative, setIsUploadingCreative] = useState(false);
  const [creativeFile, setCreativeFile] = useState<File | null>(null);
  const [creativeName, setCreativeName] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Delete Campaign
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!id || !token) return;

    try {
      setIsLoading(true);
      setError(null);
      const [details, paymentsData] = await Promise.all([
        getAdvertiserCampaign(id, token),
        getCampaignPayments(id, token).catch(() => []),
      ]);
      setCampaignDetails(details);
      setPayments(paymentsData || []);

      // Populate edit states
      setEditName(details.campaign.name);
      setEditObjective(details.campaign.objective);
      setEditBudgetMajor((details.campaign.budget_amount / 100).toString());
      setEditStatus(details.campaign.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campaign');
    } finally {
      setIsLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !token) return;

    setIsSavingEdit(true);
    setEditError(null);

    try {
      const budgetMinor = Math.round(parseFloat(editBudgetMajor) * 100);
      await updateAdvertiserCampaign(
        id,
        {
          name: editName.trim(),
          objective: editObjective,
          budget_amount: budgetMinor,
          status: editStatus,
        },
        token,
      );
      setIsEditing(false);
      await loadData();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update campaign');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleUploadCreative = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !token || !creativeFile) return;

    if (!destinationUrl.trim()) {
      setUploadError('Destination URL is required.');
      return;
    }

    if (!/^https?:\/\//i.test(destinationUrl.trim())) {
      setUploadError('Destination URL must start with http:// or https://');
      return;
    }

    setIsUploading(true);
    setUploadError(null);

    try {
      await uploadCreativeMedia(
        id,
        creativeFile,
        creativeName.trim() || creativeFile.name,
        destinationUrl.trim(),
        token,
      );
      setIsUploadingCreative(false);
      setCreativeFile(null);
      setCreativeName('');
      setDestinationUrl('');
      await loadData();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload creative asset');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteCreative = async (creativeId: number) => {
    if (!id || !token) return;
    if (!window.confirm('Are you sure you want to delete this creative asset?')) return;

    try {
      await deleteCampaignCreative(id, creativeId, token);
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete creative');
    }
  };

  const handleDeleteCampaign = async () => {
    if (!id || !token) return;
    if (!window.confirm('Are you sure you want to delete or archive this campaign?')) return;

    setIsDeleting(true);
    try {
      await deleteAdvertiserCampaign(id, token);
      navigate('/advertiser/campaigns');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete campaign');
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="advertiser-container" style={{ textAlign: 'center', padding: '80px 20px' }}>
        <div style={{ display: 'inline-block', width: 36, height: 36, border: '3px solid rgba(255, 94, 58, 0.2)', borderTopColor: '#FF5E3A', borderRadius: '50%', animation: 'adSpin 0.8s linear infinite' }} />
        <p style={{ marginTop: 16, color: 'var(--ad-text-muted)' }}>Loading campaign details...</p>
      </div>
    );
  }

  if (error || !campaignDetails) {
    return (
      <div className="advertiser-container">
        <div className="ad-notice ad-notice-warn" style={{ maxWidth: 640, margin: '40px auto' }}>
          <div>
            <strong>Error:</strong> {error || 'Campaign not found.'}
          </div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <NavLink to="/advertiser/campaigns" className="ad-btn ad-btn-primary ad-btn-sm">
            ← Return to Campaigns
          </NavLink>
        </div>
      </div>
    );
  }

  const { campaign, plan, placements, creatives } = campaignDetails;

  return (
    <div className="advertiser-container">
      {/* Top Breadcrumb & Actions */}
      <div className="advertiser-page-title-row">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <NavLink to="/advertiser/campaigns" style={{ color: 'var(--ad-text-muted)', fontSize: '0.85rem', textDecoration: 'none' }}>
              ← All Campaigns
            </NavLink>
            <span style={{ color: 'var(--ad-text-dim)' }}>/</span>
            <span style={{ fontSize: '0.85rem', color: 'var(--ad-text-dim)' }}>ID #{campaign.id}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h1 className="advertiser-page-heading">{campaign.name}</h1>
            <span className={`ad-badge ad-badge-${campaign.status}`}>
              {campaign.status.replace(/_/g, ' ')}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ad-btn ad-btn-secondary"
            onClick={() => setIsEditing(true)}
          >
            Edit Campaign
          </button>
          <button
            type="button"
            className="ad-btn ad-btn-danger"
            onClick={handleDeleteCampaign}
            disabled={isDeleting}
          >
            {isDeleting ? 'Deleting...' : 'Delete / Archive'}
          </button>
        </div>
      </div>

      {/* Campaign Delivery & Funding Notice */}
      <div className="ad-notice ad-notice-info">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 2 }}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
        <div>
          <strong>Delivery Governance:</strong> To ensure high brand safety, a campaign only begins live delivery when it has verified funding and all associated creative assets have passed moderation approval.
        </div>
      </div>

      {/* Overview Cards Grid */}
      <div className="advertiser-stats-grid" style={{ marginBottom: 28 }}>
        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Budget</span>
          </div>
          <div className="ad-stat-value">
            {formatMoney(campaign.budget_amount, campaign.currency)}
          </div>
          <div className="ad-stat-footnote">
            {plan ? `Plan: ${plan.name}` : 'Custom allocated budget'}
          </div>
        </div>

        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Objective</span>
          </div>
          <div className="ad-stat-value" style={{ fontSize: '1.25rem', textTransform: 'capitalize' }}>
            {campaign.objective.replace(/_/g, ' ')}
          </div>
          <div className="ad-stat-footnote">Primary campaign goal</div>
        </div>

        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Placements</span>
          </div>
          <div className="ad-stat-value">
            {placements.length}
          </div>
          <div className="ad-stat-footnote">Targeted Salemx surfaces</div>
        </div>

        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Creatives</span>
          </div>
          <div className="ad-stat-value">
            {creatives.length}
          </div>
          <div className="ad-stat-footnote">
            {creatives.filter((c) => c.moderation_status === 'approved').length} Approved
          </div>
        </div>
      </div>

      {/* Two Column Layout: Placements & Schedule + Financial History */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 24, marginBottom: 28 }}>
        {/* Placements Card */}
        <div className="ad-form-card" style={{ margin: 0 }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 16px', color: 'var(--ad-text-main)' }}>
            Target Placements
          </h2>
          {placements.length === 0 ? (
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem' }}>No placements targeted.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {placements.map((plc) => (
                <div
                  key={plc.id}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--ad-radius-md)',
                    background: 'var(--ad-bg-subtle)',
                    border: '1px solid var(--ad-border)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.92rem', color: 'var(--ad-text-main)' }}>{plc.name}</strong>
                    <span className={`ad-badge ad-badge-${plc.is_active ? 'active' : 'draft'}`}>
                      {plc.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ad-text-dim)', marginTop: 4 }}>
                    Formats: {plc.supported_formats.join(', ')} · Location: {plc.location}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Schedule & Flight Card */}
        <div className="ad-form-card" style={{ margin: 0 }}>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 16px', color: 'var(--ad-text-main)' }}>
            Schedule & Flight Dates
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.88rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--ad-border)', paddingBottom: 8 }}>
              <span style={{ color: 'var(--ad-text-muted)' }}>Start Date:</span>
              <strong style={{ color: 'var(--ad-text-main)' }}>
                {campaign.start_date ? new Date(campaign.start_date).toLocaleDateString() : 'Immediate upon review'}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--ad-border)', paddingBottom: 8 }}>
              <span style={{ color: 'var(--ad-text-muted)' }}>End Date:</span>
              <strong style={{ color: 'var(--ad-text-main)' }}>
                {campaign.end_date ? new Date(campaign.end_date).toLocaleDateString() : 'Continuous (Until budget exhausted)'}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--ad-border)', paddingBottom: 8 }}>
              <span style={{ color: 'var(--ad-text-muted)' }}>Created On:</span>
              <span style={{ color: 'var(--ad-text-main)' }}>{new Date(campaign.created_at).toLocaleString()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ad-text-muted)' }}>Last Updated:</span>
              <span style={{ color: 'var(--ad-text-main)' }}>{new Date(campaign.updated_at).toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Creatives Management Section */}
      <div className="ad-table-card" style={{ marginBottom: 28 }}>
        <div className="ad-table-toolbar">
          <div>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--ad-text-main)' }}>
              Creative Media Assets ({creatives.length})
            </h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>
              Images and videos hosted securely on Cloudflare R2.
            </div>
          </div>

          <button
            type="button"
            className="ad-btn ad-btn-primary ad-btn-sm"
            onClick={() => setIsUploadingCreative(true)}
          >
            + Upload Creative Asset
          </button>
        </div>

        {creatives.length === 0 ? (
          <div style={{ padding: '48px 20px', textAlign: 'center' }}>
            <p style={{ color: 'var(--ad-text-muted)', marginBottom: 16 }}>
              No creative assets uploaded for this campaign yet.
            </p>
            <button
              type="button"
              className="ad-btn ad-btn-secondary ad-btn-sm"
              onClick={() => setIsUploadingCreative(true)}
            >
              Upload Creative Now
            </button>
          </div>
        ) : (
          <div style={{ padding: 20 }}>
            <div className="ad-creatives-grid" style={{ margin: 0 }}>
              {creatives.map((cr) => (
                <div key={cr.id} className="ad-creative-card">
                  <div className="ad-creative-preview">
                    {cr.media_type === 'video' ? (
                      <video src={cr.public_url} controls preload="metadata" />
                    ) : (
                      <img src={cr.public_url} alt={cr.name} loading="lazy" />
                    )}
                  </div>
                  <div className="ad-creative-body">
                    <div className="ad-creative-name">{cr.name}</div>
                    <div className="ad-creative-meta">
                      <span>{cr.media_type.toUpperCase()}</span>
                      <span className={`ad-badge ad-badge-${cr.moderation_status}`}>
                        {cr.moderation_status}
                      </span>
                    </div>

                    {cr.moderation_reason && (
                      <div style={{ fontSize: '0.78rem', color: '#EF4444', background: 'rgba(239, 68, 68, 0.08)', padding: '4px 8px', borderRadius: 4, marginTop: 4 }}>
                        Reason: {cr.moderation_reason}
                      </div>
                    )}

                    <div style={{ fontSize: '0.78rem', color: 'var(--ad-text-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 4 }}>
                      CTA: <a href={cr.destination_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ad-primary)' }}>{cr.destination_url}</a>
                    </div>

                    <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="ad-btn ad-btn-danger ad-btn-sm"
                        onClick={() => handleDeleteCreative(cr.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Payment & Funding History Table */}
      <div className="ad-table-card">
        <div className="ad-table-toolbar">
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--ad-text-main)' }}>
            Campaign Payments & Billing History ({payments.length})
          </h2>
          <NavLink to="/advertiser/billing" className="ad-table-link" style={{ fontSize: '0.85rem' }}>
            All Invoices →
          </NavLink>
        </div>

        {payments.length === 0 ? (
          <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--ad-text-muted)' }}>
            No payment records found for this campaign.
          </div>
        ) : (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Amount</th>
                  <th>Provider</th>
                  <th>Status</th>
                  <th>Paid At</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <code>{p.reference}</code>
                    </td>
                    <td>
                      <strong>{formatMoney(p.amount, p.currency)}</strong>
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>{p.provider}</td>
                    <td>
                      <span className={`ad-badge ad-badge-${p.status}`}>
                        {p.status}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--ad-text-muted)' }}>
                      {p.paid_at ? new Date(p.paid_at).toLocaleString() : 'Pending'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* EDIT CAMPAIGN MODAL */}
      {isEditing && (
        <div className="ad-modal-overlay">
          <div className="ad-modal-card">
            <div className="ad-modal-header">
              <h3 className="ad-modal-title">Edit Campaign</h3>
              <button
                type="button"
                className="ad-modal-close"
                onClick={() => setIsEditing(false)}
              >
                ✕
              </button>
            </div>

            {editError && (
              <div className="ad-notice ad-notice-warn">
                <div>{editError}</div>
              </div>
            )}

            <form onSubmit={handleSaveEdit}>
              <div className="ad-form-group">
                <label className="ad-form-label">Campaign Name</label>
                <input
                  type="text"
                  className="ad-form-input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>

              <div className="ad-form-group">
                <label className="ad-form-label">Objective</label>
                <select
                  className="ad-form-select"
                  value={editObjective}
                  onChange={(e) => setEditObjective(e.target.value)}
                >
                  <option value="brand_awareness">Brand Awareness</option>
                  <option value="traffic">Website & App Traffic</option>
                  <option value="conversions">Sales & Conversions</option>
                  <option value="engagement">Music & Reels Engagement</option>
                  <option value="app_promotion">App & Release Promotion</option>
                </select>
              </div>

              <div className="ad-form-group">
                <label className="ad-form-label">Budget Amount ({campaign.currency})</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  className="ad-form-input"
                  value={editBudgetMajor}
                  onChange={(e) => setEditBudgetMajor(e.target.value)}
                  required
                />
              </div>

              <div className="ad-form-group">
                <label className="ad-form-label">Status</label>
                <select
                  className="ad-form-select"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as CampaignStatus)}
                >
                  {getAllowedStatusTransitions(campaign.status).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}>
                <button
                  type="button"
                  className="ad-btn ad-btn-secondary"
                  onClick={() => setIsEditing(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ad-btn ad-btn-primary"
                  disabled={isSavingEdit}
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPLOAD CREATIVE MODAL */}
      {isUploadingCreative && (
        <div className="ad-modal-overlay">
          <div className="ad-modal-card">
            <div className="ad-modal-header">
              <h3 className="ad-modal-title">Upload Creative Asset</h3>
              <button
                type="button"
                className="ad-modal-close"
                onClick={() => {
                  setIsUploadingCreative(false);
                  setCreativeFile(null);
                  setUploadError(null);
                }}
              >
                ✕
              </button>
            </div>

            {uploadError && (
              <div className="ad-notice ad-notice-warn">
                <div>{uploadError}</div>
              </div>
            )}

            <form onSubmit={handleUploadCreative}>
              <div className="ad-form-group">
                <label className="ad-form-label">Select File (Image or Video)</label>
                <label className="ad-upload-dropzone" style={{ display: 'block' }}>
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/quicktime,video/webm"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        const file = e.target.files[0];
                        setCreativeFile(file);
                        if (!creativeName) setCreativeName(file.name.replace(/\.[^/.]+$/, ''));
                      }
                    }}
                    required
                  />
                  {creativeFile ? (
                    <div>
                      <strong style={{ color: 'var(--ad-primary)', display: 'block' }}>
                        {creativeFile.name}
                      </strong>
                      <span style={{ fontSize: '0.8rem', color: 'var(--ad-text-muted)' }}>
                        {(creativeFile.size / (1024 * 1024)).toFixed(2)} MB · Click to choose different file
                      </span>
                    </div>
                  ) : (
                    <div>
                      <strong style={{ display: 'block', color: 'var(--ad-text-main)', marginBottom: 4 }}>
                        Click to select image or video
                      </strong>
                      <span style={{ fontSize: '0.8rem', color: 'var(--ad-text-muted)' }}>
                        JPG, PNG, WebP, MP4 (Max 50MB)
                      </span>
                    </div>
                  )}
                </label>
              </div>

              <div className="ad-form-group">
                <label className="ad-form-label">Creative Name</label>
                <input
                  type="text"
                  className="ad-form-input"
                  placeholder="Creative title"
                  value={creativeName}
                  onChange={(e) => setCreativeName(e.target.value)}
                />
              </div>

              <div className="ad-form-group">
                <label className="ad-form-label">
                  Destination Click URL <span className="required">*</span>
                </label>
                <input
                  type="url"
                  className="ad-form-input"
                  placeholder="https://example.com/promo"
                  value={destinationUrl}
                  onChange={(e) => setDestinationUrl(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}>
                <button
                  type="button"
                  className="ad-btn ad-btn-secondary"
                  onClick={() => {
                    setIsUploadingCreative(false);
                    setCreativeFile(null);
                    setUploadError(null);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ad-btn ad-btn-primary"
                  disabled={isUploading || !creativeFile}
                >
                  {isUploading ? 'Uploading to R2...' : 'Upload & Submit for Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
