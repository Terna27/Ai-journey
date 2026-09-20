export type HomePromotionPlacement =
  | "HOME_AFTER_NEW_MUSIC"
  | "HOME_AFTER_NEW_RELEASES";

export type HomePromotionContentType =
  | "MUSIC_AD"
  | "PLATFORM_AD"
  | "PODCAST_AD"
  | "UPCOMING_PODCAST"
  | "PODCAST"
  | "LIVE_PODCAST";

export type HomePromotion = {
  id: number;
  placement: HomePromotionPlacement;
  content_type: HomePromotionContentType;

  title: string;
  subtitle?: string | null;

  video_url?: string | null;
  poster_url?: string | null;

  target_type?: string | null;
  target_id?: number | null;
  target_url?: string | null;

  cta_label?: string | null;

  starts_at?: string | null;
  ends_at?: string | null;

  priority: number;
  is_active: boolean;

  created_by?: number | null;
  created_at: string;
  updated_at: string;
};

export type AdminPromotionList = {
  promotions: HomePromotion[];
};

export type PublicHomePromotions = {
  after_new_music: HomePromotion[];
  after_new_releases: HomePromotion[];
};
