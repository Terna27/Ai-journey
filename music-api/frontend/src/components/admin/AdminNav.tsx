import {
  NavLink,
} from 'react-router-dom'

// AdminNav is the shared tab navigation for the /admin surface.
// Every admin page renders it under its topbar.
function AdminNav() {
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
    </nav>
  )
}

export default AdminNav
