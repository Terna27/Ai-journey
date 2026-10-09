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

        <nav className="sidebar-nav">
          <NavLink
            to="/"
            end
            className={navClass}
          >
            Home
          </NavLink>

          <NavLink
            to="/discover"
            className={navClass}
          >
            Discover
          </NavLink>

          <NavLink
            to="/search"
            className={navClass}
          >
            Search
          </NavLink>

          <NavLink
            to="/podcasts"
            className={navClass}
          >
            Podcasts
          </NavLink>

          {isAuthenticated && (
            <>
              <NavLink
                to="/liked"
                className={navClass}
              >
                Liked Songs
              </NavLink>

              <NavLink
                to="/recently-played"
                className={navClass}
              >
                Recently Played
              </NavLink>

              <NavLink
                to="/podcast-history"
                className={navClass}
              >
                Podcast History
              </NavLink>

              <NavLink
                to="/playlists"
                className={navClass}
              >
                Playlists
              </NavLink>

              <NavLink
                to="/my-podcasts"
                className={navClass}
              >
                My Podcasts
              </NavLink>

              {isArtist && (
                <NavLink
                  to="/creator"
                  className={navClass}
                >
                  Creator Dashboard
                </NavLink>
              )}
            </>
          )}

          {isArtist && (
            <>
              <NavLink
                to="/my-music"
                className={navClass}
              >
                My Music
              </NavLink>

              <NavLink
                to="/upload"
                className={navClass}
              >
                Upload
              </NavLink>
            </>
          )}

          {isAdmin && (
            <NavLink
              to="/admin"
              className={navClass}
            >
              Admin
            </NavLink>
          )}

          <a
            href={APP_DOWNLOAD_URL}
            download="salemx-mobile.apk"
            className="nav-link download-sidebar-link"
            title="Download Salem-X Mobile (salemx-mobile Android App)"
          >
            Salem-X Mobile
          </a>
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