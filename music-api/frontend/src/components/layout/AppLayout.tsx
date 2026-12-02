import type { ReactNode } from 'react'
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom'

import { useAuth } from '../../context/AuthContext'
import { usePlatformSettings } from '../../context/PlatformSettingsContext'
import { APP_DOWNLOAD_URL } from '../../lib/api'
import MusicPlayer from '../player/MusicPlayer'

function SidebarGroup({
  title,
  active,
  children,
}: {
  title: string
  active: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(active)

  useEffect(() => {
    if (active) {
      setOpen(true)
    }
  }, [active])

  return (
    <details className="compact-nav-group" open={open}>
      <summary
        aria-expanded={open}
        onClick={(event) => {
          event.preventDefault()
          setOpen((value) => !value)
        }}
      >
        <span>{title}</span>
        <svg
          className="compact-group-chevron"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="m9 5 7 7-7 7" />
        </svg>
      </summary>

      <div className="compact-group-links">
        {children}
      </div>
    </details>
  )
}

function AppLayout() {
  const location = useLocation()
  const navigate = useNavigate()

  const [isMobileMenuOpen, setIsMobileMenuOpen] =
    useState(false)

  const mobileMenuRef =
    useRef<HTMLDivElement | null>(null)

  const {
    isAuthenticated,
    isArtist,
    isAdmin,
  } = useAuth()

  const {
    platformName,
    logoURL,
  } = usePlatformSettings()

  useEffect(() => {
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant',
    })
  }, [location.pathname])

  const navClass = ({
    isActive,
  }: {
    isActive: boolean
  }) =>
    isActive
      ? 'nav-link active'
      : 'nav-link'

  useEffect(() => {
    function handlePointerDown(
      event: PointerEvent,
    ) {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(
          event.target as Node,
        )
      ) {
        setIsMobileMenuOpen(false)
      }
    }

    function handleKeyDown(
      event: KeyboardEvent,
    ) {
      if (event.key === 'Escape') {
        setIsMobileMenuOpen(false)
      }
    }

    document.addEventListener(
      'pointerdown',
      handlePointerDown,
    )

    document.addEventListener(
      'keydown',
      handleKeyDown,
    )

    return () => {
      document.removeEventListener(
        'pointerdown',
        handlePointerDown,
      )

      document.removeEventListener(
        'keydown',
        handleKeyDown,
      )
    }
  }, [])

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink
          to="/"
          className="brand"
        >
          <span
            className={
              logoURL
                ? 'brand-mark has-logo'
                : 'brand-mark brand-mark-fallback'
            }
            aria-hidden="true"
          >
            {logoURL ? (
              <img
                src={logoURL}
                alt=""
                className="brand-logo"
                style={{ width: '100%', height: '100%', maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <span className="brand-fallback-letter">
                {platformName
                  .trim()
                  .charAt(0)
                  .toUpperCase() || 'S'}
              </span>
            )}
          </span>

          <span className="brand-name">
            {platformName}
          </span>
        </NavLink>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="compact-primary-links">
            <NavLink
            to="/"
            end
            className={navClass}
          >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 10 9-7 9 7M5 9v11h14V9M9 20v-6h6v6"/></svg>
<span className="compact-nav-label">Home</span>
</NavLink>
<NavLink
            to="/discover"
            className={navClass}
          >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m16 8-3 5-5 3 3-5 5-3Z"/></svg>
<span className="compact-nav-label">Discover</span>
</NavLink>
<NavLink
            to="/search"
            className={navClass}
          >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
<span className="compact-nav-label">Search</span>
</NavLink>
<NavLink
            to="/podcasts"
            className={navClass}
          >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg>
<span className="compact-nav-label">Podcasts</span>
</NavLink>
<NavLink
            to="/advertise"
            className={navClass}
          >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
<span className="compact-nav-label">Advertise</span>
</NavLink>
          </div>

          {isAuthenticated && (
            <SidebarGroup
              title="Your Library"
              active={[
                '/liked', '/recently-played', '/podcast-history',
                '/playlists', '/my-podcasts',
              ].some((route) =>
                location.pathname === route ||
                location.pathname.startsWith(route + '/'),
              )}
            >
              <NavLink
                to="/liked"
                className={navClass}
              >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg>
<span className="compact-nav-label">Liked Songs</span>
</NavLink>
<NavLink
                to="/recently-played"
                className={navClass}
              >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
<span className="compact-nav-label">Recently Played</span>
</NavLink>
<NavLink
                to="/podcast-history"
                className={navClass}
              >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11a9 9 0 1 1 3 8M3 4v7h7M12 7v5l3 2"/></svg>
<span className="compact-nav-label">Podcast History</span>
</NavLink>
<NavLink
                to="/playlists"
                className={navClass}
              >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16M4 10h16M4 15h8M17 14v7M14 18h6"/></svg>
<span className="compact-nav-label">Playlists</span>
</NavLink>
<NavLink to="/listening-parties" className={navClass}><span className="compact-nav-label">Listening Parties</span></NavLink>
<NavLink
                to="/my-podcasts"
                className={navClass}
              >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/></svg>
<span className="compact-nav-label">My Podcasts</span>
</NavLink>
            </SidebarGroup>
          )}

          {isArtist && (
            <SidebarGroup
              title="Artist Tools"
              active={['/creator', '/my-music', '/upload'].some((route) =>
                location.pathname === route ||
                location.pathname.startsWith(route + '/'),
              )}
            >
              {isAuthenticated && (
                <NavLink
                  to="/creator"
                  className={navClass}
                >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
<span className="compact-nav-label">Creator Dashboard</span>
</NavLink>
              )}
              <NavLink
                to="/my-music"
                className={navClass}
              >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="3"/><ellipse cx="17" cy="16" rx="3" ry="3"/></svg>
<span className="compact-nav-label">My Music</span>
</NavLink>
              <NavLink
                to="/upload"
                className={navClass}
              >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/></svg>
<span className="compact-nav-label">Upload</span>
</NavLink>
            </SidebarGroup>
          )}

          {isAdmin && (
            <div className="compact-admin-links">
              <NavLink
              to="/admin"
              className={navClass}
            >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/></svg>
<span className="compact-nav-label">Admin</span>
</NavLink>
            </div>
          )}

          {isAuthenticated && (
            <div className="compact-admin-links">
              <NavLink
                to="/advertiser/dashboard"
                className={navClass}
              >
                <svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
                <span className="compact-nav-label">Advertiser Portal</span>
              </NavLink>
            </div>
          )}

          <div className="compact-download">
            <a
            href={APP_DOWNLOAD_URL}
            download="salemx-mobile-v1.0.3-arm64-release.apk"
            className="nav-link download-sidebar-link"
            title="Download Salem-X Mobile v1.0.3 (arm64, 30.11 MB)"
          >
<svg className="compact-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></svg>
<span className="compact-nav-label">Salem-X Mobile</span>
</a>
          </div>
        </nav>

        {isAuthenticated && (
          <div className="sidebar-footer">
            <NavLink
              to="/profile"
              className={navClass}
            >
              Profile
            </NavLink>
          </div>
        )}
      </aside>

      <header className="mobile-app-header">
        <button
          type="button"
          className="mobile-back-button"
          aria-label="Go back"
          onClick={() => navigate(-1)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>

        <div
          className="mobile-more-menu"
          ref={mobileMenuRef}
        >
          <button
            type="button"
            className="mobile-more-button"
            aria-label="Open creator menu"
            aria-expanded={isMobileMenuOpen}
            onClick={() =>
              setIsMobileMenuOpen(
                (open) => !open,
              )
            }
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle cx="12" cy="5" r="1.7" />
              <circle cx="12" cy="12" r="1.7" />
              <circle cx="12" cy="19" r="1.7" />
            </svg>
          </button>

          {isMobileMenuOpen && (
            <div
              className="mobile-more-popover"
              role="menu"
            >
              {isArtist ? (
                <>
                  <NavLink
                    to="/my-podcasts"
                    className="mobile-more-item"
                    role="menuitem"
                    onClick={() =>
                      setIsMobileMenuOpen(false)
                    }
                  >
                    <span className="mobile-more-item-icon">
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <circle
                          cx="12"
                          cy="12"
                          r="2.5"
                        />

                        <path d="M7.8 7.8a6 6 0 0 0 0 8.4" />
                        <path d="M16.2 7.8a6 6 0 0 1 0 8.4" />
                        <path d="M4.8 4.8a10 10 0 0 0 0 14.4" />
                        <path d="M19.2 4.8a10 10 0 0 1 0 14.4" />
                      </svg>
                    </span>

                    <span>
                      <strong>Go Live</strong>
                      <small>
                        Start a live audio broadcast
                      </small>
                    </span>
                  </NavLink>

                  <NavLink
                    to="/creator"
                    className="mobile-more-item"
                    role="menuitem"
                    onClick={() =>
                      setIsMobileMenuOpen(false)
                    }
                  >
                    <span className="mobile-more-item-icon">
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <rect
                          x="4"
                          y="4"
                          width="6"
                          height="6"
                          rx="1"
                        />

                        <rect
                          x="14"
                          y="4"
                          width="6"
                          height="6"
                          rx="1"
                        />

                        <rect
                          x="4"
                          y="14"
                          width="6"
                          height="6"
                          rx="1"
                        />

                        <rect
                          x="14"
                          y="14"
                          width="6"
                          height="6"
                          rx="1"
                        />
                      </svg>
                    </span>

                    <span>
                      <strong>
                        Creator Dashboard
                      </strong>

                      <small>
                        Manage your creator account
                      </small>
                    </span>
                  </NavLink>
                </>
              ) : isAuthenticated ? (
                <div className="mobile-more-message">
                  Creator tools become available
                  after creator onboarding.
                </div>
              ) : (
                <NavLink
                  to="/login"
                  className="mobile-more-item"
                  role="menuitem"
                  onClick={() =>
                    setIsMobileMenuOpen(false)
                  }
                >
                  <span>
                    <strong>Sign in</strong>

                    <small>
                      Access your creator tools
                    </small>
                  </span>
                </NavLink>
              )}

              <NavLink
                to="/advertise"
                className="mobile-more-item"
                role="menuitem"
                onClick={() =>
                  setIsMobileMenuOpen(false)
                }
              >
                <span className="mobile-more-item-icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                  </svg>
                </span>
                <span>
                  <strong>Salemx Ads</strong>
                  <small>
                    Promote music & video reels
                  </small>
                </span>
              </NavLink>
            </div>
          )}
        </div>

        <NavLink
          to="/"
          className="mobile-header-brand"
          aria-label={`${platformName} home`}
        >
          <span
            className={
              logoURL
                ? 'mobile-header-logo has-logo'
                : 'mobile-header-logo'
            }
          >
            {logoURL ? (
              <img
                src={logoURL}
                alt=""
                style={{ width: '100%', height: '100%', maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }}
              />
            ) : (
              platformName
                .trim()
                .charAt(0)
                .toUpperCase() || 'S'
            )}
          </span>

          <strong>{platformName}</strong>
        </NavLink>

        <NavLink
          to={
            isAuthenticated
              ? '/profile'
              : '/login'
          }
          className="mobile-profile-button"
          aria-label={
            isAuthenticated
              ? 'Open profile'
              : 'Sign in'
          }
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="8"
              r="3.5"
            />

            <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
          </svg>
        </NavLink>
      </header>

      <main className="main-content">
        <Outlet />
      </main>

      <MusicPlayer />

      <nav
        className="mobile-nav"
        aria-label="Primary mobile navigation"
      >
        <NavLink
          to="/"
          end
          className={navClass}
        >
          <span className="mobile-nav-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m3 10 9-7 9 7" />
              <path d="M5 9v11h14V9" />
              <path d="M9 20v-6h6v6" />
            </svg>
          </span>

          <span>Home</span>
        </NavLink>

        <NavLink
          to={
            isAuthenticated
              ? "/library"
              : "/login"
          }
          className={navClass}
        >
          <span className="mobile-nav-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 4v16" />
              <path d="M10 4v16" />
              <path d="M15 6v14" />
              <path d="m15 6 4-1 2 14-4 1-2-14Z" />
            </svg>
          </span>

          <span>Library</span>
        </NavLink>

        <NavLink
          to="/search"
          className={navClass}
        >
          <span className="mobile-nav-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
          </span>

          <span>Search</span>
        </NavLink>

        <NavLink
          to={
            isAuthenticated
              ? "/playlists"
              : "/login"
          }
          className={navClass}
        >
          <span className="mobile-nav-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 8v8M8 12h8" />
            </svg>
          </span>

          <span>Create</span>
        </NavLink>
      </nav>
    </div>
  )
}

export default AppLayout
