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
  dismissAdminReport,
  getAdminReports,
  resolveAdminReport,
  reviewAdminReport,
} from '../../lib/api'

import type {
  AdminReportList,
  AdminReportSummary,
} from '../../types/admin'

const STATUS_OPTIONS = [
  '',
  'OPEN',
  'UNDER_REVIEW',
  'RESOLVED',
  'DISMISSED',
]

const TARGET_TYPE_OPTIONS = [
  '',
  'USER',
  'ARTIST',
  'TRACK',
  'RELEASE',
  'PODCAST',
  'PODCAST_EPISODE',
  'LIVE_BROADCAST',
]

function statusTone(
  status: string,
): 'ok' | 'warn' | 'danger' | 'neutral' {
  if (status === 'OPEN') {
    return 'danger'
  }

  if (
    status === 'UNDER_REVIEW'
  ) {
    return 'warn'
  }

  if (status === 'RESOLVED') {
    return 'ok'
  }

  return 'neutral'
}

function AdminReportsPage() {
  const { token } = useAuth()

  const [list, setList] =
    useState<AdminReportList | null>(
      null,
    )

  const [isLoading, setIsLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [status, setStatus] =
    useState('')

  const [
    targetType,
    setTargetType,
  ] = useState('')

  const [page, setPage] = useState(1)

  const [
    pendingReportID,
    setPendingReportID,
  ] = useState<number | null>(null)

  const [
    resolvingReportID,
    setResolvingReportID,
  ] = useState<number | null>(
    null,
  )

  const [
    resolutionNote,
    setResolutionNote,
  ] = useState('')

  const loadReports = useCallback(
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
          await getAdminReports(
            token,
            {
              status,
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
            : 'Failed to load reports',
        )
      } finally {
        setIsLoading(false)
      }
    },
    [
      token,
      status,
      targetType,
    ],
  )

  useEffect(() => {
    void loadReports(1)
  }, [loadReports])

  async function handleReview(
    report: AdminReportSummary,
  ) {
    if (!token) {
      return
    }

    try {
      setPendingReportID(
        report.id,
      )

      await reviewAdminReport(
        token,
        report.id,
      )

      await loadReports(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to review report',
      )
    } finally {
      setPendingReportID(null)
    }
  }

  async function handleResolve(
    report: AdminReportSummary,
  ) {
    if (!token) {
      return
    }

    try {
      setPendingReportID(
        report.id,
      )

      await resolveAdminReport(
        token,
        report.id,
        resolutionNote.trim(),
      )

      setResolvingReportID(
        null,
      )
      setResolutionNote('')

      await loadReports(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to resolve report',
      )
    } finally {
      setPendingReportID(null)
    }
  }

  async function handleDismiss(
    report: AdminReportSummary,
  ) {
    if (!token) {
      return
    }

    if (
      !window.confirm(
        `Dismiss report #${report.id} without action?`,
      )
    ) {
      return
    }

    try {
      setPendingReportID(
        report.id,
      )

      await dismissAdminReport(
        token,
        report.id,
      )

      await loadReports(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to dismiss report',
      )
    } finally {
      setPendingReportID(null)
    }
  }

  const reports =
    list?.reports ?? []
  const total = list?.total ?? 0
  const limit = list?.limit ?? 20

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            ADMINISTRATION
          </p>

          <h2>Reports</h2>
        </div>

        <span className="text-button">
          {total} total
        </span>
      </header>

      <AdminNav />

      <section className="section">
        <div className="admin-toolbar">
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

          <select
            className="admin-select"
            aria-label="Filter by target type"
            value={targetType}
            onChange={(
              event,
            ) =>
              setTargetType(
                event.target
                  .value,
              )
            }
          >
            {TARGET_TYPE_OPTIONS.map(
              (option) => (
                <option
                  key={
                    option ||
                    'ALL'
                  }
                  value={option}
                >
                  {option ||
                    'All target types'}
                </option>
              ),
            )}
          </select>
        </div>

        {isLoading && (
          <section className="content-panel">
            <p>
              Loading reports...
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
          reports.length === 0 && (
            <section className="content-panel">
              <h3>
                No reports found
              </h3>

              <p>
                The moderation queue is empty for these filters.
              </p>
            </section>
          )}

        {!isLoading &&
          !error &&
          reports.length > 0 && (
            <div className="admin-report-list">
              {reports.map(
                (report) => {
                  const isPending =
                    pendingReportID ===
                    report.id

                  const isActive =
                    report.status ===
                      'OPEN' ||
                    report.status ===
                      'UNDER_REVIEW'

                  return (
                    <article
                      key={
                        report.id
                      }
                      className="admin-report-card"
                    >
                      <header className="admin-report-header">
                        <div>
                          <strong>
                            Report #
                            {
                              report.id
                            }
                          </strong>

                          <span className="admin-subtext">
                            {
                              report.category
                            }{' '}
                            ·{' '}
                            {
                              report.target_type
                            }{' '}
                            #
                            {
                              report.target_id
                            }
                          </span>
                        </div>

                        <AdminBadge
                          tone={statusTone(
                            report
                              .status,
                          )}
                        >
                          {
                            report.status
                          }
                        </AdminBadge>
                      </header>

                      <p className="admin-report-description">
                        {
                          report.description
                        }
                      </p>

                      <p className="admin-subtext">
                        Reported by{' '}
                        {
                          report.reporter_name
                        }{' '}
                        (
                        {
                          report.reporter_email
                        }
                        ){' '}
                        on{' '}
                        {new Date(
                          report.created_at,
                        ).toLocaleString()}
                      </p>

                      {report.resolution_note && (
                        <p className="admin-subtext">
                          Resolution:{' '}
                          {
                            report.resolution_note
                          }
                        </p>
                      )}

                      {isActive && (
                        <footer className="admin-report-actions">
                          {report.status ===
                            'OPEN' && (
                            <button
                              type="button"
                              className="admin-button"
                              disabled={
                                isPending
                              }
                              onClick={() =>
                                void handleReview(
                                  report,
                                )
                              }
                            >
                              {isPending
                                ? '...'
                                : 'Start Review'}
                            </button>
                          )}

                          {resolvingReportID ===
                          report.id ? (
                            <div className="admin-reason-form">
                              <textarea
                                className="admin-reason-input"
                                rows={
                                  2
                                }
                                maxLength={
                                  1000
                                }
                                placeholder="Resolution note (stored in the audit log, max 1000 characters)"
                                value={
                                  resolutionNote
                                }
                                onChange={(
                                  event,
                                ) =>
                                  setResolutionNote(
                                    event
                                      .target
                                      .value,
                                  )
                                }
                              />

                              <div className="admin-reason-actions">
                                <button
                                  type="button"
                                  className="admin-button"
                                  disabled={
                                    isPending
                                  }
                                  onClick={() =>
                                    void handleResolve(
                                      report,
                                    )
                                  }
                                >
                                  Confirm Resolve
                                </button>

                                <button
                                  type="button"
                                  className="admin-button"
                                  disabled={
                                    isPending
                                  }
                                  onClick={() => {
                                    setResolvingReportID(
                                      null,
                                    )
                                    setResolutionNote(
                                      '',
                                    )
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="admin-button"
                              disabled={
                                isPending
                              }
                              onClick={() =>
                                setResolvingReportID(
                                  report.id,
                                )
                              }
                            >
                              Resolve
                            </button>
                          )}

                          <button
                            type="button"
                            className="admin-button is-danger"
                            disabled={
                              isPending
                            }
                            onClick={() =>
                              void handleDismiss(
                                report,
                              )
                            }
                          >
                            Dismiss
                          </button>
                        </footer>
                      )}
                    </article>
                  )
                },
              )}
            </div>
          )}

        {!isLoading &&
          !error &&
          reports.length > 0 && (
            <AdminPager
              page={page}
              limit={limit}
              total={total}
              onPageChange={(
                nextPage,
              ) =>
                void loadReports(
                  nextPage,
                )
              }
            />
          )}
      </section>
    </>
  )
}

export default AdminReportsPage
