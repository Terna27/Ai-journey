import { useEffect, useState, useCallback } from 'react';
import AdminNav from '../../../components/admin/AdminNav';
import AdminAdsNav from '../../../components/admin/AdminAdsNav';
import AdminBadge from '../../../components/admin/AdminBadge';
import { useAuth } from '../../../context/AuthContext';
import {
  activateAdminAdsPlan,
  createAdminAdsPlan,
  deactivateAdminAdsPlan,
  deleteAdminAdsPlan,
  getAdminAdsPlans,
  updateAdminAdsPlan,
} from '../../../lib/adminAdsApi';
import type {
  AdvertisingPlan,
  CreateAdvertisingPlanInput,
  UpdateAdvertisingPlanInput,
} from '../../../types/ads';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function AdminAdsPlansPage() {
  const { token, isSuperAdmin } = useAuth();
  const [plans, setPlans] = useState<AdvertisingPlan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<AdvertisingPlan | null>(null);

  // Form Fields
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formPriceNgn, setFormPriceNgn] = useState('');
  const [formDurationDays, setFormDurationDays] = useState('7');
  const [formFeatures, setFormFeatures] = useState('');
  const [formIsActive, setFormIsActive] = useState(false);
  const [formIsFeatured, setFormIsFeatured] = useState(false);
  const [formSortOrder, setFormSortOrder] = useState('0');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Pending action ID
  const [pendingId, setPendingId] = useState<number | null>(null);

  const loadPlans = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoading(true);
      setError('');
      const data = await getAdminAdsPlans(token);
      setPlans(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load plans');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const openCreateModal = () => {
    setEditingPlan(null);
    setFormName('');
    setFormSlug('');
    setFormDesc('');
    setFormPriceNgn('25000');
    setFormDurationDays('7');
    setFormFeatures('music_feed_placement\nreels_interstitial\nbasic_analytics');
    setFormIsActive(false);
    setFormIsFeatured(false);
    setFormSortOrder((plans.length + 1).toString());
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (plan: AdvertisingPlan) => {
    setEditingPlan(plan);
    setFormName(plan.name);
    setFormSlug(plan.slug);
    setFormDesc(plan.description || '');
    setFormPriceNgn((plan.price_amount / 100).toString());
    setFormDurationDays(plan.duration_days.toString());
    setFormFeatures(plan.features?.join('\n') || '');
    setFormIsActive(plan.is_active);
    setFormIsFeatured(Boolean(plan.is_featured));
    setFormSortOrder((plan.sort_order ?? 0).toString());
    setFormError('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingPlan(null);
    setFormError('');
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;

    const trimmedName = formName.trim();
    if (!trimmedName) {
      setFormError('Plan name is required.');
      return;
    }

    const priceStr = formPriceNgn.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(priceStr)) {
      setFormError('Price must be a valid positive amount in Naira with at most two decimal places (e.g. 50 or 50.00).');
      return;
    }

    const priceNgn = parseFloat(priceStr);
    if (isNaN(priceNgn) || priceNgn <= 0) {
      setFormError('Price must be greater than zero.');
      return;
    }
    const priceAmountKobo = Math.round(priceNgn * 100);

    const durationDays = parseInt(formDurationDays, 10);
    if (isNaN(durationDays) || durationDays <= 0) {
      setFormError('Campaign duration must be at least 1 day.');
      return;
    }

    const sortOrder = parseInt(formSortOrder, 10) || 0;

    const featuresList = formFeatures
      .split('\n')
      .map((f) => f.trim())
      .filter((f) => f.length > 0);

    if (editingPlan && editingPlan.price_amount !== priceAmountKobo && !isSuperAdmin) {
      setFormError('Only Super Administrators can modify plan pricing.');
      return;
    }

    if (!editingPlan && !isSuperAdmin) {
      setFormError('Only Super Administrators can create new advertising plans.');
      return;
    }

    setIsSaving(true);
    setFormError('');

    try {
      if (editingPlan) {
        const updateInput: UpdateAdvertisingPlanInput = {
          name: trimmedName,
          description: formDesc.trim(),
          duration_days: durationDays,
          features: featuresList,
          is_active: formIsActive,
          is_featured: formIsFeatured,
          sort_order: sortOrder,
        };
        if (isSuperAdmin) {
          updateInput.price_amount = priceAmountKobo;
        }
        await updateAdminAdsPlan(token, editingPlan.id, updateInput);
        setActionMessage(`Plan "${trimmedName}" updated successfully.`);
      } else {
        const createInput: CreateAdvertisingPlanInput = {
          name: trimmedName,
          slug: formSlug.trim() || undefined,
          description: formDesc.trim(),
          price_amount: priceAmountKobo,
          currency: 'NGN',
          duration_days: durationDays,
          features: featuresList,
          is_active: formIsActive,
          is_featured: formIsFeatured,
          sort_order: sortOrder,
        };
        await createAdminAdsPlan(token, createInput);
        setActionMessage(`Plan "${trimmedName}" created successfully.`);
      }

      closeModal();
      await loadPlans();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save plan');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (plan: AdvertisingPlan) => {
    if (!token) return;

    if (plan.is_active) {
      const confirmed = window.confirm(
        `Are you sure you want to DEACTIVATE the plan "${plan.name}"?\n\nAdvertisers will no longer be able to select this package on the pricing page. Existing active campaigns will continue unaffected.`,
      );
      if (!confirmed) return;
    }

    try {
      setPendingId(plan.id);
      if (plan.is_active) {
        await deactivateAdminAdsPlan(token, plan.id);
        setActionMessage(`Plan "${plan.name}" deactivated.`);
      } else {
        await activateAdminAdsPlan(token, plan.id);
        setActionMessage(`Plan "${plan.name}" activated.`);
      }
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update plan status');
    } finally {
      setPendingId(null);
    }
  };

  const handleDelete = async (plan: AdvertisingPlan) => {
    if (!token) return;

    const confirmed = window.confirm(
      `Delete plan "${plan.name}" permanently?\n\nNote: If any campaigns have referenced this plan in the past, deletion will be rejected. You must deactivate the plan instead.`,
    );
    if (!confirmed) return;

    try {
      setPendingId(plan.id);
      await deleteAdminAdsPlan(token, plan.id);
      setActionMessage(`Plan "${plan.name}" deleted.`);
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete plan');
    } finally {
      setPendingId(null);
    }
  };

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h2>Advertising Plans & Pricing</h2>
        </div>

        {isSuperAdmin && (
          <button
            type="button"
            className="admin-btn primary"
            onClick={openCreateModal}
          >
            + Create New Plan
          </button>
        )}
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
            <button
              type="button"
              className="text-button"
              onClick={() => setActionMessage('')}
            >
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

        {isLoading ? (
          <section className="content-panel">
            <p>Loading advertising packages...</p>
          </section>
        ) : plans.length === 0 ? (
          <section className="content-panel">
            <h3>No Advertising Plans Found</h3>
            <p>Create your first advertising package to offer self-serve promotions.</p>
          </section>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th style={{ width: 60 }}>Order</th>
                  <th>Plan Details</th>
                  <th>Price (NGN)</th>
                  <th>Duration</th>
                  <th>Features</th>
                  <th>Featured</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((plan) => {
                  const isPending = pendingId === plan.id;

                  return (
                    <tr key={plan.id}>
                      <td style={{ fontWeight: 600, color: 'var(--admin-text-muted, #94a3b8)' }}>
                        #{plan.sort_order ?? 0}
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>{plan.name}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                          slug: <code>{plan.slug}</code>
                        </div>
                        {plan.description && (
                          <div style={{ fontSize: '0.82rem', marginTop: 4, maxWidth: 320, opacity: 0.85 }}>
                            {plan.description}
                          </div>
                        )}
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {formatMoney(plan.price_amount, plan.currency)}
                      </td>
                      <td>
                        {plan.duration_days} {plan.duration_days === 1 ? 'Day' : 'Days'}
                      </td>
                      <td>
                        <span style={{ fontSize: '0.82rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                          {plan.features?.length || 0} features
                        </span>
                      </td>
                      <td>
                        {plan.is_featured ? (
                          <AdminBadge tone="warn">Featured</AdminBadge>
                        ) : (
                          <span style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.8rem' }}>Standard</span>
                        )}
                      </td>
                      <td>
                        <AdminBadge tone={plan.is_active ? 'ok' : 'neutral'}>
                          {plan.is_active ? 'Active' : 'Inactive'}
                        </AdminBadge>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 8 }}>
                          <button
                            type="button"
                            className="admin-btn sm"
                            disabled={isPending}
                            onClick={() => openEditModal(plan)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`admin-btn sm ${plan.is_active ? 'danger' : 'primary'}`}
                            disabled={isPending}
                            onClick={() => handleToggleActive(plan)}
                          >
                            {plan.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="admin-btn sm danger"
                            disabled={isPending}
                            onClick={() => handleDelete(plan)}
                            title="Delete if no campaigns reference this plan"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* CREATE / EDIT MODAL */}
      {isModalOpen && (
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
              maxWidth: 580,
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: 28,
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ margin: 0 }}>
                {editingPlan ? `Edit Package: ${editingPlan.name}` : 'Create Advertising Package'}
              </h3>
              <button
                type="button"
                className="text-button"
                onClick={closeModal}
                style={{ fontSize: '1.2rem', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            {formError && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid var(--color-danger, #ef4444)',
                  color: 'var(--color-danger, #ef4444)',
                  padding: '10px 14px',
                  borderRadius: 6,
                  marginBottom: 18,
                  fontSize: '0.88rem',
                }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSavePlan}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
                    Package Name *
                  </label>
                  <input
                    type="text"
                    required
                    className="admin-search"
                    style={{ width: '100%' }}
                    placeholder="e.g. Growth Momentum"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                  />
                </div>

                {!editingPlan && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
                      Slug (optional, auto-generated)
                    </label>
                    <input
                      type="text"
                      className="admin-search"
                      style={{ width: '100%' }}
                      placeholder="e.g. growth-momentum"
                      value={formSlug}
                      onChange={(e) => setFormSlug(e.target.value)}
                    />
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
                    Description
                  </label>
                  <textarea
                    className="admin-search"
                    style={{ width: '100%', minHeight: 70, resize: 'vertical' }}
                    placeholder="Short description of this package value proposition..."
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
                      Price in NGN (₦) *
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      disabled={Boolean(editingPlan && !isSuperAdmin)}
                      readOnly={Boolean(editingPlan && !isSuperAdmin)}
                      className="admin-search"
                      style={{
                        width: '100%',
                        opacity: editingPlan && !isSuperAdmin ? 0.6 : 1,
                        cursor: editingPlan && !isSuperAdmin ? 'not-allowed' : 'text',
                      }}
                      placeholder="50.00"
                      value={formPriceNgn}
                      onChange={(e) => setFormPriceNgn(e.target.value)}
                    />
                    {editingPlan && !isSuperAdmin ? (
                      <small style={{ color: '#f59e0b', fontSize: '0.75rem', display: 'block', marginTop: 4 }}>
                        Locked: Only Super Administrators can modify plan pricing.
                      </small>
                    ) : (
                      <small style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.75rem', display: 'block', marginTop: 4 }}>
                        Stored in integer kobo server-side (₦50.00 = 5000 kobo). Up to 2 decimal places.
                      </small>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
                      Duration (Days) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      className="admin-search"
                      style={{ width: '100%' }}
                      value={formDurationDays}
                      onChange={(e) => setFormDurationDays(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
                      Display Sort Order
                    </label>
                    <input
                      type="number"
                      className="admin-search"
                      style={{ width: '100%' }}
                      value={formSortOrder}
                      onChange={(e) => setFormSortOrder(e.target.value)}
                    />
                    <small style={{ color: 'var(--admin-text-muted, #94a3b8)', fontSize: '0.75rem' }}>
                      Lower numbers appear first on public pricing.
                    </small>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10, marginTop: 12 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem' }}>
                      <input
                        type="checkbox"
                        checked={formIsFeatured}
                        onChange={(e) => setFormIsFeatured(e.target.checked)}
                      />
                      <span>Featured / Highlighted Plan</span>
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem' }}>
                      <input
                        type="checkbox"
                        checked={formIsActive}
                        onChange={(e) => setFormIsActive(e.target.checked)}
                      />
                      <span>Active for Purchase</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>
                    Plan Features (one per line)
                  </label>
                  <textarea
                    className="admin-search"
                    style={{ width: '100%', minHeight: 90, resize: 'vertical', fontFamily: 'monospace', fontSize: '0.85rem' }}
                    placeholder="music_feed_placement&#10;reels_interstitial&#10;basic_analytics"
                    value={formFeatures}
                    onChange={(e) => setFormFeatures(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--admin-border, rgba(255, 255, 255, 0.1))' }}>
                <button
                  type="button"
                  className="admin-btn"
                  onClick={closeModal}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-btn primary"
                  disabled={isSaving}
                >
                  {isSaving ? 'Saving...' : editingPlan ? 'Save Changes' : 'Create Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
