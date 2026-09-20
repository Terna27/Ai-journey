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
  getCreatorAudienceAnalytics,
} from '../../lib/api'

import type {
  AnalyticsRange,
  CreatorAudienceAnalytics,
} from '../../types/creatorAnalytics'

function comparisonText(
  current: number,
  previous: number,
) {
  if (previous === 0) {
    if (current === 0) {
      return 'No new followers in either period'
    }

    return 'New follower activity this period'
  }

  const percent =
    ((current - previous) /
      previous) *
    100

  const sign =
    percent > 0 ? '+' : ''

  return `${sign}${percent.toFixed(1)}% vs previous period`
}

function percentage(
  part: number,
  total: number,
) {
  if (total <= 0) {
    return '0%'
  }

  return `${(
    (part / total) *
    100
  ).toFixed(1)}%`
}

function AudienceSegmentRow({
  label,
  value,
  detail,
  total,
}: {
  label: string
  value: number
  detail: string
  total: number
}) {
  return (
    <div className="creator-comparison-row">
      <div>
        <p className="creator-comparison-label">
          {label}
        </p>

        <p className="creator-comparison-value">
          {value.toLocaleString()}
        </p>

        <small className="creator-muted">
          {detail}
        </small>
      </div>

      <span className="creator-comparison-change">
        {percentage(
          value,
          total,
        )}
      </span>
    </div>
  )
}

function CreatorAudiencePage() {
  const { token } = useAuth()

  const [range, setRange] =
    useState<AnalyticsRange>('30d')

  const [
    analytics,
    setAnalytics,
  ] =
    useState<CreatorAudienceAnalytics | null>(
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
          await getCreatorAudienceAnalytics(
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
              : 'Failed to load audience analytics.',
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

  const totalKnownAudience =
    useMemo(() => {
      if (!analytics) {
        return 0
      }

      return (
        analytics.segments
          .music_only_listeners +
        analytics.segments
          .podcast_only_listeners +
        analytics.segments
          .shared_listeners
      )
    }, [analytics])

  return (
    <>
      <header className="topbar creator-dashboard-header">
        <div>
          <p className="eyebrow">
            SALEMX CREATOR
          </p>

          <h2>Audience Analytics</h2>

          <p className="creator-dashboard-subtitle">
            Understand follower acquisition,
            audience overlap and returning
            listeners across your content.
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
              Audience performance
            </h3>

            <p className="creator-muted">
              Follower and authenticated
              listener activity for the
              selected period.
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
              Loading audience analytics...
            </p>
          </section>
        )}

        {!isLoading && error && (
          <section className="content-panel">
            <h3>
              Audience analytics unavailable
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
                  label="Total followers"
                  value={
                    analytics.total_followers
                  }
                  detail="Your current follower count"
                />

                <CreatorStatCard
                  label="New followers"
                  value={
                    analytics.new_followers
                  }
                  detail={comparisonText(
                    analytics.new_followers,
                    analytics.previous_new_followers,
                  )}
                />

                <CreatorStatCard
                  label="Music listeners"
                  value={
                    analytics.segments
                      .music_unique_listeners
                  }
                  detail="Unique authenticated music listeners"
                />

                <CreatorStatCard
                  label="Podcast listeners"
                  value={
                    analytics.segments
                      .podcast_unique_listeners
                  }
                  detail="Unique authenticated podcast listeners"
                />

                <CreatorStatCard
                  label="Shared audience"
                  value={
                    analytics.segments
                      .shared_listeners
                  }
                  detail="Listeners active across music and podcasts"
                />

                <CreatorStatCard
                  label="Known audience"
                  value={
                    totalKnownAudience
                  }
                  detail="Unique audience across music and podcasts"
                />
              </div>

              <CreatorActivityChart
                eyebrow="FOLLOWER ACQUISITION"
                title="New followers over time"
                description="Daily new follows during the selected period. This graph shows follower acquisition, not historical net follower count."
                data={
                  analytics.follower_timeseries
                }
                series={[
                  {
                    key:
                      'new_followers',
                    label:
                      'New followers',
                  },
                ]}
                emptyTitle="No new follower activity yet"
                emptyMessage="New follower activity will appear here when listeners begin following your artist profile."
              />

              <div className="creator-analytics-layout">
                <section className="content-panel">
                  <div className="creator-section-heading">
                    <div>
                      <p className="eyebrow">
                        AUDIENCE MIX
                      </p>

                      <h3>
                        Where your audience listens
                      </h3>
                    </div>

                    <span className="creator-muted">
                      {totalKnownAudience.toLocaleString()}{' '}
                      unique
                    </span>
                  </div>

                  {totalKnownAudience ===
                  0 ? (
                    <div className="creator-empty-state">
                      <h4>
                        No audience activity yet
                      </h4>

                      <p className="creator-muted">
                        Audience segments will
                        appear after authenticated
                        listeners engage with your
                        music or podcasts.
                      </p>
                    </div>
                  ) : (
                    <div className="creator-detail-comparisons">
                      <AudienceSegmentRow
                        label="Music only"
                        value={
                          analytics
                            .segments
                            .music_only_listeners
                        }
                        total={
                          totalKnownAudience
                        }
                        detail="Listened to your music but not your podcasts"
                      />

                      <AudienceSegmentRow
                        label="Podcast only"
                        value={
                          analytics
                            .segments
                            .podcast_only_listeners
                        }
                        total={
                          totalKnownAudience
                        }
                        detail="Listened to your podcasts but not your music"
                      />

                      <AudienceSegmentRow
                        label="Shared audience"
                        value={
                          analytics
                            .segments
                            .shared_listeners
                        }
                        total={
                          totalKnownAudience
                        }
                        detail="Engaged with both music and podcasts"
                      />
                    </div>
                  )}
                </section>

                <section className="content-panel">
                  <div className="creator-section-heading">
                    <div>
                      <p className="eyebrow">
                        LOYALTY
                      </p>

                      <h3>
                        Returning listeners
                      </h3>
                    </div>
                  </div>

                  <div className="creator-mini-stat-grid">
                    <div>
                      <span>
                        Returning music
                      </span>

                      <strong>
                        {analytics.segments
                          .returning_music_listeners
                          .toLocaleString()}
                      </strong>
                    </div>

                    <div>
                      <span>
                        Returning podcast
                      </span>

                      <strong>
                        {analytics.segments
                          .returning_podcast_listeners
                          .toLocaleString()}
                      </strong>
                    </div>
                  </div>

                  <div className="creator-empty-state">
                    <p className="eyebrow">
                      RETURNING LISTENER
                    </p>

                    <h4>
                      Repeat engagement
                    </h4>

                    <p className="creator-muted">
                      A returning listener has
                      generated at least two
                      qualifying plays on the
                      corresponding content
                      surface during the selected
                      period.
                    </p>
                  </div>
                </section>
              </div>

              <section className="content-panel">
                <div className="creator-section-heading">
                  <div>
                    <p className="eyebrow">
                      FOLLOWER CONTEXT
                    </p>

                    <h3>
                      Understanding this graph
                    </h3>
                  </div>
                </div>

                <p className="creator-muted">
                  SalemX currently stores active
                  follows and removes a follow
                  when someone unfollows.
                  Therefore, the current total
                  follower count is exact and
                  daily new-follow counts are
                  exact, but historical net
                  follower totals cannot yet be
                  reconstructed reliably. We do
                  not estimate or fabricate that
                  history.
                </p>
              </section>
            </>
          )}
      </section>
    </>
  )
}

export default CreatorAudiencePage
