import { useEffect, useState, useCallback } from 'react';
import AdminNav from '../../../components/admin/AdminNav';
import AdminAdsNav from '../../../components/admin/AdminAdsNav';
import AdminBadge from '../../../components/admin/AdminBadge';
import AdminPager from '../../../components/admin/AdminPager';
import { useAuth } from '../../../context/AuthContext';
import { getAdminAdsPayments } from '../../../lib/adminAdsApi';
import type { AdminPaymentSummary } from '../../../types/ads';

function formatMoney(amountMinor: number, currency = 'NGN'): string {
  const amountMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'NGN') {
    return `₦${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency.toUpperCase()} ${amountMajor.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const STATUS_OPTIONS = [
  { value: '', label: 'All Payment States' },
  { value: 'paid', label: 'Paid / Verified' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
];

function paymentBadgeTone(status: string): 'ok' | 'warn' | 'neutral' | 'danger' {
  switch (status) {
    case 'paid':
      return 'ok';
    case 'pending':
      return 'warn';
    case 'failed':
      return 'danger';
    default:
      return 'neutral';
  }
}

export default function AdminAdsPaymentsPage() {
  const { token } = useAuth();
  const [payments, setPayments] = useState<AdminPaymentSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;

  const loadPayments = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoading(true);
      setError('');
      const offset = (page - 1) * limit;
      const res = await getAdminAdsPayments(token, statusFilter, limit, offset);
      setPayments(res.payments);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payments');
    } finally {
      setIsLoading(false);
    }
  }, [token, statusFilter, page]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h2>Advertising Payments & Billing</h2>
        </div>

        <span className="text-button">{total} transactions</span>
      </header>

      <AdminNav />
      <AdminAdsNav />

      <section className="section">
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
            onClick={() => loadPayments()}
            disabled={isLoading}
          >
            Refresh
          </button>
        </div>

        {isLoading ? (
          <section className="content-panel">
            <p>Loading transactions...</p>
          </section>
        ) : payments.length === 0 ? (
          <section className="content-panel">
            <h3>No transactions found</h3>
            <p>No payments recorded under the current filter.</p>
          </section>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Campaign</th>
                    <th>Advertiser</th>
                    <th>Provider</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Paid At</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.88rem' }}>
                          {p.reference}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                          ID: #{p.id}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.campaign_name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                          Campaign #{p.campaign_id}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.advertiser_name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                          {p.advertiser_email}
                        </div>
                      </td>
                      <td>
                        <span style={{ textTransform: 'uppercase', fontSize: '0.78rem', fontWeight: 600 }}>
                          {p.provider}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td>
                        <AdminBadge tone={paymentBadgeTone(p.status)}>
                          {p.status}
                        </AdminBadge>
                      </td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--admin-text-muted, #94a3b8)' }}>
                        {p.paid_at ? new Date(p.paid_at).toLocaleString() : new Date(p.created_at).toLocaleDateString()}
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
    </>
  );
}
