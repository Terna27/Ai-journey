import { request } from './api';
import type {
  AdCampaign,
  AdCampaignWithDetails,
  AdCreative,
  AdPayment,
  AdPlacement,
  Advertiser,
  AdvertisingPlan,
  CampaignFundingSummary,
  CreateCampaignInput,
  InitializeCheckoutResult,
  RegisterAdvertiserInput,
  UpdateCampaignInput,
  VerifyPaymentResult,
  AdDeliveryResponse,
  AdDeliveryEventInput,
  CampaignCompatibilityResponse,
} from '../types/ads';

export function normalizeAdvertiser(data: any): Advertiser {
  if (!data) return data;
  return {
    ...data,
    status: data.status || data.account_status || 'active',
    account_status: data.status || data.account_status || 'active',
  };
}

export function normalizeCampaign(data: any): AdCampaign {
  if (!data) return data;
  const planSnapshot = data.plan_snapshot;
  return {
    ...data,
    id: data.id,
    advertiser_id: data.advertiser_id,
    name: data.name,
    objective: data.objective,
    plan_id: data.plan_id ?? null,
    plan_name: planSnapshot?.name || data.plan_name || '',
    plan_price_amount: planSnapshot?.price_amount ?? data.plan_price_amount ?? 0,
    plan_currency: planSnapshot?.currency || data.plan_currency || 'NGN',
    plan_duration_days: planSnapshot?.duration_days ?? data.plan_duration_days ?? 0,
    budget_amount: data.budget_amount,
    currency: data.currency,
    start_date: data.start_date ?? null,
    end_date: data.end_date ?? null,
    status: data.status,
    rejection_reason: data.rejection_reason ?? null,
    plan_snapshot: planSnapshot ?? null,
    created_at: data.created_at,
    updated_at: data.updated_at,
  };
}

export function normalizeCampaignWithDetails(data: any): AdCampaignWithDetails {
  if (!data) return data;
  const campaignData = data.campaign || data;
  const normalizedCampaign = normalizeCampaign(campaignData);
  const planSnapshot = normalizedCampaign.plan_snapshot;

  const plan: AdvertisingPlan | null = planSnapshot
    ? {
        id: planSnapshot.id,
        name: planSnapshot.name,
        slug: planSnapshot.slug,
        description: '',
        price_amount: planSnapshot.price_amount,
        currency: planSnapshot.currency,
        duration_days: planSnapshot.duration_days,
        features: planSnapshot.features || [],
        is_active: true,
        created_at: planSnapshot.snapshotted_at || normalizedCampaign.created_at,
        updated_at: planSnapshot.snapshotted_at || normalizedCampaign.updated_at,
      }
    : (data.plan || null);

  return {
    ...normalizedCampaign,
    campaign: normalizedCampaign,
    plan,
    placements: Array.isArray(data.placements) ? data.placements : [],
    creatives: Array.isArray(data.creatives) ? data.creatives : [],
    total_spent: typeof data.total_spent === 'number' ? data.total_spent : 0,
  };
}

export async function getAdvertiserMe(token: string): Promise<Advertiser> {
  const data = await request<any>('/ads/advertisers/me', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return normalizeAdvertiser(data);
}

export async function registerAdvertiser(
  input: RegisterAdvertiserInput,
  token: string,
): Promise<Advertiser> {
  const data = await request<any>('/ads/advertisers', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  return normalizeAdvertiser(data);
}

export async function getAdvertisingPlans(activeOnly?: boolean): Promise<AdvertisingPlan[]> {
  const query = activeOnly ? '?active_only=true' : '';
  return request<AdvertisingPlan[]>(`/ads/plans${query}`, {
    method: 'GET',
  });
}

export async function getAdvertisingPlacements(activeOnly?: boolean): Promise<AdPlacement[]> {
  const query = activeOnly ? '?active_only=true' : '';
  return request<AdPlacement[]>(`/ads/placements${query}`, {
    method: 'GET',
  });
}

export async function getAdvertiserCampaigns(token: string): Promise<AdCampaign[]> {
  const data = await request<any[]>('/ads/campaigns', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return (data || []).map(normalizeCampaign);
}

export async function getAdvertiserCampaign(
  id: number | string,
  token: string,
): Promise<AdCampaignWithDetails> {
  const data = await request<any>(`/ads/campaigns/${id}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return normalizeCampaignWithDetails(data);
}

export async function createAdvertiserCampaign(
  input: CreateCampaignInput,
  token: string,
): Promise<AdCampaignWithDetails> {
  const data = await request<any>('/ads/campaigns', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  return normalizeCampaignWithDetails(data);
}

export async function updateAdvertiserCampaign(
  id: number | string,
  input: UpdateCampaignInput,
  token: string,
): Promise<AdCampaign> {
  const data = await request<any>(`/ads/campaigns/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  return normalizeCampaign(data);
}

export async function deleteAdvertiserCampaign(
  id: number | string,
  token: string,
): Promise<{ deleted: boolean; soft_deleted: boolean }> {
  return request<{ deleted: boolean; soft_deleted: boolean }>(`/ads/campaigns/${id}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function uploadCreativeMedia(
  campaignId: number | string,
  file: File,
  name: string,
  destinationUrl: string,
  token: string,
): Promise<AdCreative> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('name', name);
  formData.append('destination_url', destinationUrl);

  return request<AdCreative>(`/ads/campaigns/${campaignId}/creatives/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function deleteCampaignCreative(
  campaignId: number | string,
  creativeId: number | string,
  token: string,
): Promise<{ deleted: boolean }> {
  return request<{ deleted: boolean }>(`/ads/campaigns/${campaignId}/creatives/${creativeId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getCampaignPayments(
  campaignId: number | string,
  token: string,
): Promise<AdPayment[]> {
  return request<AdPayment[]>(`/ads/campaigns/${campaignId}/payments`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getAdvertiserPayments(token: string): Promise<AdPayment[]> {
  return request<AdPayment[]>('/ads/payments', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function initializeCampaignCheckout(
  campaignId: number | string,
  token: string,
  callbackUrl?: string,
): Promise<InitializeCheckoutResult> {
  return request<InitializeCheckoutResult>(`/ads/campaigns/${campaignId}/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ callback_url: callbackUrl }),
  });
}

export async function verifyCampaignPayment(
  reference: string,
  token: string,
): Promise<VerifyPaymentResult> {
  return request<VerifyPaymentResult>('/ads/payments/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ reference }),
  });
}

export async function getCampaignFunding(
  campaignId: number | string,
  token: string,
): Promise<CampaignFundingSummary> {
  return request<CampaignFundingSummary>(`/ads/campaigns/${campaignId}/funding`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function fetchAdDelivery(
  placement: string,
  limit: number = 5,
  excludeIds?: string[],
): Promise<AdDeliveryResponse> {
  const params = new URLSearchParams();
  params.set('placement', placement);
  if (limit) {
    params.set('limit', limit.toString());
  }
  if (excludeIds && excludeIds.length > 0) {
    params.set('exclude_ids', excludeIds.join(','));
  }

  return request<AdDeliveryResponse>(`/ads/delivery?${params.toString()}`, {
    method: 'GET',
  });
}

export async function recordAdEvent(
  input: AdDeliveryEventInput,
): Promise<{ recorded: boolean; event_id?: number }> {
  return request<{ recorded: boolean; event_id?: number }>('/ads/events', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input),
  });
}

export async function submitCampaign(
  campaignId: number | string,
  token: string,
): Promise<AdCampaign> {
  const data = await request<any>(`/ads/campaigns/${campaignId}/submit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return normalizeCampaign(data);
}

export async function activateCampaign(
  campaignId: number | string,
  token: string,
): Promise<AdCampaign> {
  const data = await request<any>(`/ads/campaigns/${campaignId}/activate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return normalizeCampaign(data);
}

export async function getCampaignCompatibility(
  campaignId: number | string,
  token: string,
): Promise<CampaignCompatibilityResponse> {
  return request<CampaignCompatibilityResponse>(`/ads/campaigns/${campaignId}/compatibility`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}
