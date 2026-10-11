import {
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
  deleteAdminMusic,
  getAdminReleases,
  getAdminTracks,
  hideAdminRelease,
  hideAdminTrack,
  restoreAdminRelease,
  restoreAdminTrack,
} from '../../lib/api'

import type {
  AdminReleaseList,
  AdminReleaseSummary,
  AdminTrackList,
  AdminTrackSummary,
} from '../../types/admin'

const VISIBILITY_OPTIONS = [
  'ALL',
  'VISIBLE',
  'HIDDEN',
]

type MusicTab =
  | 'TRACKS'
  | 'RELEASES'

function AdminMusicPage() {
  const { token, isSuperAdmin } = useAuth()

  const [tab, setTab] =
    useState<MusicTab>('TRACKS')

  const [trackList, setTrackList] =
    useState<AdminTrackList | null>(
      null,
    )

  const [
    releaseList,
    setReleaseList,
  ] =
    useState<AdminReleaseList | null>(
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

  const [pendingID, setPendingID] =
    useState<string | null>(null)

  const loadTracks = useCallback(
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
          await getAdminTracks(
            token,
            {
              search,
              visibility,
              page: nextPage,
              limit: 20,
            },
          )

        setTrackList(response)
        setPage(nextPage)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load tracks',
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

  const loadReleases = useCallback(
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
          await getAdminReleases(
            token,
            {
              search,
              visibility,
              page: nextPage,
              limit: 20,
            },
          )

        setReleaseList(response)
        setPage(nextPage)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load releases',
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
    if (tab === 'TRACKS') {
      void loadTracks(1)
    } else {
      void loadReleases(1)
    }
  }, [
    tab,
    loadTracks,
    loadReleases,
  ])

  async function handleTrackAction(
    track: AdminTrackSummary,
    hide: boolean,
    reason: string,
  ) {
    if (!token) {
      return
    }

    try {
      setPendingID(
        `track:${track.id}`,
      )

      if (hide) {
        await hideAdminTrack(
          token,
          track.id,
          reason,
        )
      } else {
        await restoreAdminTrack(
          token,
          track.id,
        )
      }

      await loadTracks(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to moderate track',
      )
    } finally {
      setPendingID(null)
    }
  }

  async function handleDeleteTrack(track: AdminTrackSummary) {
    if (!token || !isSuperAdmin || pendingID !== null) return
    if (!window.confirm(`Permanently delete "${track.song_title}" by ${track.artist_name}? This cannot be undone.`)) return
    try {
      setPendingID(`track:${track.id}`)
      await deleteAdminMusic(token, track.id)
      await loadTracks(tracks.length === 1 && page > 1 ? page - 1 : page)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete song')
    } finally {
      setPendingID(null)
    }
  }

  async function handleReleaseAction(
    release: AdminReleaseSummary,
    hide: boolean,
    reason: string,
  ) {
    if (!token) {
      return
    }

    try {
      setPendingID(
        `release:${release.id}`,
      )

      if (hide) {
        await hideAdminRelease(
          token,
          release.id,
          reason,
        )
      } else {
        await restoreAdminRelease(
          token,
          release.id,
        )
      }

      await loadReleases(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to moderate release',
      )
    } finally {
      setPendingID(null)
    }
  }

  function renderModerationCell(
    isModerated: boolean,
    reason?: string | null,
  ) {
    return (
      <>
        {isModerated ? (
          <AdminBadge tone="danger">
            HIDDEN
          </AdminBadge>
        ) : (
          <AdminBadge tone="ok">
            VISIBLE
          </AdminBadge>
        )}

        {isModerated && reason && (
          <span className="admin-subtext">
            {reason}
          </span>
        )}
      </>
    )
  }

  const tracks =
    trackList?.tracks ?? []
  const releases =
    releaseList?.releases ?? []

  const total =
    tab === 'TRACKS'
      ? trackList?.total ?? 0
      : releaseList?.total ?? 0

  const limit =
    tab === 'TRACKS'
      ? trackList?.limit ?? 20
      : releaseList?.limit ?? 20

  const rows =
    tab === 'TRACKS'
      ? tracks.length
      : releases.length

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            ADMINISTRATION
          </p>

          <h2>Music</h2>
        </div>

        <span className="text-button">
          {total} total
        </span>
      </header>

      <AdminNav />

      <section className="section">
        <div className="admin-toolbar">
          <div
            className="admin-segmented"
            role="tablist"
            aria-label="Content type"
          >
            <button
              type="button"
              role="tab"
              aria-selected={
                tab === 'TRACKS'
              }
              className={
                tab === 'TRACKS'
                  ? 'admin-segment active'
                  : 'admin-segment'
              }
              onClick={() =>
                setTab('TRACKS')
              }
            >
              Tracks
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={
                tab === 'RELEASES'
              }
              className={
                tab === 'RELEASES'
                  ? 'admin-segment active'
                  : 'admin-segment'
              }
              onClick={() =>
                setTab('RELEASES')
              }
            >
              Releases
            </button>
          </div>

          <input
            type="search"
            className="admin-search"
            placeholder="Search by title or artist..."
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
              Loading music...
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
          rows === 0 && (
            <section className="content-panel">
              <h3>
                Nothing found
              </h3>

              <p>
                Try a different search or filter.
              </p>
            </section>
          )}

        {!isLoading &&
          !error &&
          tab === 'TRACKS' &&
          tracks.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Track</th>
                    <th>Artist</th>
                    <th>Genre</th>
                    <th>Moderation</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {tracks.map(
                    (track) => (
                      <tr
                        key={
                          track.id
                        }
                      >
                        <td>
                          <strong>
                            {
                              track.song_title
                            }
                          </strong>

                          <span className="admin-subtext">
                            Track #
                            {track.id}
                          </span>
                        </td>

                        <td>
                          {
                            track.artist_name
                          }
                        </td>

                        <td>
                          <span className="genre-pill">
                            {
                              track.genre
                            }
                          </span>
                        </td>

                        <td>
                          {renderModerationCell(
                            track.is_moderated,
                            track.moderation_reason,
                          )}
                        </td>

                        <td className="admin-actions">
                          {isSuperAdmin && (
                            <button type="button" className="release-delete-button"
                              disabled={pendingID !== null}
                              onClick={() => void handleDeleteTrack(track)}>
                              {pendingID === `track:${track.id}` ? 'Deleting…' : 'Delete song'}
                            </button>
                          )}

                          <ModerationActions
                            isModerated={
                              track.is_moderated
                            }
                            isPending={
                              pendingID ===
                              `track:${track.id}`
                            }
                            onHide={(
                              reason,
                            ) =>
                              void handleTrackAction(
                                track,
                                true,
                                reason,
                              )
                            }
                            onRestore={() =>
                              void handleTrackAction(
                                track,
                                false,
                                '',
                              )
                            }
                          />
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
          tab === 'RELEASES' &&
          releases.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Release</th>
                    <th>Artist</th>
                    <th>Type</th>
                    <th>Moderation</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {releases.map(
                    (release) => (
                      <tr
                        key={
                          release.id
                        }
                      >
                        <td>
                          <strong>
                            {
                              release.title
                            }
                          </strong>

                          <span className="admin-subtext">
                            Release #
                            {release.id}
                          </span>
                        </td>

                        <td>
                          {
                            release.artist_name
                          }
                        </td>

                        <td>
                          {
                            release.release_type
                          }
                        </td>

                        <td>
                          {renderModerationCell(
                            release.is_moderated,
                            release.moderation_reason,
                          )}
                        </td>

                        <td className="admin-actions">
                          <ModerationActions
                            isModerated={
                              release.is_moderated
                            }
                            isPending={
                              pendingID ===
                              `release:${release.id}`
                            }
                            onHide={(
                              reason,
                            ) =>
                              void handleReleaseAction(
                                release,
                                true,
                                reason,
                              )
                            }
                            onRestore={() =>
                              void handleReleaseAction(
                                release,
                                false,
                                '',
                              )
                            }
                          />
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
          rows > 0 && (
            <AdminPager
              page={page}
              limit={limit}
              total={total}
              onPageChange={(
                nextPage,
              ) => {
                if (
                  tab === 'TRACKS'
                ) {
                  void loadTracks(
                    nextPage,
                  )
                } else {
                  void loadReleases(
                    nextPage,
                  )
                }
              }}
            />
          )}
      </section>
    </>
  )
}

export default AdminMusicPage
