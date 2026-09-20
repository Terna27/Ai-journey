import { useEffect, useRef, useState } from "react";

import type { HomePromotion } from "../../types/adminPromotion";

type HomePromotionSpotlightProps = {
  promotion: HomePromotion;
  onActivate?: () => void | Promise<void>;
  onRequestAudiblePlayback?: () => void;
};

const labels: Record<HomePromotion["content_type"], string> = {
  MUSIC_AD: "MUSIC PROMOTION",
  PLATFORM_AD: "FEATURED PROMOTION",
  PODCAST_AD: "PODCAST PROMOTION",
  UPCOMING_PODCAST: "UPCOMING PODCAST",
  PODCAST: "PODCAST",
  LIVE_PODCAST: "LIVE PODCAST",
};

function HomePromotionSpotlight({
  promotion,
  onActivate,
  onRequestAudiblePlayback,
}: HomePromotionSpotlightProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setMuted(true);
    setVideoFailed(false);
  }, [promotion.id]);

  function toggleAudio() {
    const nextMuted = !muted;

    if (!nextMuted) {
      onRequestAudiblePlayback?.();
    }

    setMuted(nextMuted);

    if (!nextMuted) {
      void videoRef.current?.play();
    }
  }

  return (
    <section className="home-promotion-spotlight" aria-label={promotion.title}>
      {promotion.video_url && !videoFailed ? (
        <video
          ref={videoRef}
          className="home-promotion-media"
          src={promotion.video_url}
          poster={promotion.poster_url ?? undefined}
          autoPlay
          loop
          muted={muted}
          playsInline
          preload="metadata"
          onError={() => setVideoFailed(true)}
        />
      ) : promotion.poster_url ? (
        <img
          className="home-promotion-media"
          src={promotion.poster_url}
          alt=""
          loading="lazy"
        />
      ) : (
        <div className="home-promotion-fallback" aria-hidden="true" />
      )}

      <div className="home-promotion-overlay" aria-hidden="true" />

      {promotion.video_url && !videoFailed ? (
        <button
          type="button"
          className="home-promotion-audio"
          aria-label={muted ? "Unmute promotion" : "Mute promotion"}
          onClick={event => {
            event.stopPropagation();
            toggleAudio();
          }}
        >
          {muted ? "Muted" : "Sound on"}
        </button>
      ) : null}

      <div className="home-promotion-content">
        <span>{labels[promotion.content_type]}</span>

        <h2>{promotion.title}</h2>

        {promotion.subtitle ? <p>{promotion.subtitle}</p> : null}

        {promotion.cta_label && onActivate ? (
          <button
            type="button"
            className="home-promotion-cta"
            onClick={() => void onActivate()}
          >
            {promotion.cta_label}
            <span aria-hidden="true">›</span>
          </button>
        ) : null}
      </div>
    </section>
  );
}

export default HomePromotionSpotlight;
