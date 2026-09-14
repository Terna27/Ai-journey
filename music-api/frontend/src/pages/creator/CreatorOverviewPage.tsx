import {
  useEffect,
  useState,
} from 'react'

import AnalyticsRangeSelector from '../../components/creator/AnalyticsRangeSelector'
import CreatorNav from '../../components/creator/CreatorNav'
import CreatorStatCard from '../../components/creator/CreatorStatCard'

import { useAuth } from '../../context/AuthContext'

import {
  getCreatorAnalyticsOverview,
} from '../../lib/api'

import type {
  AnalyticsRange,
  CreatorAnalyticsOverview,
} from '../../types/creatorAnalytics'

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
  const { token, artist } = useAuth()

  const [range, setRange] =
    useState<AnalyticsRange>('30d')

  const [overview, setOverview] =
    useState<CreatorAnalyticsOverview | null>(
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
          await getCreatorAnalyticsOverview(
            accessToken,
            range,
          )

        if (!cancelled) {
          setOverview(response)
        }
      } catch (err) {
        if (!cancelled) {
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

  return (
    <>
      <header className="topbar creator-dashboard-header">
        <div>
          <p className="eyebrow">
            SALEMX CREATOR
          </p>

          <h2>Creator Dashboard</h2>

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

        {!isLoading && error && (
          <section className="content-panel">
            <p>{error}</p>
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
                    LIVE PERFORMANCE
                  </p>

                  <h3>
                    {
                      overview.live
                        .sessions
                    }{' '}
                    broadcasts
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
              </div>
            </>
          )}
      </section>
    </>
  )
}

export default CreatorOverviewPage
