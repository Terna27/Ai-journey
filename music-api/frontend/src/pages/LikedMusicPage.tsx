import { useLibrary } from '../context/LibraryContext'

import TrackRow from '../components/music/TrackRow'

function LikedMusicPage() {
  const {
    likedMusic,
    isLoadingLibrary,
    libraryError,
  } = useLibrary()

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            YOUR LIBRARY
          </p>

          <h2>Liked Songs</h2>
        </div>

        <span className="text-button">
          {likedMusic.length}{' '}
          {likedMusic.length === 1
            ? 'track'
            : 'tracks'}
        </span>
      </header>

      <section className="section">
        {isLoadingLibrary && (
          <section className="content-panel">
            <p>
              Loading your liked songs...
            </p>
          </section>
        )}

        {!isLoadingLibrary &&
          libraryError && (
            <section className="content-panel">
              <p>{libraryError}</p>
            </section>
          )}

        {!isLoadingLibrary &&
          !libraryError &&
          likedMusic.length === 0 && (
            <section className="content-panel">
              <h3>
                Your library is empty
              </h3>

              <p>
                Like songs you enjoy and
                they will appear here.
              </p>
            </section>
          )}

        {!isLoadingLibrary &&
          likedMusic.length > 0 && (
            <div className="library-list">
              {likedMusic.map((track) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  contextTracks={likedMusic}
                />
              ))}
            </div>
          )}
      </section>
    </>
  )
}

export default LikedMusicPage
