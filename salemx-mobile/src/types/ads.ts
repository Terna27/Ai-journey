export type AdDeliveryItem = {
  ad_id: string;
  campaign_id: number;
  creative_id: number;
  placement_id: number;
  placement: string;
  name: string;
  media_type: "image" | "video" | "audio";
  mime_type: string;
  media_url: string;
  width?: number | null;
  height?: number | null;
  duration_seconds?: number | null;
  destination_url: string;
  cta_label: string;
  advertiser_name: string;
};

export type AdDeliveryResponse = {
  placement: string;
  ads: AdDeliveryItem[];
};

export type AdDeliveryEventInput = {
  campaign_id: number;
  creative_id: number;
  placement: string;
  placement_id?: number | null;
  event_type: "impression" | "click";
  idempotency_key: string;
  session_id?: string;
  visibility_percentage?: number;
  duration_ms?: number;
  metadata?: Record<string, unknown>;
};
