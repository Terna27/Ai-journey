import {
  useEffect,
  useMemo,
  useState,
} from 'react'

import { Link } from 'react-router-dom'

import AnalyticsRangeSelector from '../../components/creator/AnalyticsRangeSelector'
import CreatorNav from '../../components/creator/CreatorNav'
import CreatorStatCard from '../../components/creator/CreatorStatCard'

import { useAuth } from '../../context/AuthContext'

import {
  getCreatorMusicAnalytics,
  getCreatorTrackAnalytics,
} from '../../lib/api'

import type {
  AnalyticsRange,
  CreatorMusicAnalytics,
  CreatorTrackAnalytics,
  PlaybackAnalyticsTotals,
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

function formatDate(value: string) {
  return new Date(
    value,
  ).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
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
    ((current - previous) / previous) *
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

function MusicTrend({
  analytics,
}: {
  analytics: CreatorMusicAnalytics
}) {
  const maxPlays = Math.max(
    1,
    ...analytics.timeseries.map(
      (point) =>
        point.qualified_plays,
    ),
  )

  if (
    analytics.timeseries.length === 0
  ) {
    return (
      <section className="content-panel">
        <p className="eyebrow">
          PLAY TREND
        </p>

        <h3>No play history yet</h3>

        <p className="creator-muted">
          Qualified music plays will
          appear here as listeners
          engage with your tracks.
        </p>
      </section>
    )
  }

  return (
    <section className="content-panel">
      <div className="creator-section-heading">
        <div>
          <p className="eyebrow">
            PLAY TREND
          </p>

          <h3>Qualified plays</h3>
        </div>

        <span className="creator-muted">
          {
            analytics.timeseries
              .length
          }{' '}
          active day
          {analytics.timeseries
            .length === 1
            ? ''
            : 's'}
        </span>
      </div>

      <div className="creator-chart">
        {analytics.timeseries.map(
          (point) => {
            const width = Math.max(
              3,
              (point.qualified_plays /
                maxPlays) *
                100,
            )

            return (
              <div
                key={point.date}
                className="creator-chart-row"
              >
                <span className="creator-chart-date">
                  {formatDate(
                    point.date,
                  )}
                </span>

                <div className="creator-chart-track">
                  <div
                    className="creator-chart-bar"
                    style={{
                      width: `${width}%`,
                    }}
                  />
                </div>

                <span className="creator-chart-value">
                  {
                    point
                      .qualified_plays
                  }
                </span>
              </div>
            )
          },
        )}
      </div>
    </section>
  )
}

function TrackDetail({
  detail,
}: {
  detail: CreatorTrackAnalytics
}) {
  return (
    <section className="content-panel creator-track-detail">
      <div className="creator-section-heading">
        <div>
          <p className="eyebrow">
            TRACK DETAIL
          </p>

          <h3>{detail.title}</h3>
        </div>

        <span className="creator-muted">
          Track #{detail.track_id}
        </span>
      </div>

      <div className="creator-mini-stat-grid">
        <div>
          <span>
            Qualified plays
          </span>
          <strong>
            {detail.totals.qualified_plays.toLocaleString()}
          </strong>
        </div>

        <div>
          <span>
            Unique listeners
          </span>
          <strong>
            {detail.totals.unique_listeners.toLocaleString()}
          </strong>
        </div>

        <div>
          <span>
            Session starts
          </span>
          <strong>
            {detail.totals.session_starts.toLocaleString()}
          </strong>
        </div>

        <div>
          <span>
            Listening time
          </span>
          <strong>
            {formatDuration(
              detail.totals
                .total_listened_ms,
            )}
          </strong>
        </div>
      </div>

      <div className="creator-detail-comparisons">
        <ComparisonRow
          label="Qualified plays"
          current={
            detail.totals
              .qualified_plays
          }
          previous={
            detail.comparison
              .qualified_plays
          }
        />

        <ComparisonRow
          label="Unique listeners"
          current={
            detail.totals
              .unique_listeners
          }
          previous={
            detail.comparison
              .unique_listeners
          }
        />

        <ComparisonRow
          label="Session starts"
          current={
            detail.totals
              .session_starts
          }
          previous={
            detail.comparison
              .session_starts
          }
        />
      </div>
    </section>
  )
}

function CreatorMusicPage() {
  const {
    token,
    artist,
    isArtist,
  } = useAuth()

  const [range, setRange] =
    useState<AnalyticsRange>('30d')

  const [
    analytics,
    setAnalytics,
  ] =
    useState<CreatorMusicAnalytics | null>(
      null,
    )

  const [
    selectedTrackID,
    setSelectedTrackID,
  ] =
    useState<number | null>(null)

  const [
    trackDetail,
    setTrackDetail,
  ] =
    useState<CreatorTrackAnalytics | null>(
      null,
    )

  const [isLoading, setIsLoading] =
    useState(true)

  const [
    isLoadingTrack,
    setIsLoadingTrack,
  ] = useState(false)

  const [error, setError] =
    useState('')

  const [
    trackError,
    setTrackError,
  ] = useState('')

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
          await getCreatorMusicAnalytics(
            accessToken,
            range,
          )

        if (cancelled) {
          return
        }

        setAnalytics(response)

        setSelectedTrackID(
          (current) => {
            if (
              current &&
              response.top_tracks.some(
                (track) =>
                  track.track_id ===
                  current,
              )
            ) {
              return current
            }

            return (
              response.top_tracks[0]
                ?.track_id ?? null
            )
          },
        )
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load music analytics.',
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

  useEffect(() => {
    if (
      !token ||
      !selectedTrackID
    ) {
      setTrackDetail(null)
      return
    }

    const accessToken = token
    const trackID = selectedTrackID
    let cancelled = false

    async function loadTrack() {
      try {
        setIsLoadingTrack(true)
        setTrackError('')

        const response =
          await getCreatorTrackAnalytics(
            accessToken,
            trackID,
            range,
          )

        if (!cancelled) {
          setTrackDetail(response)
        }
      } catch (err) {
        if (!cancelled) {
          setTrackDetail(null)
          setTrackError(
            err instanceof Error
              ? err.message
              : 'Failed to load track analytics.',
          )
        }
      } finally {
        if (!cancelled) {
          setIsLoadingTrack(false)
        }
      }
    }

    void loadTrack()

    return () => {
      cancelled = true
    }
  }, [
    range,
    selectedTrackID,
    token,
  ])

  const totals:
    | PlaybackAnalyticsTotals
    | null =
    analytics?.totals ?? null

  const strongestTrack =
    useMemo(
      () =>
        analytics?.top_tracks[0] ??
        null,
      [analytics],
    )

  return (
    <>
      <header className="topbar creator-dashboard-header">
        <div>
          <p className="eyebrow">
            SALEMX CREATOR
          </p>

          <h2>Music Analytics</h2>

          <p className="creator-dashboard-subtitle">
            Measure qualified plays,
            listeners and track
            performance.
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
              {artist
                ? artist.name
                : 'Music performance'}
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

        {!isArtist && (
          <section className="content-panel creator-empty-state">
            <p className="eyebrow">
              MUSIC CREATOR
            </p>

            <h3>
              Create an artist profile
              to publish music
            </h3>

            <p className="creator-muted">
              Podcast creators can use
              the rest of the Creator
              Dashboard without becoming
              a music artist.
            </p>

            <Link
              to="/profile"
              className="text-button"
            >
              Open profile
            </Link>
          </section>
        )}

        {isLoading && (
          <section className="content-panel">
            <p>
              Loading music analytics...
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
          analytics &&
          totals && (
            <>
              <div className="creator-stat-grid">
                <CreatorStatCard
                  label="Qualified plays"
                  value={
                    totals.qualified_plays
                  }
                  detail={comparisonText(
                    totals.qualified_plays,
                    analytics.comparison
                      .qualified_plays,
                  )}
                />

                <CreatorStatCard
                  label="Unique listeners"
                  value={
                    totals.unique_listeners
                  }
                  detail={comparisonText(
                    totals.unique_listeners,
                    analytics.comparison
                      .unique_listeners,
                  )}
                />

                <CreatorStatCard
                  label="Session starts"
                  value={
                    totals.session_starts
                  }
                  detail={comparisonText(
                    totals.session_starts,
                    analytics.comparison
                      .session_starts,
                  )}
                />

                <CreatorStatCard
                  label="Completed sessions"
                  value={
                    totals.completed_sessions
                  }
                  detail={comparisonText(
                    totals.completed_sessions,
                    analytics.comparison
                      .completed_sessions,
                  )}
                />

                <CreatorStatCard
                  label="Listening time"
                  value={formatDuration(
                    totals.total_listened_ms,
                  )}
                />

                <CreatorStatCard
                  label="Average listen"
                  value={formatDuration(
                    totals.average_listened_ms,
                  )}
                />
              </div>

              <div className="creator-analytics-layout">
                <MusicTrend
                  analytics={
                    analytics
                  }
                />

                <section className="content-panel">
                  <div className="creator-section-heading">
                    <div>
                      <p className="eyebrow">
                        TOP TRACKS
                      </p>

                      <h3>
                        Track performance
                      </h3>
                    </div>

                    <Link
                      to="/my-music"
                      className="text-button"
                    >
                      Manage music
                    </Link>
                  </div>

                  {analytics.top_tracks
                    .length === 0 ? (
                    <div className="creator-empty-state">
                      <p>
                        No qualified
                        track plays yet.
                      </p>
                    </div>
                  ) : (
                    <div className="creator-ranking-list">
                      {analytics.top_tracks.map(
                        (
                          track,
                          index,
                        ) => (
                          <button
                            key={
                              track.track_id
                            }
                            type="button"
                            className={
                              selectedTrackID ===
                              track.track_id
                                ? 'creator-ranking-row creator-ranking-row-active'
                                : 'creator-ranking-row'
                            }
                            onClick={() =>
                              setSelectedTrackID(
                                track.track_id,
                              )
                            }
                          >
                            <span className="creator-ranking-number">
                              {index + 1}
                            </span>

                            <span className="creator-ranking-main">
                              <strong>
                                {
                                  track.title
                                }
                              </strong>

                              <small>
                                {
                                  track.unique_listeners
                                }{' '}
                                unique
                                listener
                                {track.unique_listeners ===
                                1
                                  ? ''
                                  : 's'}
                              </small>
                            </span>

                            <span className="creator-ranking-value">
                              {
                                track.qualified_plays
                              }{' '}
                              plays
                            </span>
                          </button>
                        ),
                      )}
                    </div>
                  )}
                </section>
              </div>

              {strongestTrack && (
                <>
                  {isLoadingTrack && (
                    <section className="content-panel">
                      <p>
                        Loading track
                        details...
                      </p>
                    </section>
                  )}

                  {!isLoadingTrack &&
                    trackError && (
                      <section className="content-panel">
                        <p>
                          {trackError}
                        </p>
                      </section>
                    )}

                  {!isLoadingTrack &&
                    !trackError &&
                    trackDetail && (
                      <TrackDetail
                        detail={
                          trackDetail
                        }
                      />
                    )}
                </>
              )}

              <section className="content-panel">
                <div className="creator-section-heading">
                  <div>
                    <p className="eyebrow">
                      RELEASES
                    </p>

                    <h3>
                      Release performance
                    </h3>
                  </div>

                  <Link
                    to="/my-releases"
                    className="text-button"
                  >
                    Manage releases
                  </Link>
                </div>

                {analytics.top_releases
                  .length === 0 ? (
                  <div className="creator-empty-state">
                    <h4>
                      No release analytics
                      yet
                    </h4>

                    <p className="creator-muted">
                      Singles, EPs and
                      albums with
                      qualified listening
                      activity will appear
                      here.
                    </p>
                  </div>
                ) : (
                  <div className="creator-ranking-list">
                    {analytics.top_releases.map(
                      (
                        release,
                        index,
                      ) => (
                        <div
                          key={
                            release.release_id
                          }
                          className="creator-ranking-row"
                        >
                          <span className="creator-ranking-number">
                            {index + 1}
                          </span>

                          <span className="creator-ranking-main">
                            <strong>
                              {
                                release.title
                              }
                            </strong>

                            <small>
                              {
                                release.unique_listeners
                              }{' '}
                              unique
                              listeners
                            </small>
                          </span>

                          <span className="creator-ranking-value">
                            {
                              release.qualified_plays
                            }{' '}
                            plays
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </section>
            </>
          )}
      </section>
    </>
  )
}

export default CreatorMusicPage
