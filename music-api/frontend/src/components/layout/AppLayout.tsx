import {
  NavLink,
  Outlet,
} from 'react-router-dom'

import { useAuth } from '../../context/AuthContext'
import { usePlatformSettings } from '../../context/PlatformSettingsContext'
import MusicPlayer from '../player/MusicPlayer'

function AppLayout() {
  const {
    isAuthenticated,
    isArtist,
    isAdmin,
  } = useAuth()

  const {
    platformName,
    logoURL,
  } = usePlatformSettings()

  const navClass = ({
    isActive,
  }: {
    isActive: boolean
  }) =>
    isActive
      ? 'nav-link active'
      : 'nav-link'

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