import { apiRequest } from "./client";
import type {
  AdDeliveryItem,
  AdDeliveryResponse,
  AdDeliveryEventInput,
} from "../types/ads";

/**
 * Fetch eligible ads for an active Salemx placement.
 * Gracefully returns an empty array on network failure or if no ads qualify.
 */
export async function fetchAdDelivery(
  placement: string,
  limit: number = 1,
  excludeCampaignIDs: number[] = [],
): Promise<AdDeliveryItem[]> {
  try {
    const params = new URLSearchParams();
    params.set("placement", placement);
    if (limit > 1) {
      params.set("limit", String(limit));
    }
    if (excludeCampaignIDs.length > 0) {
      params.set("exclude_ids", excludeCampaignIDs.join(","));
    }

    const res = await apiRequest<AdDeliveryResponse>(
      `/api/v1/ads/delivery?${params.toString()}`,
      {
        method: "GET",
      },
    );

    return res?.ads || [];
  } catch {
    // If ad delivery fails or network is offline, keep the organic experience working.
    return [];
  }
}

/**
 * Record impression or click measurement events.
 * Enforces idempotency to protect against duplicate reporting.
 */
export async function recordAdEvent(
  input: AdDeliveryEventInput,
): Promise<boolean> {
  try {
    await apiRequest<{ success: boolean; event: string }>(
      "/api/v1/ads/events",
      {
        method: "POST",
        body: input,
      },
    );
    return true;
  } catch {
    return false;
  }
}
