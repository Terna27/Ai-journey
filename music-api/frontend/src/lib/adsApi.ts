import { request } from './api';
import type {
  AdCampaign,
  AdCampaignWithDetails,
  AdCreative,
  AdPayment,
  AdPlacement,
  Advertiser,
  AdvertisingPlan,
  CreateCampaignInput,
  RegisterAdvertiserInput,
  UpdateCampaignInput,
} from '../types/ads';

export async function getAdvertiserMe(token: string): Promise<Advertiser> {
  return request<Advertiser>('/ads/advertisers/me', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function registerAdvertiser(
  input: RegisterAdvertiserInput,
  token: string,
): Promise<Advertiser> {
  return request<Advertiser>('/ads/advertisers', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
}

export async function getAdvertisingPlans(): Promise<AdvertisingPlan[]> {
  return request<AdvertisingPlan[]>('/ads/plans', {
    method: 'GET',
  });
}

export async function getAdvertisingPlacements(): Promise<AdPlacement[]> {
  return request<AdPlacement[]>('/ads/placements', {
    method: 'GET',
  });
}

export async function getAdvertiserCampaigns(token: string): Promise<AdCampaign[]> {
  return request<AdCampaign[]>('/ads/campaigns', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getAdvertiserCampaign(
  id: number | string,
  token: string,
): Promise<AdCampaignWithDetails> {
  return request<AdCampaignWithDetails>(`/ads/campaigns/${id}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function createAdvertiserCampaign(
  input: CreateCampaignInput,
  token: string,
): Promise<AdCampaignWithDetails> {
  return request<AdCampaignWithDetails>('/ads/campaigns', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
}

export async function updateAdvertiserCampaign(
  id: number | string,
  input: UpdateCampaignInput,
  token: string,
): Promise<AdCampaign> {
  return request<AdCampaign>(`/ads/campaigns/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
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
