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
  deleteAdminUser,
  getAdminUser,
  getAdminUsers,
  restoreAdminUser,
  setAdminUserRole,
  suspendAdminUser,
} from '../../lib/api'

import type {
  AdminUserDetail,
  AdminUserList,
  AdminUserSummary,
} from '../../types/admin'

const ROLE_OPTIONS = [
  'USER',
  'ADMIN',
  'SUPER_ADMIN',
]

const STATUS_OPTIONS = [
  '',
  'ACTIVE',
  'SUSPENDED',
]

function roleBadgeTone(
  role: string,
): 'ok' | 'warn' | 'neutral' {
  if (role === 'SUPER_ADMIN') {
    return 'warn'
  }

  if (role === 'ADMIN') {
    return 'ok'
  }

  return 'neutral'
}

function AdminUsersPage() {
  const {
    token,
    user: currentUser,
    isSuperAdmin,
    refreshIdentity,
  } = useAuth()

  const [list, setList] =
    useState<AdminUserList | null>(
      null,
    )

  const [isLoading, setIsLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [search, setSearch] =
    useState('')

  const [role, setRole] = useState('')

  const [status, setStatus] =
    useState('')

  const [page, setPage] = useState(1)

  const [
    pendingUserID,
    setPendingUserID,
  ] = useState<number | null>(null)

  const [
    selectedUserID,
    setSelectedUserID,
  ] = useState<number | null>(null)

  const [detail, setDetail] =
    useState<AdminUserDetail | null>(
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

  const loadUsers = useCallback(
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
          await getAdminUsers(
            token,
            {
              search,
              role,
              status,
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
            : 'Failed to load users',
        )
      } finally {
        setIsLoading(false)
      }
    },
    [
      token,
      search,
      role,
      status,
    ],
  )

  useEffect(() => {
    void loadUsers(1)
  }, [loadUsers])

  useEffect(() => {
    if (
      selectedUserID === null ||
      !token
    ) {
      setDetail(null)
      return
    }

    let cancelled = false
    const accessToken = token
    const userID = selectedUserID

    async function loadDetail() {
      try {
        setIsDetailLoading(true)
        setDetailError('')

        const response =
          await getAdminUser(
            accessToken,
            userID,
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
              : 'Failed to load user',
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
    selectedUserID,
  ])

  async function handleSuspend(
    target: AdminUserSummary,
  ) {
    if (!token || pendingUserID !== null) {
      return
    }

    const reason =
      window
        .prompt(
          `Reason for suspending ${target.email} (stored in the audit log):`,
        )
        ?.trim() ?? ''

    if (
      window.confirm(
        `Suspend ${target.email}? Their sessions stop working immediately.`,
      )
    ) {
      try {
        setPendingUserID(target.id)

        await suspendAdminUser(
          token,
          target.id,
          reason,
        )

        await loadUsers(page)

        if (selectedUserID === target.id) {
          setSelectedUserID(null)
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to suspend user',
        )
      } finally {
        setPendingUserID(null)
      }
    }
  }

  async function handleRestore(
    target: AdminUserSummary,
  ) {
    if (!token || pendingUserID !== null) {
      return
    }

    if (
      !window.confirm(
        `Restore ${target.email}?`,
      )
    ) {
      return
    }

    try {
      setPendingUserID(target.id)

      await restoreAdminUser(
        token,
        target.id,
      )

      await loadUsers(page)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to restore user',
      )
    } finally {
      setPendingUserID(null)
    }
  }

  async function handleRoleChange(
    target: AdminUserSummary,
    nextRole: string,
  ) {
    if (!token || pendingUserID !== null) {
      return
    }

    if (nextRole === target.platform_role) {
      return
    }

    if (
      !window.confirm(
        `Change ${target.email} from ${target.platform_role} to ${nextRole}?`,
      )
    ) {
      // Re-render with the existing role by reloading.
      await loadUsers(page)
      return
    }

    try {
      setPendingUserID(target.id)

      await setAdminUserRole(
        token,
        target.id,
        nextRole,
      )

      await loadUsers(page)

      // Role changes can affect our own account (never: admins
      // cannot change their own role) but refresh identity to be
      // safe when the list contains us.
      if (
        currentUser &&
        target.id === currentUser.id
      ) {
        await refreshIdentity()
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to change role',
      )
    } finally {
      setPendingUserID(null)
    }
  }

  async function handleDelete(
    target: { id: number; email: string; name: string },
  ) {
    if (!token || pendingUserID !== null) {
      return
    }

    const reason =
      window
        .prompt(
          `Reason for permanently deleting ${target.email} (stored in the audit log):`,
        )
        ?.trim() ?? ''

    if (
      !window.confirm(
        `Are you sure you want to PERMANENTLY delete ${target.email} (${target.name})?\n\nThis will remove their account and all associated personal data. This action CANNOT be undone.`,
      )
    ) {
      return
    }

    try {
      setPendingUserID(target.id)

      await deleteAdminUser(
        token,
        target.id,
        reason,
      )

      await loadUsers(page)

      if (selectedUserID === target.id) {
        setSelectedUserID(null)
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to delete user',
      )
    } finally {
      setPendingUserID(null)
    }
  }

  const users = list?.users ?? []
  const total = list?.total ?? 0
  const limit = list?.limit ?? 20

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            ADMINISTRATION
          </p>

          <h2>Users</h2>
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
            placeholder="Search by name or email..."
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
            aria-label="Filter by role"
            value={role}
            onChange={(
              event,
            ) =>
              setRole(
                event.target
                  .value,
              )
            }
          >
            <option value="">
              All roles
            </option>

            {ROLE_OPTIONS.map(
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
                    option || 'ALL'
                  }
                  value={option}
                >
                  {option ||
                    'All statuses'}
                </option>
              ),
            )}
          </select>
        </div>

        {isLoading && (
          <section className="content-panel">
            <p>Loading users...</p>
          </section>
        )}

        {!isLoading && error && (
          <section className="content-panel">
            <p>{error}</p>
          </section>
        )}

        {!isLoading &&
          !error &&
          users.length === 0 && (
            <section className="content-panel">
              <h3>No users found</h3>

              <p>
                Try a different search or filter.
              </p>
            </section>
          )}

        {!isLoading &&
          !error &&
          users.length > 0 && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Artist</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {users.map(
                    (target) => {
                      const isPending =
                        pendingUserID ===
                        target.id

                      const isSelf =
                        Boolean(
                          currentUser &&
                            target.id ===
                              currentUser.id,
                        )

                      return (
                        <tr
                          key={target.id}
                          className={
                            selectedUserID ===
                              target.id
                              ? 'admin-row-selected'
                              : ''
                          }
                        >
                            <td>
                              <button
                                type="button"
                                className="admin-link"
                                onClick={() =>
                                  setSelectedUserID(
                                    selectedUserID ===
                                      target.id
                                      ? null
                                      : target.id,
                                  )
                                }
                              >
                                <strong>
                                  {
                                    target.name
                                  }
                                </strong>

                                <span className="admin-subtext">
                                  {
                                    target.email
                                  }
                                </span>
                              </button>
                            </td>

                            <td>
                              <AdminBadge
                                tone={roleBadgeTone(
                                  target
                                    .platform_role,
                                )}
                              >
                                {
                                  target.platform_role
                                }
                              </AdminBadge>
                            </td>

                            <td>
                              {target.is_suspended ? (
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
                              {target.has_artist_profile ? (
                                'Yes'
                              ) : (
                                'No'
                              )}
                            </td>

                            <td className="admin-actions">
                              {target.is_suspended ? (
                                <button
                                  type="button"
                                  className="admin-button"
                                  disabled={
                                    isPending ||
                                    isSelf
                                  }
                                  onClick={() =>
                                    void handleRestore(
                                      target,
                                    )
                                  }
                                >
                                  {isPending
                                    ? '...'
                                    : 'Restore'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="admin-button is-danger"
                                  disabled={
                                    isPending ||
                                    isSelf
                                  }
                                  onClick={() =>
                                    void handleSuspend(
                                      target,
                                    )
                                  }
                                >
                                  {isPending
                                    ? '...'
                                    : 'Suspend'}
                                </button>
                              )}

                              {isSuperAdmin && (
                                <select
                                  className="admin-select"
                                  aria-label={`Change role for ${target.email}`}
                                  value={
                                    target.platform_role
                                  }
                                  disabled={
                                    isPending ||
                                    isSelf
                                  }
                                  onChange={(
                                    event,
                                  ) =>
                                    void handleRoleChange(
                                      target,
                                      event
                                        .target
                                        .value,
                                    )
                                  }
                                >
                                  {ROLE_OPTIONS.map(
                                    (
                                      option,
                                    ) => (
                                      <option
                                        key={
                                          option
                                        }
                                        value={
                                          option
                                        }
                                      >
                                        {
                                          option
                                        }
                                      </option>
                                    ),
                                  )}
                                </select>
                              )}

                              {isSuperAdmin && !isSelf && (
                                <button
                                  type="button"
                                  className="admin-button is-danger"
                                  disabled={
                                    isPending ||
                                    isSelf
                                  }
                                  onClick={() =>
                                    void handleDelete(
                                      target,
                                    )
                                  }
                                  title={`Permanently delete ${target.email}`}
                                >
                                  {isPending
                                    ? '...'
                                    : 'Delete'}
                                </button>
                              )}
                            </td>
                          </tr>
                      )
                    },
                  )}
                </tbody>
              </table>
            </div>
          )}

        {!isLoading &&
          !error &&
          users.length > 0 && (
            <AdminPager
              page={page}
              limit={limit}
              total={total}
              onPageChange={(
                nextPage,
              ) =>
                void loadUsers(
                  nextPage,
                )
              }
            />
          )}

        {selectedUserID !== null && (
          <section className="content-panel admin-detail-panel">
            <h3>
              User #{selectedUserID}
            </h3>

            {isDetailLoading && (
              <p>
                Loading account details...
              </p>
            )}

            {detailError && (
              <p>{detailError}</p>
            )}

            {!isDetailLoading &&
              !detailError &&
              detail && (
                <>
                  <dl className="admin-detail-grid">
                    <div>
                      <dt>Name</dt>
                      <dd>
                        {detail.name}
                      </dd>
                    </div>

                    <div>
                      <dt>Email</dt>
                      <dd>
                        {detail.email}
                      </dd>
                    </div>

                    <div>
                      <dt>
                        Email verified
                      </dt>
                      <dd>
                        {detail.email_verified
                          ? 'Yes'
                          : 'No'}
                      </dd>
                    </div>

                    <div>
                      <dt>
                        Artist profile
                      </dt>
                      <dd>
                        {detail.user_id
                          ? 'Yes'
                          : 'No'}
                      </dd>
                    </div>
                  </dl>

                  <h4>
                    Owned content
                  </h4>

                  <dl className="admin-detail-grid">
                    <div>
                      <dt>
                        Tracks
                      </dt>
                      <dd>
                        {detail
                          .content_counts
                          .tracks}
                      </dd>
                    </div>

                    <div>
                      <dt>
                        Releases
                      </dt>
                      <dd>
                        {detail
                          .content_counts
                          .releases}
                      </dd>
                    </div>

                    <div>
                      <dt>
                        Podcasts
                      </dt>
                      <dd>
                        {detail
                          .content_counts
                          .podcasts}
                      </dd>
                    </div>

                    <div>
                      <dt>
                        Episodes
                      </dt>
                      <dd>
                        {detail
                          .content_counts
                          .episodes}
                      </dd>
                    </div>
                  </dl>

                  {detail.suspended_at && (
                    <p className="admin-subtext">
                      Suspended{' '}
                      {new Date(
                        detail.suspended_at,
                      ).toLocaleString()}
                      {detail.suspended_reason &&
                        ` — ${detail.suspended_reason}`}
                    </p>
                  )}

                  {isSuperAdmin && currentUser?.id !== detail.id && (
                    <div
                      className="admin-actions"
                      style={{
                        marginTop: '1.5rem',
                        paddingTop: '1rem',
                        borderTop:
                          '1px solid var(--border-color, #222)',
                      }}
                    >
                      <button
                        type="button"
                        className="admin-button is-danger"
                        disabled={
                          pendingUserID !== null
                        }
                        onClick={() =>
                          void handleDelete({
                            id: detail.id,
                            email: detail.email,
                            name: detail.name,
                          })
                        }
                      >
                        {pendingUserID ===
                        detail.id
                          ? '...'
                          : 'Delete User Permanently'}
                      </button>
                    </div>
                  )}
                </>
              )}
          </section>
        )}
      </section>
    </>
  )
}

export default AdminUsersPage
