import {
  useEffect,
  useState,
} from 'react'

import AnalyticsRangeSelector from '../../components/creator/AnalyticsRangeSelector'
import CreatorActivityChart from '../../components/creator/CreatorActivityChart'
import CreatorNav from '../../components/creator/CreatorNav'
import CreatorStatCard from '../../components/creator/CreatorStatCard'

import { useAuth } from '../../context/AuthContext'

import {
  getCreatorLiveAnalytics,
} from '../../lib/api'

import type {
  AnalyticsRange,
  CreatorLiveAnalytics,
} from '../../types/creatorAnalytics'

function formatDuration(ms: number) {
  if (ms <= 0) {
    return '0m'
  }

  const totalSeconds =
    Math.floor(ms / 1000)

  const hours =
    Math.floor(totalSeconds / 3600)

  const minutes =
    Math.floor(
      (totalSeconds % 3600) / 60,
    )

  const seconds =
    totalSeconds % 60

  if (hours > 0) {
    return `${hours}h ${minutes}m`
  }

  if (minutes > 0) {
    return `${minutes}m ${seconds}s`
  }

  return `${seconds}s`
}

function formatDateTime(
  value: string | null,
) {
  if (!value) {
    return 'Not started'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString()
}

function comparisonText(
  current: number,
  previous: number,
) {
  if (previous === 0) {
    if (current === 0) {
      return 'No activity in either period'
    }

    return 'New activity this period'
  }

  const percent =
    ((current - previous) /
      previous) *
    100

  const sign =
    percent > 0 ? '+' : ''

  return `${sign}${percent.toFixed(1)}% vs previous period`
}

function ComparisonRow({
  label,
  current,
  previous,
}: {
  label: string
  current: number
  previous: number
}) {
  return (
    <div className="creator-comparison-row">
      <div>
        <p className="creator-comparison-label">
          {label}
        </p>

        <p className="creator-comparison-value">
          {current.toLocaleString()}
        </p>
      </div>

      <span className="creator-comparison-change">
        {comparisonText(
          current,
          previous,
        )}
      </span>
    </div>
  )
}

function CreatorLivePage() {
  const { token } = useAuth()

  const [range, setRange] =
    useState<AnalyticsRange>('30d')

  const [
    analytics,
    setAnalytics,
  ] =
    useState<CreatorLiveAnalytics | null>(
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

    const accessToken = token
    let cancelled = false

    async function loadAnalytics() {
      try {
        setIsLoading(true)
        setError('')

        const response =
          await getCreatorLiveAnalytics(
            accessToken,
            range,
          )

        if (!cancelled) {
          setAnalytics(response)
        }
      } catch (err) {
        if (!cancelled) {
          setAnalytics(null)

          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load live analytics.',
          )
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    void loadAnalytics()

    return () => {
      cancelled = true
    }
  }, [range, token])

  return (
    <>
      <header className="topbar creator-dashboard-header">
        <div>
          <p className="eyebrow">
            SALEMX CREATOR
          </p>

          <h2>Live Analytics</h2>

          <p className="creator-dashboard-subtitle">
            Track broadcast frequency,
            listener entry activity and
            recent live-session performance.
          </p>
        </div>

        {analytics && (
          <span className="text-button">
            Updated{' '}
            {new Date(
              analytics.generated_at,
            ).toLocaleString()}
          </span>
        )}
      </header>

      <CreatorNav />

      <section className="section">
        <div className="creator-toolbar">
          <div>
            <h3>
              Live performance
            </h3>

            <p className="creator-muted">
              Broadcast and listener activity
              for the selected period.
            </p>
          </div>

          <AnalyticsRangeSelector
            value={range}
            onChange={setRange}
          />
        </div>

        {isLoading && (
          <section className="content-panel">
            <p>
              Loading live analytics...
            </p>
          </section>
        )}

        {!isLoading && error && (
          <section className="content-panel">
            <h3>
              Live analytics unavailable
            </h3>

            <p className="creator-muted">
              {error}
            </p>
          </section>
        )}

        {!isLoading &&
          !error &&
          analytics && (
            <>
              <div className="creator-stat-grid">
                <CreatorStatCard
                  label="Live now"
                  value={
                    analytics.live_now
                  }
                  detail="Broadcasts currently live"
                />

                <CreatorStatCard
                  label="Sessions"
                  value={
                    analytics.totals
                      .sessions
                  }
                  detail="Live sessions in this period"
                />

                <CreatorStatCard
                  label="Listener entries"
                  value={
                    analytics.totals
                      .listener_entries
                  }
                  detail="Listener tokens issued for joinable sessions"
                />

                <CreatorStatCard
                  label="Estimated listeners"
                  value={
                    analytics.totals
                      .estimated_unique_listeners
                  }
                  detail="Estimated unique authenticated and anonymous listeners"
                />

                <CreatorStatCard
                  label="Broadcast time"
                  value={formatDuration(
                    analytics.totals
                      .total_broadcast_ms,
                  )}
                  detail="Total ended-session broadcast time"
                />

                <CreatorStatCard
                  label="Average broadcast"
                  value={formatDuration(
                    analytics.totals
                      .average_broadcast_ms,
                  )}
                  detail={`${analytics.scheduled_upcoming.toLocaleString()} upcoming scheduled`}
                />
              </div>

              <CreatorActivityChart
                eyebrow="LIVE ACTIVITY"
                title="Broadcast activity over time"
                description="Daily live sessions, listener entries and estimated unique listener activity during the selected period."
                data={
                  analytics.timeseries
                }
                series={[
                  {
                    key:
                      'listener_entries',
                    label:
                      'Listener entries',
                  },
                  {
                    key:
                      'estimated_unique_listeners',
                    label:
                      'Estimated listeners',
                  },
                  {
                    key:
                      'sessions',
                    label:
                      'Sessions',
                  },
                ]}
                emptyTitle="No live activity yet"
                emptyMessage="Live broadcast activity will appear here after you host sessions or listeners request access to a joinable broadcast."
              />

              <div className="creator-analytics-layout">
                <section className="content-panel">
                  <div className="creator-section-heading">
                    <div>
                      <p className="eyebrow">
                        RECENT BROADCASTS
                      </p>

                      <h3>
                        Session performance
                      </h3>
                    </div>

                    <span className="creator-muted">
                      {
                        analytics
                          .recent_sessions
                          .length
                      }{' '}
                      session
                      {analytics
                        .recent_sessions
                        .length === 1
                        ? ''
                        : 's'}
                    </span>
                  </div>

                  {analytics.recent_sessions
                    .length === 0 ? (
                    <div className="creator-empty-state">
                      <h4>
                        No broadcasts yet
                      </h4>

                      <p className="creator-muted">
                        Your latest live
                        sessions will appear
                        here after you begin
                        broadcasting.
                      </p>
                    </div>
                  ) : (
                    <div className="creator-ranking-list">
                      {analytics.recent_sessions.map(
                        (session) => (
                          <div
                            key={
                              session.id
                            }
                            className="creator-ranking-row"
                          >
                            <span className="creator-ranking-main">
                              <strong>
                                {
                                  session.episode_title
                                }
                              </strong>

                              <small>
                                {
                                  session.podcast_title
                                }
                                {' · '}
                                {formatDateTime(
                                  session.started_at ??
                                    session.scheduled_start_at,
                                )}
                              </small>

                              <small>
                                {
                                  session.status
                                }
                                {' · '}
                                {formatDuration(
                                  session.broadcast_ms,
                                )}
                              </small>
                            </span>

                            <span className="creator-ranking-value">
                              {
                                session.listener_entries
                              }{' '}
                              entries
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </section>

                <section className="content-panel">
                  <div className="creator-section-heading">
                    <div>
                      <p className="eyebrow">
                        PERIOD COMPARISON
                      </p>

                      <h3>
                        Activity change
                      </h3>
                    </div>
                  </div>

                  <div className="creator-detail-comparisons">
                    <ComparisonRow
                      label="Sessions"
                      current={
                        analytics.totals
                          .sessions
                      }
                      previous={
                        analytics.comparison
                          ?.sessions ?? 0
                      }
                    />

                    <ComparisonRow
                      label="Ended sessions"
                      current={
                        analytics.totals
                          .ended_sessions
                      }
                      previous={
                        analytics.comparison
                          ?.ended_sessions ?? 0
                      }
                    />

                    <ComparisonRow
                      label="Listener entries"
                      current={
                        analytics.totals
                          .listener_entries
                      }
                      previous={
                        analytics.comparison
                          ?.listener_entries ?? 0
                      }
                    />

                    <ComparisonRow
                      label="Estimated listeners"
                      current={
                        analytics.totals
                          .estimated_unique_listeners
                      }
                      previous={
                        analytics.comparison
                          ?.estimated_unique_listeners ??
                        0
                      }
                    />
                  </div>
                </section>
              </div>

              <section className="content-panel">
                <div className="creator-section-heading">
                  <div>
                    <p className="eyebrow">
                      LIVE DATA CONTEXT
                    </p>

                    <h3>
                      Understanding listener metrics
                    </h3>
                  </div>
                </div>

                <p className="creator-muted">
                  Listener entries currently
                  represent SalemX issuing
                  access tokens for joinable
                  live sessions. They do not
                  yet prove that the listener
                  connected to the LiveKit
                  room. Anonymous listener
                  identities are also
                  ephemeral, so combined
                  unique-listener counts are
                  estimates.
                </p>
              </section>
            </>
          )}
      </section>
    </>
  )
}

export default CreatorLivePage
