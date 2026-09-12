import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import AdminNav from '../../components/admin/AdminNav'
import AdminPager from '../../components/admin/AdminPager'

import { useAuth } from '../../context/AuthContext'

import {
  getAdminAuditLog,
} from '../../lib/api'

import type {
  AdminAuditList,
} from '../../types/admin'

function formatMetadata(
  metadata: Record<
    string,
    unknown
  >,
) {
  const entries =
    Object.entries(
      metadata,
    )

  if (entries.length === 0) {
    return ''
  }

  return entries
    .map(
      ([
        key,
        value,
      ]) =>
        `${key}: ${String(
          value,
        )}`,
    )
    .join(' · ')
}

function AdminAuditLogPage() {
  const { token } = useAuth()

  const [list, setList] =
    useState<AdminAuditList | null>(
      null,
    )

  const [isLoading, setIsLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [action, setAction] =
    useState('')

  const [
    targetType,
    setTargetType,
  ] = useState('')

  const [page, setPage] = useState(1)

  const loadEntries = useCallback(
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
          await getAdminAuditLog(
            token,
            {
              action,
              targetType,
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
            : 'Failed to load audit log',
        )
      } finally {
        setIsLoading(false)
      }
    },
    [
      token,
      action,
      targetType,
    ],
  )

  useEffect(() => {
    void loadEntries(1)
  }, [loadEntries])

  const entries =
    list?.entries ?? []
  const total = list?.total ?? 0
  const limit = list?.limit ?? 20

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            ADMINISTRATION
          </p>

          <h2>Audit Log</h2>
        </div>

        <span className="text-button">
          {total} entries
        </span>
      </header>

      <AdminNav />

      <section className="section">
        <p className="admin-subtext">
          Every sensitive admin action is recorded here
          automatically, in the same transaction
          as the action itself. Entries are
          append-only and cannot be edited or
          deleted.
        </p>

        <div className="admin-toolbar">
          <input
            type="search"
            className="admin-search"
            placeholder="Filter by action (e.g. user.suspend)..."
            value={action}
            onChange={(
              event,
            ) =>
              setAction(
                event.target
                  .value,
              )
            }
          />

          <input
            type="search"
            className="admin-search"
            placeholder="Filter by target type (e.g. USER)..."
            value={targetType}
            onChange={(
              event,
            ) =>
              setTargetType(
                event.target
                  .value,
              )
            }
          />
        </div>

        {isLoading && (
          <section className="content-panel">
            <p>
              Loading audit log...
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
          entries.length === 0 && (
            <section className="content-panel">
              <h3>
                No audit entries found
              </h3>

              <p>
                Try a different action or target type filter.
              </p>
            </section>
          )}

        {!isLoading &&
          !error &&
          entries.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Target</th>
                    <th>Details</th>
                  </tr>
                </thead>

                <tbody>
                  {entries.map(
                    (entry) => (
                      <tr
                        key={
                          entry.id
                        }
                      >
                        <td>
                          <span className="admin-subtext">
                            {new Date(
                              entry.created_at,
                            ).toLocaleString()}
                          </span>
                        </td>

                        <td>
                          <strong>
                            {
                              entry.actor_name
                            }
                          </strong>

                          <span className="admin-subtext">
                            {
                              entry.actor_email
                            }
                          </span>
                        </td>

                        <td>
                          <code className="admin-action-code">
                            {
                              entry.action
                            }
                          </code>
                        </td>

                        <td>
                          <span className="admin-subtext">
                            {
                              entry.target_type
                            }{' '}
                            #
                            {
                              entry.target_id
                            }
                          </span>
                        </td>

                        <td>
                          <span className="admin-subtext">
                            {formatMetadata(
                              entry.metadata,
                            )}
                          </span>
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
          entries.length > 0 && (
            <AdminPager
              page={page}
              limit={limit}
              total={total}
              onPageChange={(
                nextPage,
              ) =>
                void loadEntries(
                  nextPage,
                )
              }
            />
          )}
      </section>
    </>
  )
}

export default AdminAuditLogPage
