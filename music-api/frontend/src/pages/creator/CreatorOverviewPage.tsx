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
  getCreatorAnalyticsOverview,
  getCreatorLiveAnalytics,
  getCreatorMusicAnalytics,
  getCreatorPodcastAnalytics,
} from '../../lib/api'

import type {
  AnalyticsRange,
  CreatorAnalyticsOverview,
  CreatorLiveAnalytics,
  CreatorMusicAnalytics,
  CreatorPodcastAnalytics,
} from '../../types/creatorAnalytics'

type OverviewActivityPoint = {
  date: string
  music_plays: number
  podcast_plays: number
  live_listener_entries: number
}

function formatDuration(ms: number) {
  if (ms <= 0) {
    return '0m'
  }

  const totalMinutes = Math.floor(
    ms / 60000,
  )

  const hours = Math.floor(
    totalMinutes / 60,
  )

  const minutes =
    totalMinutes % 60

  if (hours === 0) {
    return `${minutes}m`
  }

  return `${hours}h ${minutes}m`
}

function CreatorOverviewPage() {
  const {
    token,
    artist,
  } = useAuth()

  const [range, setRange] =
    useState<AnalyticsRange>('30d')

  const [
    overview,
    setOverview,
  ] =
    useState<CreatorAnalyticsOverview | null>(
      null,
    )

  const [
    musicAnalytics,
    setMusicAnalytics,
  ] =
    useState<CreatorMusicAnalytics | null>(
      null,
    )

  const [
    podcastAnalytics,
    setPodcastAnalytics,
  ] =
    useState<CreatorPodcastAnalytics | null>(
      null,
    )

  const [
    liveAnalytics,
    setLiveAnalytics,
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

        const [
          overviewResponse,
          musicResponse,
          podcastResponse,
          liveResponse,
        ] = await Promise.all([
          getCreatorAnalyticsOverview(
            accessToken,
            range,
          ),
          getCreatorMusicAnalytics(
            accessToken,
            range,
          ),
          getCreatorPodcastAnalytics(
            accessToken,
            range,
          ),
          getCreatorLiveAnalytics(
            accessToken,
            range,
          ),
        ])

        if (!cancelled) {
          setOverview(
            overviewResponse,
          )

          setMusicAnalytics(
            musicResponse,
          )

          setPodcastAnalytics(
            podcastResponse,
          )

          setLiveAnalytics(
            liveResponse,
          )
        }
      } catch (err) {
        if (!cancelled) {
          setOverview(null)
          setMusicAnalytics(null)
          setPodcastAnalytics(null)
          setLiveAnalytics(null)

          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load creator analytics.',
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

  const activityTimeseries =
    useMemo<
      OverviewActivityPoint[]
    >(() => {
      const points = new Map<
        string,
        OverviewActivityPoint
      >()

      function getPoint(
        rawDate: string,
      ) {
        const date =
          rawDate.slice(0, 10)

        const existing =
          points.get(date)

        if (existing) {
          return existing
        }

        const point: OverviewActivityPoint =
          {
            date,
            music_plays: 0,
            podcast_plays: 0,
            live_listener_entries: 0,
          }

        points.set(
          date,
          point,
        )

        return point
      }

      for (
        const point of
        musicAnalytics?.timeseries ??
        []
      ) {
        getPoint(
          point.date,
        ).music_plays +=
          point.qualified_plays
      }

      for (
        const point of
        podcastAnalytics?.timeseries ??
        []
      ) {
        getPoint(
          point.date,
        ).podcast_plays +=
          point.qualified_plays
      }

      for (
        const point of
        liveAnalytics?.timeseries ??
        []
      ) {
        getPoint(
          point.date,
        ).live_listener_entries +=
          point.listener_entries
      }

      return Array.from(
        points.values(),
      ).sort(
        (a, b) =>
          a.date.localeCompare(
            b.date,
          ),
      )
    }, [
      liveAnalytics,
      musicAnalytics,
      podcastAnalytics,
    ])

  return (
    <>
      <header className="topbar creator-dashboard-header">
        <div>
          <p className="eyebrow">
            SALEMX CREATOR
          </p>

          <h2>
            Creator Dashboard
          </h2>

          <p className="creator-dashboard-subtitle">
            Understand how your music,
            podcasts, live broadcasts and
            audience are growing.
          </p>
        </div>

        {overview && (
          <span className="text-button">
            Updated{' '}
            {new Date(
              overview.generated_at,
            ).toLocaleString()}
          </span>
        )}
      </header>

      <CreatorNav />

      <section className="section">
        <div className="creator-toolbar">
          <div>
            <h3>Overview</h3>

            <p className="creator-muted">
              {artist
                ? `Analytics for ${artist.name}`
                : 'Your creator activity across SalemX'}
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
              Loading creator analytics...
            </p>
          </section>
        )}

        {!isLoading &&
          error && (
            <section className="content-panel">
              <h3>
                Creator analytics unavailable
              </h3>

              <p className="creator-muted">
                {error}
              </p>
            </section>
          )}

        {!isLoading &&
          !error &&
          overview && (
            <>
              <div className="creator-stat-grid">
                <CreatorStatCard
                  label="Music plays"
                  value={
                    overview.music
                      .qualified_plays
                  }
                  detail={`${overview.music.unique_listeners.toLocaleString()} unique listeners`}
                />

                <CreatorStatCard
                  label="Podcast plays"
                  value={
                    overview.podcasts
                      .qualified_plays
                  }
                  detail={`${overview.podcasts.unique_listeners.toLocaleString()} unique listeners`}
                />

                <CreatorStatCard
                  label="Followers"
                  value={
                    overview.followers
                      .total_followers
                  }
                  detail={`+${overview.followers.new_followers.toLocaleString()} in this period`}
                />

                <CreatorStatCard
                  label="Live audience"
                  value={
                    overview.live
                      .estimated_unique_listeners
                  }
                  detail={`${overview.live.listener_entries.toLocaleString()} listener entries`}
                />

                <CreatorStatCard
                  label="Live now"
                  value={
                    overview.live_now
                  }
                  detail="Broadcasts currently live"
                />

                <CreatorStatCard
                  label="Listening time"
                  value={formatDuration(
                    overview.music
                      .total_listened_ms +
                      overview.podcasts
                        .total_listened_ms,
                  )}
                  detail="Qualified creator listening"
                />
              </div>

              <CreatorActivityChart
                eyebrow="CREATOR ACTIVITY"
                title="Activity across SalemX"
                description="Daily qualified music plays, qualified podcast plays and live listener entries during the selected period."
                data={
                  activityTimeseries
                }
                series={[
                  {
                    key:
                      'music_plays',
                    label:
                      'Music plays',
                  },
                  {
                    key:
                      'podcast_plays',
                    label:
                      'Podcast plays',
                  },
                  {
                    key:
                      'live_listener_entries',
                    label:
                      'Live listener entries',
                  },
                ]}
                emptyTitle="No creator activity yet"
                emptyMessage="Your music, podcast and live activity will appear here as listeners engage with your content."
              />

              <div className="creator-overview-grid">
                <article className="content-panel creator-feature-card">
                  <p className="eyebrow">
                    TOP TRACK
                  </p>

                  {overview.top_track ? (
                    <>
                      <h3>
                        {
                          overview
                            .top_track
                            .title
                        }
                      </h3>

                      <p className="creator-muted">
                        {
                          overview
                            .top_track
                            .qualified_plays
                        }{' '}
                        qualified plays ·{' '}
                        {
                          overview
                            .top_track
                            .unique_listeners
                        }{' '}
                        unique listeners
                      </p>
                    </>
                  ) : (
                    <>
                      <h3>
                        No track data yet
                      </h3>

                      <p className="creator-muted">
                        Your top performing
                        track will appear here
                        after qualified plays.
                      </p>
                    </>
                  )}
                </article>

                <article className="content-panel creator-feature-card">
                  <p className="eyebrow">
                    TOP PODCAST EPISODE
                  </p>

                  {overview.top_episode ? (
                    <>
                      <h3>
                        {
                          overview
                            .top_episode
                            .title
                        }
                      </h3>

                      <p className="creator-muted">
                        {
                          overview
                            .top_episode
                            .qualified_plays
                        }{' '}
                        qualified plays ·{' '}
                        {
                          overview
                            .top_episode
                            .unique_listeners
                        }{' '}
                        unique listeners
                      </p>
                    </>
                  ) : (
                    <>
                      <h3>
                        No episode data yet
                      </h3>

                      <p className="creator-muted">
                        Your top performing
                        podcast episode will
                        appear here after
                        qualified plays.
                      </p>
                    </>
                  )}
                </article>

                <article className="content-panel creator-feature-card">
                  <p className="eyebrow">
                    LIVE PERFORMANCE
                  </p>

                  <h3>
                    {
                      overview.live
                        .sessions
                    }{' '}
                    broadcast
                    {overview.live
                      .sessions === 1
                      ? ''
                      : 's'}
                  </h3>

                  <p className="creator-muted">
                    {formatDuration(
                      overview.live
                        .total_broadcast_ms,
                    )}{' '}
                    total broadcast time ·{' '}
                    {
                      overview.live
                        .estimated_unique_listeners
                    }{' '}
                    estimated unique
                    listeners
                  </p>
                </article>

                <article className="content-panel creator-feature-card">
                  <p className="eyebrow">
                    AUDIENCE
                  </p>

                  <h3>
                    {
                      overview.followers
                        .total_followers
                    }{' '}
                    follower
                    {overview.followers
                      .total_followers ===
                    1
                      ? ''
                      : 's'}
                  </h3>

                  <p className="creator-muted">
                    +
                    {
                      overview.followers
                        .new_followers
                    }{' '}
                    new during the selected
                    period
                  </p>
                </article>
              </div>
            </>
          )}
      </section>
    </>
  )
}

export default CreatorOverviewPage
