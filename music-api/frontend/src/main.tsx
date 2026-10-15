import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { LibraryProvider } from './context/LibraryContext'

import App from './App.tsx'
import { AuthProvider } from './context/AuthContext'
import { PlayerProvider } from './context/PlayerContext'
import { PlatformSettingsProvider } from './context/PlatformSettingsContext'
import { PlaylistProvider } from './context/PlaylistContext'
import { AdvertiserProvider } from './context/AdvertiserContext'
import './index.css'
import './App.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <PlatformSettingsProvider>
        <AuthProvider>
          <AdvertiserProvider>
            <LibraryProvider>
              <PlaylistProvider>
                <PlayerProvider>
                  <App />
                </PlayerProvider>
              </PlaylistProvider>
            </LibraryProvider>
          </AdvertiserProvider>
        </AuthProvider>
      </PlatformSettingsProvider>
    </BrowserRouter>
  </StrictMode>,
)