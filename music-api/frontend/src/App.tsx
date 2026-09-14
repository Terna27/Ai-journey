import {
  Navigate,
  Route,
  Routes,
} from 'react-router-dom'

import ProtectedRoute from './components/auth/ProtectedRoute'
import AdminRoute from './components/auth/AdminRoute'
import AppLayout from './components/layout/AppLayout'

import AdminArtistsPage from './pages/admin/AdminArtistsPage'
import AdminAuditLogPage from './pages/admin/AdminAuditLogPage'
import AdminLivePage from './pages/admin/AdminLivePage'
import AdminMusicPage from './pages/admin/AdminMusicPage'
import AdminOverviewPage from './pages/admin/AdminOverviewPage'
import AdminPodcastsPage from './pages/admin/AdminPodcastsPage'
import AdminReportsPage from './pages/admin/AdminReportsPage'
import AdminUsersPage from './pages/admin/AdminUsersPage'

import CreatorAudiencePage from './pages/creator/CreatorAudiencePage'
import CreatorLivePage from './pages/creator/CreatorLivePage'
import CreatorMusicPage from './pages/creator/CreatorMusicPage'
import CreatorOverviewPage from './pages/creator/CreatorOverviewPage'
import CreatorPodcastsPage from './pages/creator/CreatorPodcastsPage'

import ArtistPage from './pages/ArtistPage'
import DiscoverPage from './pages/DiscoverPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import HomePage from './pages/HomePage'
import LikedMusicPage from './pages/LikedMusicPage'
import LiveRoomPage from './pages/LiveRoomPage'
import LoginPage from './pages/LoginPage'
import MyMusicPage from './pages/MyMusicPage'
import MyPodcastsPage from './pages/MyPodcastsPage'
import MyReleasesPage from './pages/MyReleasesPage'
import PlaylistDetailsPage from './pages/PlaylistDetailsPage'
import PodcastPage from './pages/PodcastPage'
import PodcastHistoryPage from './pages/PodcastHistoryPage'
import PodcastManagerPage from './pages/PodcastManagerPage'
import PodcastsPage from './pages/PodcastsPage'
import PlaylistsPage from './pages/PlaylistsPage'
import ProfilePage from './pages/ProfilePage'
import RegisterPage from './pages/RegisterPage'
import RecentlyPlayedPage from './pages/RecentlyPlayedPage'
import ReleaseManagerPage from './pages/ReleaseManagerPage'
import ReleasePage from './pages/ReleasePage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import SearchPage from './pages/SearchPage'
import UploadPage from './pages/UploadPage'
import VerifyEmailPage from './pages/VerifyEmailPage'

import './App.css'

function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route
          path="/"
          element={<HomePage />}
        />

        <Route
          path="/discover"
          element={<DiscoverPage />}
        />

        <Route
          path="/search"
          element={<SearchPage />}
        />

        <Route
          path="/podcasts"
          element={<PodcastsPage />}
        />

        <Route
          path="/podcasts/:slug"
          element={<PodcastPage />}
        />

        {/* Public live room: no account required. */}
        <Route
          path="/live/:id"
          element={<LiveRoomPage />}
        />

        <Route
          path="/artists/:id"
          element={<ArtistPage />}
        />

        <Route
          path="/releases/:id"
          element={<ReleasePage />}
        />

        <Route
          path="/login"
          element={<LoginPage />}
        />

        <Route
          path="/register"
          element={<RegisterPage />}
        />

        <Route
          path="/verify-email"
          element={<VerifyEmailPage />}
        />

        <Route
          path="/forgot-password"
          element={
            <ForgotPasswordPage />
          }
        />

        <Route
          path="/reset-password"
          element={
            <ResetPasswordPage />
          }
        />

        <Route element={<ProtectedRoute />}>
          <Route
            path="/profile"
            element={<ProfilePage />}
          />

          <Route
            path="/liked"
            element={<LikedMusicPage />}
          />

          <Route
            path="/playlists"
            element={<PlaylistsPage />}
          />

          <Route
            path="/playlists/:id"
            element={<PlaylistDetailsPage />}
          />

          <Route
            path="/recently-played"
            element={<RecentlyPlayedPage />}
          />

          <Route
            path="/podcast-history"
            element={<PodcastHistoryPage />}
          />

          <Route
            path="/my-podcasts"
            element={<MyPodcastsPage />}
          />

          <Route
            path="/my-podcasts/:id"
            element={<PodcastManagerPage />}
          />

        </Route>

        <Route
          element={
            <ProtectedRoute
              requireArtist
            />
          }
        >
          <Route
            path="/upload"
            element={<UploadPage />}
          />

          <Route
            path="/my-music"
            element={<MyMusicPage />}
          />

          <Route
            path="/my-releases"
            element={<MyReleasesPage />}
          />

          <Route
            path="/my-releases/:id"
            element={<ReleaseManagerPage />}
          />

          <Route
            path="/creator"
            element={<CreatorOverviewPage />}
          />

          <Route
            path="/creator/music"
            element={<CreatorMusicPage />}
          />

          <Route
            path="/creator/podcasts"
            element={<CreatorPodcastsPage />}
          />

          <Route
            path="/creator/live"
            element={<CreatorLivePage />}
          />

          <Route
            path="/creator/audience"
            element={<CreatorAudiencePage />}
          />
        </Route>

        {/* Admin surface: gated on the platform role here for UX,
            but every /api/v1/admin request re-checks it
            server-side. */}
        <Route element={<AdminRoute />}>
          <Route
            path="/admin"
            element={
              <AdminOverviewPage />
            }
          />

          <Route
            path="/admin/users"
            element={
              <AdminUsersPage />
            }
          />

          <Route
            path="/admin/artists"
            element={
              <AdminArtistsPage />
            }
          />

          <Route
            path="/admin/music"
            element={
              <AdminMusicPage />
            }
          />

          <Route
            path="/admin/podcasts"
            element={
              <AdminPodcastsPage />
            }
          />

          <Route
            path="/admin/live"
            element={
              <AdminLivePage />
            }
          />

          <Route
            path="/admin/reports"
            element={
              <AdminReportsPage />
            }
          />

          <Route
            path="/admin/audit-log"
            element={
              <AdminAuditLogPage />
            }
          />
        </Route>

        <Route
          path="*"
          element={
            <Navigate
              to="/"
              replace
            />
          }
        />
      </Route>
    </Routes>
  )
}

export default App