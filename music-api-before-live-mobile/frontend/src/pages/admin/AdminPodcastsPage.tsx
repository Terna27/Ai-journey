import {
  Fragment,
  useCallback,
  useEffect,
  useState,
} from 'react'

import AdminBadge from '../../components/admin/AdminBadge'
import AdminNav from '../../components/admin/AdminNav'
import AdminPager from '../../components/admin/AdminPager'
import ModerationActions from '../../components/admin/ModerationActions'

import { useAuth } from '../../context/AuthContext'

import {
  getAdminPodcast,
  getAdminPodcasts,
  hideAdminEpisode,
  hideAdminPodcast,
  restoreAdminEpisode,
  restoreAdminPodcast,
} from '../../lib/api'

import type {
  AdminManagedEpisode,
  AdminManagedPodcast,
  AdminPodcastDetail,
  AdminPodcastList,
} from '../../types/admin'

const VISIBILITY_OPTIONS = [
  'ALL',
  'VISIBLE',
  'HIDDEN',
]

function AdminPodcastsPage() {
  const { token } = useAuth()

  const [list, setList] =
    useState<AdminPodcastList | null>(
      null,
    )

  const [isLoading, setIsLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [search, setSearch] =
    useState('')

  const [
    visibility,
    setVisibility,
  ] = useState('ALL')

  const [page, setPage] = useState(1)

  const [
    pendingPodcastID,
    setPendingPodcastID,
  ] = useState<number | null>(
    null,
  )

  const [
    pendingEpisodeID,
    setPendingEpisodeID,
  ] = useState<number | null>(
    null,
  )

  const [
    expandedPodcastID,
    setExpandedPodcastID,
  ] = useState<number | null>(
    null,
  )

  const [detail, setDetail] =
    useState<AdminPodcastDetail | null>(
      null,
    )

  const [
    isDetailLoading,
    setIsDetailLoading,
  ] = useState(false)

  const [
    detailError,
    setDetailError,
  ] = useState('')

  const loadPodcasts = useCallback(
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
          await getAdminPodcasts(
            token,
            {
              search,
              visibility,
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
            : 'Failed to load podcasts',
        )
      } finally {
        setIsLoading(false)
      }
    },
    [
      token,
      search,
      visibility,
    ],
  )

  useEffect(() => {
    void loadPodcasts(1)
  }, [loadPodcasts])

  useEffect(() => {
    if (
      expandedPodcastID === null ||
      !token
    ) {
      setDetail(null)
      return
    }

    let cancelled = false
    const accessToken = token
    const podcastID = expandedPodcastID

    async function loadDetail() {
      try {
        setIsDetailLoading(true)
        setDetailError('')

        const response =
          await getAdminPodcast(
            accessToken,
            podcastID,
          )

        if (!cancelled) {
          setDetail(response)
        }
      } catch (err) {
        if (!cancelled) {
          setDetail(null)
          setDetailError(
            err instanceof Error
              ? err.message
              : 'Failed to load podcast',
          )
        }
      } finally {
        if (!cancelled) {
          setIsDetailLoading(false)
        }
      }
    }

    void loadDetail()

    return () => {
      cancelled = true
    }
  }, [
    token,
    expandedPodcastID,
  ])

  async function handlePodcastAction(
    podcast: AdminManagedPodcast,
    hide: boolean,
    reason: string,
  ) {
    if (!token) {
      return
    }

    try {
      setPendingPodcastID(
        podcast.id,
      )

      if (hide) {
        await hideAdminPodcast(
          token,
          podcast.id,
          reason,
        )
      } else {
        await restoreAdminPodcast(
          token,
          podcast.id,
        )
      }

      await loadPodcasts(page)

      if (
        expandedPodcastID ===
        podcast.id
      ) {
        setExpandedPodcastID(
          null,
        )
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to moderate podcast',
      )
    } finally {
      setPendingPodcastID(null)
    }
  }

  async function handleEpisodeAction(
    episode: AdminManagedEpisode,
    hide: boolean,
    reason: string,
  ) {
    if (
      !token ||
      expandedPodcastID === null
    ) {
      return
    }

    try {
      setPendingEpisodeID(
        episode.id,
      )

      if (hide) {
        await hideAdminEpisode(
          token,
          episode.id,
          reason,
        )
      } else {
        await restoreAdminEpisode(
          token,
          episode.id,
        )
      }

      const refreshed =
        await getAdminPodcast(
          token,
          expandedPodcastID,
        )

      setDetail(refreshed)
      await loadPodcasts(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to moderate episode',
      )
    } finally {
      setPendingEpisodeID(null)
    }
  }

  const podcasts =
    list?.podcasts ?? []
  const total = list?.total ?? 0
  const limit = list?.limit ?? 20

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            ADMINISTRATION
          </p>

          <h2>Podcasts</h2>
        </div>

        <span className="text-button">
          {total} total
        </span>
      </header>

      <AdminNav />

      <section className="section">
        <div className="admin-toolbar">
          <input
            type="search"
            className="admin-search"
            placeholder="Search by title or owner email..."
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
            aria-label="Filter by visibility"
            value={visibility}
            onChange={(
              event,
            ) =>
              setVisibility(
                event.target
                  .value,
              )
            }
          >
            {VISIBILITY_OPTIONS.map(
              (option) => (
                <option
                  key={option}
                  value={option}
                >
                  {option}
                </option>
              ),
            )}
          </select>
        </div>

        {isLoading && (
          <section className="content-panel">
            <p>
              Loading podcasts...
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
          podcasts.length === 0 && (
            <section className="content-panel">
              <h3>
                No podcasts found
              </h3>

              <p>
                Try a different search or filter.
              </p>
            </section>
          )}

        {!isLoading &&
          !error &&
          podcasts.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Podcast</th>
                    <th>Owner</th>
                    <th>Account</th>
                    <th>Moderation</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {podcasts.map(
                    (podcast) => (
                      <Fragment
                        key={
                          podcast.id
                        }
                      >
                        <tr
                          className={
                            expandedPodcastID ===
                              podcast.id
                              ? 'admin-row-selected'
                              : ''
                          }
                        >
                          <td>
                            <button
                              type="button"
                              className="admin-link"
                              onClick={() =>
                                setExpandedPodcastID(
                                  expandedPodcastID ===
                                    podcast.id
                                    ? null
                                    : podcast.id,
                                )
                              }
                            >
                              <strong>
                                {
                                  podcast.title
                                }
                              </strong>

                              <span className="admin-subtext">
                                Podcast #
                                {podcast.id} ·{' '}
                                {
                                  podcast.status
                                }
                              </span>
                            </button>
                          </td>

                          <td>
                            <span className="admin-subtext">
                              {
                                podcast.owner_email
                              }
                            </span>
                          </td>

                          <td>
                            {podcast.owner_is_suspended ? (
                              <AdminBadge tone="danger">
                                SUSPENDED
                              </AdminBadge>
                            ) : (
                              <AdminBadge tone="ok">
                                ACTIVE
                              </AdminBadge>
                            )}
                          </td>

                          <td>
                            {podcast.is_moderated ? (
                              <AdminBadge tone="danger">
                                HIDDEN
                              </AdminBadge>
                            ) : (
                              <AdminBadge tone="ok">
                                VISIBLE
                              </AdminBadge>
                            )}

                            {podcast.is_moderated &&
                              podcast.moderation_reason && (
                                <span className="admin-subtext">
                                  {
                                    podcast.moderation_reason
                                  }
                                </span>
                              )}
                          </td>

                          <td className="admin-actions">
                            <ModerationActions
                              isModerated={
                                podcast.is_moderated
                              }
                              isPending={
                                pendingPodcastID ===
                                podcast.id
                              }
                              onHide={(
                                reason,
                              ) =>
                                void handlePodcastAction(
                                  podcast,
                                  true,
                                  reason,
                                )
                              }
                              onRestore={() =>
                                void handlePodcastAction(
                                  podcast,
                                  false,
                                  '',
                                )
                              }
                            />
                          </td>
                        </tr>

                        {expandedPodcastID ===
                          podcast.id && (
                          <tr
                            key={`${podcast.id}-episodes`}
                            className="admin-detail-row"
                          >
                            <td
                              colSpan={
                                5
                              }
                            >
                              {isDetailLoading && (
                                <p>
                                  Loading episodes...
                                </p>
                              )}

                              {detailError && (
                                <p>
                                  {
                                    detailError
                                  }
                                </p>
                              )}

                              {!isDetailLoading &&
                                !detailError &&
                                detail &&
                                detail
                                  .episodes
                                  .length ===
                                  0 && (
                                  <p>
                                    No episodes yet.
                                  </p>
                                )}

                              {!isDetailLoading &&
                                !detailError &&
                                detail &&
                                detail
                                  .episodes
                                  .length >
                                  0 && (
                                  <ul className="admin-episode-list">
                                    {detail.episodes.map(
                                      (
                                        episode,
                                      ) => (
                                        <li
                                          key={
                                            episode.id
                                          }
                                          className="admin-episode"
                                        >
                                          <div className="admin-episode-info">
                                            <strong>
                                              {
                                                episode.title
                                              }
                                            </strong>

                                            <span className="admin-subtext">
                                              Episode #
                                              {
                                                episode.id
                                              }{' '}
                                              ·{' '}
                                              {
                                                episode.status
                                              }
                                            </span>
                                          </div>

                                          {episode.is_moderated ? (
                                            <AdminBadge tone="danger">
                                              HIDDEN
                                            </AdminBadge>
                                          ) : (
                                            <AdminBadge tone="ok">
                                              VISIBLE
                                            </AdminBadge>
                                          )}

                                          <ModerationActions
                                            isModerated={
                                              episode.is_moderated
                                            }
                                            isPending={
                                              pendingEpisodeID ===
                                              episode.id
                                            }
                                            onHide={(
                                              reason,
                                            ) =>
                                              void handleEpisodeAction(
                                                episode,
                                                true,
                                                reason,
                                              )
                                            }
                                            onRestore={() =>
                                              void handleEpisodeAction(
                                                episode,
                                                false,
                                                '',
                                              )
                                            }
                                          />
                                        </li>
                                      ),
                                    )}
                                  </ul>
                                )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}

        {!isLoading &&
          !error &&
          podcasts.length > 0 && (
            <AdminPager
              page={page}
              limit={limit}
              total={total}
              onPageChange={(
                nextPage,
              ) =>
                void loadPodcasts(
                  nextPage,
                )
              }
            />
          )}
      </section>
    </>
  )
}

export default AdminPodcastsPage
