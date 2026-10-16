import React, { useEffect, useRef } from 'react';
import type { AdDeliveryItem } from '../../types/ads';
import { recordAdEvent } from '../../lib/adsApi';

interface MusicFeedAdBannerProps {
  ad: AdDeliveryItem | null;
  className?: string;
  sessionId?: string;
}

export const MusicFeedAdBanner: React.FC<MusicFeedAdBannerProps> = ({
  ad,
  className = '',
  sessionId = 'web_banner_session',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const hasRecordedImpression = useRef(false);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Guarantee: Music feed banner strictly renders only image media types.
  // Video creatives (like Campaign 3) must never be stretched into an image banner.
  if (!ad || ad.media_type !== 'image' || !ad.media_url) {
    return null;
  }

  useEffect(() => {
    if (hasRecordedImpression.current) return;

    const element = containerRef.current;
    if (!element) return;

    // Use IntersectionObserver to ensure ad meets the >= 50% visibility threshold for >= 1000ms
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          // Started intersecting at >= 50%
          if (!dwellTimerRef.current && !hasRecordedImpression.current) {
            dwellTimerRef.current = setTimeout(() => {
              if (hasRecordedImpression.current) return;
              hasRecordedImpression.current = true;

              const idempotencyKey = `imp_web_${ad.campaign_id}_${ad.creative_id}_${Date.now()}`;
              void recordAdEvent({
                campaign_id: ad.campaign_id,
                creative_id: ad.creative_id,
                placement: ad.placement || 'music_feed_banner',
                placement_id: ad.placement_id,
                event_type: 'impression',
                idempotency_key: idempotencyKey,
                session_id: sessionId,
                visibility_percentage: Math.round(entry.intersectionRatio * 100),
                duration_ms: 1000,
              }).catch(() => {});
            }, 1000);
          }
        } else {
          // Visibility dropped below 50% before 1000ms: cancel dwell timer
          if (dwellTimerRef.current) {
            clearTimeout(dwellTimerRef.current);
            dwellTimerRef.current = null;
          }
        }
      },
      {
        threshold: [0.5],
      },
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
      if (dwellTimerRef.current) {
        clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }
    };
  }, [ad, sessionId]);

  const handleCtaClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!ad.destination_url) return;

    const dest = ad.destination_url.trim();
    if (!/^https?:\/\//i.test(dest)) return;

    const clickIdempotencyKey = `click_web_${ad.campaign_id}_${ad.creative_id}_${Date.now()}`;
    void recordAdEvent({
      campaign_id: ad.campaign_id,
      creative_id: ad.creative_id,
      placement: ad.placement || 'music_feed_banner',
      placement_id: ad.placement_id,
      event_type: 'click',
      idempotency_key: clickIdempotencyKey,
      session_id: sessionId,
      metadata: { destination_url: dest },
    }).catch(() => {});

    window.open(dest, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      ref={containerRef}
      className={`my-8 relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-purple-900/20 via-zinc-900/40 to-indigo-900/20 p-4 transition-all hover:border-purple-500/30 ${className}`}
      data-testid="music-feed-ad-banner"
    >
      <div className="flex flex-col sm:flex-row items-center gap-6">
        {/* Banner Media */}
        <div className="relative w-full sm:w-1/3 aspect-[16/9] sm:aspect-[4/3] rounded-xl overflow-hidden bg-black/40 flex-shrink-0">
          <img
            src={ad.media_url}
            alt={ad.name || 'Sponsored Content'}
            className="w-full h-full object-cover"
            loading="lazy"
          />
          <div className="absolute top-2 left-2 bg-black/70 backdrop-blur-md px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase text-purple-300 border border-purple-500/30">
            Sponsored
          </div>
        </div>

        {/* Content & CTA */}
        <div className="flex-1 flex flex-col justify-between w-full h-full">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-semibold text-purple-400 uppercase tracking-wider">
                {ad.advertiser_name || 'Featured Partner'}
              </span>
            </div>
            <h3 className="text-lg font-bold text-white mb-2 leading-snug">
              {ad.name || 'Discover Something New'}
            </h3>
            <p className="text-sm text-zinc-400 line-clamp-2 mb-4">
              Explore exclusive content and offerings from our verified partner.
            </p>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-white/5">
            <span className="text-xs text-zinc-500">Salem-X Partner Network</span>
            <button
              onClick={handleCtaClick}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold shadow-lg shadow-purple-600/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>{ad.cta_label || 'Learn More'}</span>
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
