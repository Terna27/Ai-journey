import {
  useEffect,
  useState,
} from 'react'

import {
  Link,
} from 'react-router-dom'

import {
  getPlatformMoodMedia,
} from '../../lib/api'

function MoodFeatureSection() {
  const [
    videoURL,
    setVideoURL,
  ] =
    useState<string | null>(
      null,
    )

  const [
    videoFailed,
    setVideoFailed,
  ] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadMedia() {
      try {
        const result =
          await getPlatformMoodMedia()

        if (!cancelled) {
          setVideoURL(
            result.video_url,
          )

          setVideoFailed(false)
        }
      } catch {
        if (!cancelled) {
          setVideoURL(null)
        }
      }
    }

    void loadMedia()

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section
      className="section home-mood-section"
      aria-labelledby="home-mood-heading"
    >
      <div className="section-heading">
        <div>
          <p className="eyebrow">
            MOOD
          </p>

          <h3 id="home-mood-heading">
            Find music for how you feel
          </h3>
        </div>
      </div>

      <Link
        to="/moods"
        className="home-mood-feature"
      >
        <div
          className="home-mood-feature-fallback"
          aria-hidden="true"
        >
          <span className="home-mood-orb home-mood-orb-one" />
          <span className="home-mood-orb home-mood-orb-two" />
          <span className="home-mood-orb home-mood-orb-three" />
        </div>

        {videoURL &&
          !videoFailed && (
            <video
              key={videoURL}
              className="home-mood-video"
              src={videoURL}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              aria-hidden="true"
              onError={() =>
                setVideoFailed(
                  true,
                )
              }
            />
          )}

        <div
          className="home-mood-overlay"
          aria-hidden="true"
        />

        <div className="home-mood-content">
          <div className="home-mood-copy">
            <span className="home-mood-kicker">
              MUSIC FOR YOUR MOMENT
            </span>

            <h2>
              What&apos;s your mood?
            </h2>

            <p>
              Happy, heartbroken,
              focused, energetic,
              romantic, calm and more.
            </p>
          </div>

          <span className="home-mood-button">
            Choose a mood
            <span aria-hidden="true">
              →
            </span>
          </span>
        </div>
      </Link>
    </section>
  )
}

export default MoodFeatureSection
