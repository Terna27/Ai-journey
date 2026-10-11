import {
  NavLink,
} from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

// AdminNav is the shared tab navigation for the /admin surface.
// Every admin page renders it under its topbar.
function AdminNav() {
  const { isSuperAdmin } = useAuth()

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
    </nav>
  )
}

export default AdminNav
