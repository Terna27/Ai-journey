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
  getAdminArtists,
  hideAdminArtist,
  restoreAdminArtist,
} from '../../lib/api'

import type {
  AdminArtistList,
  AdminManagedArtist,
} from '../../types/admin'

const VISIBILITY_OPTIONS = [
  'ALL',
  'VISIBLE',
  'HIDDEN',
]

function AdminArtistsPage() {
  const { token } = useAuth()

  const [list, setList] =
    useState<AdminArtistList | null>(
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
    pendingArtistID,
    setPendingArtistID,
  ] = useState<number | null>(null)

  const loadArtists = useCallback(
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
          await getAdminArtists(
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
            : 'Failed to load artists',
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
    void loadArtists(1)
  }, [loadArtists])

  async function handleHide(
    artist: AdminManagedArtist,
    reason: string,
  ) {
    if (!token) {
      return
    }

    try {
      setPendingArtistID(artist.id)

      await hideAdminArtist(
        token,
        artist.id,
        reason,
      )

      await loadArtists(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to hide artist',
      )
    } finally {
      setPendingArtistID(null)
    }
  }

  async function handleRestore(
    artist: AdminManagedArtist,
  ) {
    if (!token) {
      return
    }

    try {
      setPendingArtistID(artist.id)

      await restoreAdminArtist(
        token,
        artist.id,
      )

      await loadArtists(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to restore artist',
      )
    } finally {
      setPendingArtistID(null)
    }
  }

  const artists = list?.artists ?? []
  const total = list?.total ?? 0
  const limit = list?.limit ?? 20

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            ADMINISTRATION
          </p>

          <h2>Artists</h2>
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
            placeholder="Search by name or owner email..."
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
              Loading artists...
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
          artists.length === 0 && (
            <section className="content-panel">
              <h3>
                No artists found
              </h3>

              <p>
                Try a different search or filter.
              </p>
            </section>
          )}

        {!isLoading &&
          !error &&
          artists.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Artist</th>
                    <th>Owner</th>
                    <th>Account</th>
                    <th>Moderation</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {artists.map(
                    (artist) => (
                      <tr
                        key={
                          artist.id
                        }
                      >
                        <td>
                          <strong>
                            {
                              artist.name
                            }
                          </strong>

                          <span className="admin-subtext">
                            Artist #
                            {artist.id}
                          </span>
                        </td>

                        <td>
                          <span className="admin-subtext">
                            {
                              artist.owner_email
                            }
                          </span>
                        </td>

                        <td>
                          {artist.owner_is_suspended ? (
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
                          {artist.is_moderated ? (
                            <AdminBadge tone="danger">
                              HIDDEN
                            </AdminBadge>
                          ) : (
                            <AdminBadge tone="ok">
                              VISIBLE
                            </AdminBadge>
                          )}

                          {artist.is_moderated &&
                            artist.moderation_reason && (
                              <span className="admin-subtext">
                                {
                                  artist.moderation_reason
                                }
                              </span>
                            )}
                        </td>

                        <td className="admin-actions">
                          <ModerationActions
                            isModerated={
                              artist.is_moderated
                            }
                            isPending={
                              pendingArtistID ===
                              artist.id
                            }
                            onHide={(
                              reason,
                            ) =>
                              void handleHide(
                                artist,
                                reason,
                              )
                            }
                            onRestore={() =>
                              void handleRestore(
                                artist,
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
          artists.length > 0 && (
            <AdminPager
              page={page}
              limit={limit}
              total={total}
              onPageChange={(
                nextPage,
              ) =>
                void loadArtists(
                  nextPage,
                )
              }
            />
          )}
      </section>
    </>
  )
}

export default AdminArtistsPage
