import {
  useEffect,
  useState,
} from 'react'

import AdminNav from '../../components/admin/AdminNav'

import { useAuth } from '../../context/AuthContext'

import {
  getAdminOverview,
} from '../../lib/api'

import type {
  AdminOverview,
} from '../../types/admin'

function AdminOverviewPage() {
  const { token } = useAuth()

  const [
    overview,
    setOverview,
  ] = useState<AdminOverview | null>(
    null,
  )

  const [isLoading, setIsLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  useEffect(() => {
    if (!token) {
      return
    }

    let cancelled = false
    const accessToken = token

    async function loadOverview() {
      try {
        setIsLoading(true)
        setError('')

        const response =
          await getAdminOverview(
            accessToken,
          )

        if (!cancelled) {
          setOverview(response)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load overview',
          )
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    void loadOverview()

    return () => {
      cancelled = true
    }
  }, [token])

  const stats: Array<{
    label: string
    value: number
  }> = overview
    ? [
        {
          label: 'Total users',
          value: overview.total_users,
        },
        {
          label: 'Suspended users',
          value:
            overview.suspended_users,
        },
        {
          label: 'Artists',
          value: overview.total_artists,
        },
        {
          label: 'Tracks',
          value: overview.total_tracks,
        },
        {
          label: 'Releases',
          value:
            overview.total_releases,
        },
        {
          label: 'Podcasts',
          value:
            overview.total_podcasts,
        },
        {
          label: 'Episodes',
          value:
            overview.total_episodes,
        },
        {
          label: 'Live now',
          value:
            overview.currently_live,
        },
        {
          label: 'Scheduled live',
          value:
            overview.scheduled_live,
        },
        {
          label: 'Open reports',
          value:
            overview.open_reports,
        },
      ]
    : []

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            ADMINISTRATION
          </p>

          <h2>Overview</h2>
        </div>

        {overview && (
          <span className="text-button">
            Generated{' '}
            {new Date(
              overview.generated_at,
            ).toLocaleString()}
          </span>
        )}
      </header>

      <AdminNav />

      <section className="section">
        {isLoading && (
          <section className="content-panel">
            <p>
              Loading platform metrics...
            </p>
          </section>
        )}

        {!isLoading && error && (
          <section className="content-panel">
            <p>{error}</p>
          </section>
        )}

        {!isLoading &&
          !error &&
          overview && (
            <div className="admin-stat-grid">
              {stats.map(
                (stat) => (
                  <article
                    key={stat.label}
                    className="admin-stat-card"
                  >
                    <p className="admin-stat-value">
                      {stat.value.toLocaleString()}
                    </p>

                    <p className="admin-stat-label">
                      {stat.label}
                    </p>
                  </article>
                ),
              )}
            </div>
          )}
      </section>
    </>
  )
}

export default AdminOverviewPage
