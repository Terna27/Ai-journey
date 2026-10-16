import { useEffect, useState, useCallback } from 'react';
import AdminNav from '../../../components/admin/AdminNav';
import AdminAdsNav from '../../../components/admin/AdminAdsNav';
import AdminBadge from '../../../components/admin/AdminBadge';
import { useAuth } from '../../../context/AuthContext';
import { getAdminAdsPlacements, toggleAdminAdsPlacement } from '../../../lib/adminAdsApi';
import type { AdPlacement } from '../../../types/ads';

export default function AdminAdsPlacementsPage() {
  const { token } = useAuth();
  const [placements, setPlacements] = useState<AdPlacement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [pendingId, setPendingId] = useState<number | null>(null);

  const loadPlacements = useCallback(async () => {
    if (!token) return;
    try {
      setIsLoading(true);
      setError('');
      const data = await getAdminAdsPlacements(token);
      setPlacements(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load placements');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadPlacements();
  }, [loadPlacements]);

  const handleToggle = async (pl: AdPlacement) => {
    if (!token) return;
    const nextState = !pl.is_active;

    let warning = `Change placement "${pl.name}" to ${nextState ? 'ACTIVE' : 'DISABLED'}?`;
    if (nextState && (pl.identifier.includes('interstitial') || pl.identifier.includes('audio'))) {
      warning = `WARNING: "${pl.name}" is an interruptive format.\n\nEnabling this placement may deliver audio interruptions or swipe pauses during user sessions.\n\nAre you sure you want to enable this placement?`;
    }

    const confirmed = window.confirm(warning);
    if (!confirmed) return;

    try {
      setPendingId(pl.id);
      await toggleAdminAdsPlacement(token, pl.id, nextState);
      setActionMessage(`Placement "${pl.name}" is now ${nextState ? 'Active' : 'Disabled'}.`);
      await loadPlacements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle placement');
    } finally {
      setPendingId(null);
    }
  };

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">ADMINISTRATION</p>
          <h2>Ad Placement Management</h2>
        </div>

        <button
          type="button"
          className="admin-btn"
          onClick={() => loadPlacements()}
          disabled={isLoading}
        >
          Refresh Inventory
        </button>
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

        {/* User experience advisory */}
        <div
          className="content-panel"
          style={{
            borderColor: 'var(--color-warning, #f59e0b)',
            background: 'rgba(245, 158, 11, 0.08)',
            marginBottom: 20,
          }}
        >
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span style={{ fontSize: '1.2rem' }}>&#9888;</span>
            <div style={{ fontSize: '0.88rem', lineHeight: 1.5 }}>
              <strong>User Experience Policy:</strong> Feed display banners and sponsored reel items are non-interruptive. Music audio interstitials and Reels swipe interstitials introduce pauses in user playback and should only be enabled when explicitly scheduled.
            </div>
          </div>
        </div>

        {isLoading ? (
          <section className="content-panel">
            <p>Loading ad placements...</p>
          </section>
        ) : placements.length === 0 ? (
          <section className="content-panel">
            <h3>No placements configured</h3>
          </section>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Placement Name</th>
                  <th>Identifier</th>
                  <th>Platform Location</th>
                  <th>Supported Formats</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {placements.map((pl) => {
                  const isPending = pendingId === pl.id;

                  return (
                    <tr key={pl.id}>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>{pl.name}</div>
                        {pl.description && (
                          <div style={{ fontSize: '0.82rem', color: 'var(--admin-text-muted, #94a3b8)', marginTop: 2 }}>
                            {pl.description}
                          </div>
                        )}
                      </td>
                      <td>
                        <code>{pl.identifier}</code>
                      </td>
                      <td>
                        <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>
                          {pl.location}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {pl.supported_formats.map((fmt) => (
                            <span
                              key={fmt}
                              style={{
                                fontSize: '0.72rem',
                                padding: '2px 6px',
                                borderRadius: 4,
                                background: 'rgba(255, 255, 255, 0.08)',
                                textTransform: 'uppercase',
                                fontWeight: 600,
                              }}
                            >
                              {fmt}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <AdminBadge tone={pl.is_active ? 'ok' : 'neutral'}>
                          {pl.is_active ? 'Active' : 'Disabled'}
                        </AdminBadge>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className={`admin-btn sm ${pl.is_active ? 'danger' : 'primary'}`}
                          disabled={isPending}
                          onClick={() => handleToggle(pl)}
                        >
                          {pl.is_active ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
