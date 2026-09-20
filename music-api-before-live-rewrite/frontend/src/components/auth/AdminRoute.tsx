import {
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom'

import { useAuth } from '../../context/AuthContext'

// AdminRoute gates the /admin routes on the account's platform
// role. This is UX only — the backend re-checks the role on every
// /api/v1/admin request, so hiding this UI is not the security
// boundary.
function AdminRoute() {
  const {
    isAuthenticated,
    isAdmin,
    isLoadingIdentity,
  } = useAuth()

  const location = useLocation()

  if (isLoadingIdentity) {
    return (
      <section className="content-panel">
        <p>Loading your account...</p>
      </section>
    )
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: location.pathname,
          message:
            'Please log in to continue.',
        }}
      />
    )
  }

  if (!isAdmin) {
    return (
      <Navigate
        to="/profile"
        replace
        state={{
          message:
            'You do not have permission to access the admin dashboard.',
        }}
      />
    )
  }

  return <Outlet />
}

export default AdminRoute
