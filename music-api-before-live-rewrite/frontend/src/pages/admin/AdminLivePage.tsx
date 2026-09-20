import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import AdminBadge from '../../components/admin/AdminBadge'
import AdminNav from '../../components/admin/AdminNav'
import AdminPager from '../../components/admin/AdminPager'

import { useAuth } from '../../context/AuthContext'

import {
  forceEndAdminLiveSession,
  getAdminLiveSessions,
} from '../../lib/api'

import type {
  AdminLiveList,
  AdminLiveSessionSummary,
} from '../../types/admin'

const STATUS_OPTIONS = [
  '',
  'LIVE',
  'SCHEDULED',
  'ENDED',
]

function statusTone(
  status: string,
): 'ok' | 'warn' | 'neutral' {
  if (status === 'LIVE') {
    return 'warn'
  }

  if (status === 'SCHEDULED') {
    return 'ok'
  }

  return 'neutral'
}

function formatWhen(
  session: AdminLiveSessionSummary,
) {
  const when =
    session.status === 'LIVE'
      ? session.started_at
      : session.status ===
          'SCHEDULED'
        ? session.scheduled_start_at
        : session.ended_at

  if (!when) {
    return ''
  }

  return new Date(
    when,
  ).toLocaleString()
}

function AdminLivePage() {
  const { token } = useAuth()

  const [list, setList] =
    useState<AdminLiveList | null>(
      null,
    )

  const [isLoading, setIsLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [search, setSearch] =
    useState('')

  const [status, setStatus] =
    useState('')

  const [page, setPage] = useState(1)

  const [
    pendingSessionID,
    setPendingSessionID,
  ] = useState<string | null>(
    null,
  )

  const loadSessions = useCallback(
    async (
      nextPage: number,
    ) => {
      if (!token) {
        return
      }

      try {
        setIsLoading(true)
        setError('')

        const response =
          await getAdminLiveSessions(
            token,
            {
              search,
              status,
              page: nextPage,
              limit: 20,
            },
          )

        setList(response)
        setPage(nextPage)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load live sessions',
        )
      } finally {
        setIsLoading(false)
      }
    },
    [
      token,
      search,
      status,
    ],
  )

  useEffect(() => {
    void loadSessions(1)
  }, [loadSessions])

  async function handleForceEnd(
    session: AdminLiveSessionSummary,
  ) {
    if (!token) {
      return
    }

    if (
      !window.confirm(
        `Force-end "${session.episode_title}"? The broadcast ends immediately and cannot be restarted.`,
      )
    ) {
      return
    }

    try {
      setPendingSessionID(
        session.id,
      )

      await forceEndAdminLiveSession(
        token,
        session.id,
      )

      await loadSessions(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to force-end broadcast',
      )
    } finally {
      setPendingSessionID(null)
    }
  }

  const sessions =
    list?.sessions ?? []
  const total = list?.total ?? 0
  const limit = list?.limit ?? 20

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            ADMINISTRATION
          </p>

          <h2>Live</h2>
        </div>

        <span className="text-button">
          {total} sessions
        </span>
      </header>

      <AdminNav />

      <section className="section">
        <div className="admin-toolbar">
          <input
            type="search"
            className="admin-search"
            placeholder="Search by podcast, episode, or host email..."
            value={search}
            onChange={(
              event,
            ) =>
              setSearch(
                event.target
                  .value,
              )
            }
          />

          <select
            className="admin-select"
            aria-label="Filter by status"
            value={status}
            onChange={(
              event,
            ) =>
              setStatus(
                event.target
                  .value,
              )
            }
          >
            {STATUS_OPTIONS.map(
              (option) => (
                <option
                  key={
                    option ||
                    'ALL'
                  }
                  value={option}
                >
                  {option ||
                    'All statuses'}
                </option>
              ),
            )}
          </select>
        </div>

        {isLoading && (
          <section className="content-panel">
            <p>
              Loading live sessions...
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
          sessions.length === 0 && (
            <section className="content-panel">
              <h3>
                No live sessions found
              </h3>

              <p>
                Try a different search or filter.
              </p>
            </section>
          )}

        {!isLoading &&
          !error &&
          sessions.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Broadcast</th>
                    <th>Host</th>
                    <th>Status</th>
                    <th>When</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {sessions.map(
                    (session) => (
                      <tr
                        key={
                          session.id
                        }
                      >
                        <td>
                          <strong>
                            {
                              session.episode_title
                            }
                          </strong>

                          <span className="admin-subtext">
                            {
                              session.podcast_title
                            }
                          </span>
                        </td>

                        <td>
                          <span className="admin-subtext">
                            {
                              session.host_name
                            }
                          </span>

                          <span className="admin-subtext">
                            {
                              session.host_email
                            }
                          </span>

                          {session.host_is_suspended && (
                            <AdminBadge tone="danger">
                              SUSPENDED
                            </AdminBadge>
                          )}
                        </td>

                        <td>
                          <AdminBadge
                            tone={statusTone(
                              session
                                .status,
                            )}
                          >
                            {
                              session.status
                            }
                          </AdminBadge>
                        </td>

                        <td>
                          <span className="admin-subtext">
                            {formatWhen(
                              session,
                            )}
                          </span>
                        </td>

                        <td className="admin-actions">
                          {session.status ===
                          'LIVE' ? (
                            <button
                              type="button"
                              className="admin-button is-danger"
                              disabled={
                                pendingSessionID ===
                                session.id
                              }
                              onClick={() =>
                                void handleForceEnd(
                                  session,
                                )
                              }
                            >
                              {pendingSessionID ===
                              session.id
                                ? '...'
                                : 'Force End'}
                            </button>
                          ) : (
                            <span className="admin-subtext">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}

        {!isLoading &&
          !error &&
          sessions.length > 0 && (
            <AdminPager
              page={page}
              limit={limit}
              total={total}
              onPageChange={(
                nextPage,
              ) =>
                void loadSessions(
                  nextPage,
                )
              }
            />
          )}
      </section>
    </>
  )
}

export default AdminLivePage
