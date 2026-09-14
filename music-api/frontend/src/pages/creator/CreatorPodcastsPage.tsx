import {
  useEffect,
  useMemo,
  useState,
} from 'react'

import AnalyticsRangeSelector from '../../components/creator/AnalyticsRangeSelector'
import CreatorActivityChart from '../../components/creator/CreatorActivityChart'
import CreatorNav from '../../components/creator/CreatorNav'
import CreatorStatCard from '../../components/creator/CreatorStatCard'

import { useAuth } from '../../context/AuthContext'

import {
  getCreatorPodcastAnalytics,
} from '../../lib/api'

import type {
  AnalyticsRange,
  CreatorPodcastAnalytics,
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

function formatPercent(
  value: number,
) {
  if (!Number.isFinite(value)) {
    return '0%'
  }

  const normalized =
    value <= 1
      ? value * 100
      : value

  return `${normalized.toFixed(1)}%`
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

function CreatorPodcastsPage() {
  const { token } = useAuth()

  const [range, setRange] =
    useState<AnalyticsRange>('30d')

  const [
    analytics,
    setAnalytics,
  ] =
    useState<CreatorPodcastAnalytics | null>(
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
          await getCreatorPodcastAnalytics(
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
              : 'Failed to load podcast analytics.',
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

  const strongestEpisode =
    useMemo(() => {
      if (
        !analytics ||
        analytics.top_episodes.length === 0
      ) {
        return null
      }

      return analytics.top_episodes[0]
    }, [analytics])

  return (
    <>
      <header className="topbar creator-dashboard-header">
        <div>
          <p className="eyebrow">
            SALEMX CREATOR
          </p>

          <h2>Podcast Analytics</h2>

          <p className="creator-dashboard-subtitle">
            Understand episode performance,
            listener activity and completion
            across your podcasts.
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
              Podcast performance
            </h3>

            <p className="creator-muted">
              Qualified listening activity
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
              Loading podcast analytics...
            </p>
          </section>
        )}

        {!isLoading && error && (
          <section className="content-panel">
            <h3>
              Podcast analytics unavailable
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
                  label="Qualified plays"
                  value={
                    analytics.totals
                      .qualified_plays
                  }
                  detail="Qualified podcast listening sessions"
                />

                <CreatorStatCard
                  label="Unique listeners"
                  value={
                    analytics.totals
                      .unique_listeners
                  }
                  detail="Distinct listeners in this period"
                />

                <CreatorStatCard
                  label="Session starts"
                  value={
                    analytics.totals
                      .session_starts
                  }
                  detail="Podcast playback sessions started"
                />

                <CreatorStatCard
                  label="Completion rate"
                  value={formatPercent(
                    analytics.totals
                      .completion_rate,
                  )}
                  detail={`${analytics.totals.completed_sessions.toLocaleString()} completed sessions`}
                />

                <CreatorStatCard
                  label="Listening time"
                  value={formatDuration(
                    analytics.totals
                      .total_listened_ms,
                  )}
                  detail="Total qualified listening time"
                />

                <CreatorStatCard
                  label="Average listen"
                  value={formatDuration(
                    analytics.totals
                      .average_listened_ms,
                  )}
                  detail="Average qualified session duration"
                />
              </div>

              <CreatorActivityChart
                eyebrow="LISTENING FREQUENCY"
                title="Podcast activity over time"
                description="Track qualified plays, unique listeners and session starts throughout the selected period."
                data={
                  analytics.timeseries
                }
                series={[
                  {
                    key:
                      'qualified_plays',
                    label:
                      'Qualified plays',
                  },
                  {
                    key:
                      'unique_listeners',
                    label:
                      'Unique listeners',
                  },
                  {
                    key:
                      'session_starts',
                    label:
                      'Session starts',
                  },
                ]}
                emptyTitle="No podcast listening activity yet"
                emptyMessage="Podcast activity will appear here when listeners begin engaging with your published episodes."
              />

              <div className="creator-analytics-layout">
                <section className="content-panel">
                  <div className="creator-section-heading">
                    <div>
                      <p className="eyebrow">
                        TOP EPISODES
                      </p>

                      <h3>
                        Best performing episodes
                      </h3>
                    </div>

                    <span className="creator-muted">
                      {
                        analytics
                          .top_episodes
                          .length
                      }{' '}
                      episode
                      {analytics
                        .top_episodes
                        .length === 1
                        ? ''
                        : 's'}
                    </span>
                  </div>

                  {analytics.top_episodes
                    .length === 0 ? (
                    <div className="creator-empty-state">
                      <h4>
                        No episode data yet
                      </h4>

                      <p className="creator-muted">
                        Episode rankings will
                        appear after qualified
                        listening activity.
                      </p>
                    </div>
                  ) : (
                    <div className="creator-ranking-list">
                      {analytics.top_episodes.map(
                        (
                          episode,
                          index,
                        ) => (
                          <div
                            key={
                              episode.episode_id
                            }
                            className="creator-ranking-row"
                          >
                            <span className="creator-ranking-number">
                              #
                              {index +
                                1}
                            </span>

                            <span className="creator-ranking-main">
                              <strong>
                                {
                                  episode.title
                                }
                              </strong>

                              <small>
                                {episode.podcast_title
                                  ? `${episode.podcast_title} · `
                                  : ''}
                                {
                                  episode.unique_listeners
                                }{' '}
                                unique listeners
                              </small>
                            </span>

                            <span className="creator-ranking-value">
                              {
                                episode.qualified_plays
                              }{' '}
                              plays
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
                      label="Qualified plays"
                      current={
                        analytics.totals
                          .qualified_plays
                      }
                      previous={
                        analytics.comparison
                          .qualified_plays
                      }
                    />

                    <ComparisonRow
                      label="Unique listeners"
                      current={
                        analytics.totals
                          .unique_listeners
                      }
                      previous={
                        analytics.comparison
                          .unique_listeners
                      }
                    />

                    <ComparisonRow
                      label="Session starts"
                      current={
                        analytics.totals
                          .session_starts
                      }
                      previous={
                        analytics.comparison
                          .session_starts
                      }
                    />

                    <ComparisonRow
                      label="Completed sessions"
                      current={
                        analytics.totals
                          .completed_sessions
                      }
                      previous={
                        analytics.comparison
                          .completed_sessions
                      }
                    />
                  </div>

                  {strongestEpisode && (
                    <div className="creator-empty-state">
                      <p className="eyebrow">
                        STRONGEST EPISODE
                      </p>

                      <h4>
                        {
                          strongestEpisode.title
                        }
                      </h4>

                      <p className="creator-muted">
                        {
                          strongestEpisode
                            .qualified_plays
                        }{' '}
                        qualified plays ·{' '}
                        {
                          strongestEpisode
                            .unique_listeners
                        }{' '}
                        unique listeners
                      </p>
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
      </section>
    </>
  )
}

export default CreatorPodcastsPage
