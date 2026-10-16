import { useLayoutEffect, useRef, useState } from 'react'
import {
  NavLink,
} from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

// AdminNav is the shared tab navigation for the /admin surface.
// Every admin page renders it under its topbar.
function AdminNav() {
  const { isSuperAdmin } = useAuth()

  const [adminTheme, setAdminTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('salemx-super-admin-theme') === 'dark'
        ? 'dark'
        : 'light'
    } catch {
      return 'light'
    }
  })

  const themeNavRef = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    if (!isSuperAdmin) return

    const main = themeNavRef.current?.closest('main')
    if (!main) return

    const previous = main.getAttribute('data-admin-theme')
    main.setAttribute('data-admin-theme', adminTheme)

    try {
      localStorage.setItem('salemx-super-admin-theme', adminTheme)
    } catch {
      // Theme switching still works if browser storage is unavailable.
    }

    return () => {
      if (previous === null) {
        main.removeAttribute('data-admin-theme')
      } else {
        main.setAttribute('data-admin-theme', previous)
      }
    }
  }, [adminTheme, isSuperAdmin])


  const tabClass = ({
    isActive,
  }: {
    isActive: boolean
  }) =>
    isActive
      ? 'admin-tab active'
      : 'admin-tab'

  return (
    <nav
      ref={themeNavRef}
      className="admin-tabs"
      aria-label="Admin sections"
    >
      <NavLink
        to="/admin"
        end
        className={tabClass}
      >
        Overview
      </NavLink>

      <NavLink
        to="/admin/users"
        className={tabClass}
      >
        Users
      </NavLink>

      <NavLink
        to="/admin/artists"
        className={tabClass}
      >
        Artists
      </NavLink>

      <NavLink
        to="/admin/music"
        className={tabClass}
      >
        Music
      </NavLink>

      {isSuperAdmin && (
        <NavLink
          to="/admin/catalog"
          className={tabClass}
        >
          Catalog
        </NavLink>
      )}

      <NavLink
        to="/admin/podcasts"
        className={tabClass}
      >
        Podcasts
      </NavLink>

      <NavLink
        to="/admin/live"
        className={tabClass}
      >
        Live
      </NavLink>

      <NavLink
        to="/admin/reports"
        className={tabClass}
      >
        Reports
      </NavLink>

      <NavLink
        to="/admin/audit-log"
        className={tabClass}
      >
        Audit Log
      </NavLink>

      <NavLink
        to="/admin/advertising"
        className={tabClass}
      >
        Advertising
      </NavLink>

      {isSuperAdmin && (
        <NavLink
          to="/admin/promotions"
          className={tabClass}
        >
          Promotions
        </NavLink>
      )}

      {isSuperAdmin && (
        <NavLink
          to="/admin/settings/branding"
          className={tabClass}
        >
          Branding
        </NavLink>
      )}

      {isSuperAdmin && (
        <button
          type="button"
          className="admin-theme-toggle"
          aria-label={adminTheme === 'light'
            ? 'Switch to dark mode'
            : 'Switch to light mode'}
          title={adminTheme === 'light'
            ? 'Switch to dark mode'
            : 'Switch to light mode'}
          onClick={() => setAdminTheme(
            (theme) => theme === 'light' ? 'dark' : 'light'
          )}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {adminTheme === 'light' ? (
              <path d="M20.9 13.1A9 9 0 0 1 10.9 3.1a9 9 0 1 0 10 10Z" />
            ) : (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </>
            )}
          </svg>
        </button>
      )}
    </nav>
  )
}

export default AdminNav
