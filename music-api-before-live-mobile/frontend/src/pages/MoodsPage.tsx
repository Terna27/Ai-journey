import {
  useEffect,
  useState,
} from 'react'

import {
  Link,
} from 'react-router-dom'

import {
  getMoods,
} from '../lib/api'

import type {
  Mood,
} from '../types/mood'

function MoodsPage() {
  const [
    moods,
    setMoods,
  ] = useState<Mood[]>([])

  const [
    loading,
    setLoading,
  ] = useState(true)

  const [
    error,
    setError,
  ] = useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError('')

      try {
        const result =
          await getMoods()

        if (!cancelled) {
          setMoods(
            result.moods ?? [],
          )
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load moods.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      <header className="page-header moods-page-header">
        <div>
          <p className="eyebrow">
            MOODS
          </p>

          <h1>
            Find music for how you feel
          </h1>

          <p>
            Pick a mood and discover
            songs that match the moment.
          </p>
        </div>
      </header>

      {loading && (
        <section className="content-panel">
          <p>
            Loading moods...
          </p>
        </section>
      )}

      {!loading && error && (
        <section className="content-panel">
          <p className="form-error">
            {error}
          </p>
        </section>
      )}

      {!loading &&
        !error &&
        moods.length === 0 && (
          <section className="content-panel">
            <p>
              No moods are available yet.
            </p>
          </section>
        )}

      {!loading &&
        !error &&
        moods.length > 0 && (
          <section className="moods-grid">
            {moods.map(
              (
                mood,
                index,
              ) => (
                <Link
                  key={mood.id}
                  to={`/moods/${encodeURIComponent(
                    mood.slug,
                  )}`}
                  className={`mood-discovery-card mood-discovery-card-${(
                    index %
                    6
                  ) + 1}`}
                >
                  <div className="mood-discovery-card-glow" />

                  <div className="mood-discovery-card-content">
                    <span className="mood-discovery-index">
                      {String(
                        index + 1,
                      ).padStart(
                        2,
                        '0',
                      )}
                    </span>

                    <div>
                      <h2>
                        {mood.name}
                      </h2>

                      {mood.description && (
                        <p>
                          {
                            mood.description
                          }
                        </p>
                      )}

                      <span className="mood-track-count">
                        {mood.track_count}{' '}
                        {mood.track_count ===
                        1
                          ? 'track'
                          : 'tracks'}
                      </span>
                    </div>

                    <span className="mood-card-arrow">
                      →
                    </span>
                  </div>
                </Link>
              ),
            )}
          </section>
        )}
    </>
  )
}

export default MoodsPage
