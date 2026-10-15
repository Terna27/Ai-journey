import { useEffect, useMemo, useState, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getAdvertiserPayments, verifyCampaignPayment } from '../../lib/adsApi';
import type { AdPayment } from '../../types/ads';
import './AdvertiserPortal.css';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function AdvertiserBillingPage() {
  const { token } = useAuth();
  const [payments, setPayments] = useState<AdPayment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [verifyingRef, setVerifyingRef] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadPayments = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      const data = await getAdvertiserPayments(token);
      setPayments(data || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load billing history');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  // Auto-verify if redirected from Paystack
  useEffect(() => {
    if (!token) return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    if (ref) {
      setVerifyingRef(ref);
      setVerificationMessage(`Verifying Paystack transaction ${ref}...`);
      setVerificationError(null);
      verifyCampaignPayment(ref, token)
        .then((res) => {
          setVerificationMessage(
            `Payment of ${formatMoney(res.payment.amount, res.payment.currency)} verified successfully! Billing records updated.`,
          );
          const url = new URL(window.location.href);
          url.searchParams.delete('reference');
          url.searchParams.delete('trxref');
          window.history.replaceState({}, document.title, url.pathname + url.search);
          loadPayments();
        })
        .catch((err) => {
          setVerificationError(err instanceof Error ? err.message : 'Payment verification failed');
        })
        .finally(() => {
          setVerifyingRef(null);
        });
    }
  }, [token, loadPayments]);

  const handleManualVerify = async (ref: string) => {
    if (!token) return;
    setVerifyingRef(ref);
    setVerificationMessage(`Verifying transaction ${ref}...`);
    setVerificationError(null);
    try {
      const res = await verifyCampaignPayment(ref, token);
      setVerificationMessage(`Payment of ${formatMoney(res.payment.amount, res.payment.currency)} verified successfully!`);
      await loadPayments();
    } catch (err) {
      setVerificationError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setVerifyingRef(null);
    }
  };

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      const matchesSearch =
        p.reference.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.provider.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [payments, searchQuery, statusFilter]);

  // Aggregate stats
  const totalPaidMinor = payments
    .filter((p) => p.status === 'paid')
    .reduce((acc, p) => acc + (p.amount || 0), 0);

  const totalPendingMinor = payments
    .filter((p) => p.status === 'pending')
    .reduce((acc, p) => acc + (p.amount || 0), 0);

  const totalTransactions = payments.length;

  return (
    <div className="advertiser-container">
      {/* Title */}
      <div className="advertiser-page-title-row">
        <div>
          <h1 className="advertiser-page-heading">Billing & Financial History</h1>
          <div className="advertiser-page-subheading">
            Review your campaign payments, invoice references, and financial transaction records.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <NavLink to="/advertise/pricing" className="ad-btn ad-btn-outline ad-btn-sm">
            View Plans & Pricing
          </NavLink>
          <NavLink to="/advertiser/campaigns" className="ad-btn ad-btn-secondary ad-btn-sm">
            Campaigns
          </NavLink>
        </div>
      </div>

      {/* Verification Notifications */}
      {verificationMessage && (
        <div className="ad-notice ad-notice-success" style={{ marginBottom: 20 }}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <div>{verificationMessage}</div>
        </div>
      )}

      {verificationError && (
        <div className="ad-notice ad-notice-warn" style={{ marginBottom: 20 }}>
          <div>
            <strong>Verification Notice:</strong> {verificationError}
          </div>
        </div>
      )}

      {/* Financial notice regarding real payments */}
      <div className="ad-notice ad-notice-info">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 2 }}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
        <div>
          <strong>Billing Notice:</strong> All advertising transactions are processed through verified payment channels (Paystack). Unfunded or simulated transactions are prohibited on Salemx to ensure strict financial audit integrity.
        </div>
      </div>

      {/* Stat Cards */}
      <div className="advertiser-stats-grid">
        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Total Amount Paid</span>
            <div className="ad-stat-icon-wrap" style={{ color: '#10B981' }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
          </div>
          <div className="ad-stat-value" style={{ color: '#10B981', fontSize: '1.6rem' }}>
            {isLoading ? '—' : formatMoney(totalPaidMinor, payments[0]?.currency || 'NGN')}
          </div>
          <div className="ad-stat-footnote">Verified cleared payments</div>
        </div>

        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Pending Invoices</span>
            <div className="ad-stat-icon-wrap" style={{ color: '#F59E0B' }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </div>
          </div>
          <div className="ad-stat-value" style={{ fontSize: '1.6rem' }}>
            {isLoading ? '—' : formatMoney(totalPendingMinor, payments[0]?.currency || 'NGN')}
          </div>
          <div className="ad-stat-footnote">Awaiting payment verification</div>
        </div>

        <div className="ad-stat-card">
          <div className="ad-stat-header">
            <span className="ad-stat-label">Total Transactions</span>
            <div className="ad-stat-icon-wrap">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
            </div>
          </div>
          <div className="ad-stat-value">
            {isLoading ? '—' : totalTransactions}
          </div>
          <div className="ad-stat-footnote">Across all campaigns</div>
        </div>
      </div>

      {/* Transactions Table Card */}
      <div className="ad-table-card">
        <div className="ad-table-toolbar">
          <div className="ad-search-box">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              className="ad-search-input"
              placeholder="Search by transaction reference..."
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
              <option value="all">All ({payments.length})</option>
              <option value="paid">Paid ({payments.filter((p) => p.status === 'paid').length})</option>
              <option value="pending">Pending ({payments.filter((p) => p.status === 'pending').length})</option>
              <option value="failed">Failed ({payments.filter((p) => p.status === 'failed').length})</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--ad-text-muted)' }}>
            <div style={{ display: 'inline-block', width: 32, height: 32, border: '3px solid rgba(255, 94, 58, 0.2)', borderTopColor: '#FF5E3A', borderRadius: '50%', animation: 'adSpin 0.8s linear infinite' }} />
            <p style={{ marginTop: 12 }}>Loading billing records...</p>
          </div>
        ) : error ? (
          <div style={{ padding: '24px 20px', color: '#EF4444' }}>
            {error}
          </div>
        ) : filteredPayments.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--ad-bg-subtle)', color: 'var(--ad-text-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--ad-text-main)', margin: '0 0 6px' }}>
              No Billing Records Found
            </h3>
            <p style={{ color: 'var(--ad-text-muted)', fontSize: '0.88rem', margin: '0 0 20px' }}>
              {searchQuery || statusFilter !== 'all'
                ? 'No transactions matched your search or status filter.'
                : 'Payment records will appear here as campaigns are funded.'}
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
              <NavLink to="/advertiser/campaigns" className="ad-btn ad-btn-primary ad-btn-sm">
                Go to Campaigns
              </NavLink>
            )}
          </div>
        ) : (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Transaction Reference</th>
                  <th>Campaign</th>
                  <th>Amount</th>
                  <th>Provider</th>
                  <th>Status</th>
                  <th>Paid Date</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <code>{p.reference}</code>
                    </td>
                    <td>
                      <NavLink to={`/advertiser/campaigns/${p.campaign_id}`} className="ad-table-link">
                        Campaign #{p.campaign_id}
                      </NavLink>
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
                      {p.paid_at ? new Date(p.paid_at).toLocaleString() : '—'}
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--ad-text-dim)' }}>
                      {new Date(p.created_at).toLocaleDateString()}
                    </td>
                    <td>
                      {p.status === 'pending' ? (
                        <button
                          type="button"
                          className="ad-btn ad-btn-outline ad-btn-sm"
                          style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                          onClick={() => handleManualVerify(p.reference)}
                          disabled={verifyingRef === p.reference}
                        >
                          {verifyingRef === p.reference ? 'Verifying...' : 'Verify'}
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: '#10B981' }}>✓ Settled</span>
                      )}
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
