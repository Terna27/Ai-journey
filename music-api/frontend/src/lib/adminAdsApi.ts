import { request } from './api';
import type {
  AdCampaign,
  AdCreative,
  AdPlacement,
  AdminAdOverview,
  AdminCampaignSummary,
  AdminCreativeSummary,
  AdminPaymentSummary,
  AdvertisingPlan,
  CreateAdvertisingPlanInput,
  UpdateAdvertisingPlanInput,
} from '../types/ads';

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
  };
}

function jsonAuthHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function getAdminAdsOverview(token: string): Promise<AdminAdOverview> {
  return request<AdminAdOverview>('/admin/advertising/overview', {
    headers: authHeaders(token),
  });
}

// ==========================================
// PLANS & PRICING
// ==========================================

export async function getAdminAdsPlans(token: string): Promise<AdvertisingPlan[]> {
  const res = await request<{ plans: AdvertisingPlan[] }>('/admin/advertising/plans', {
    headers: authHeaders(token),
  });
  return res.plans || [];
}

export async function createAdminAdsPlan(
  token: string,
  input: CreateAdvertisingPlanInput,
): Promise<AdvertisingPlan> {
  return request<AdvertisingPlan>('/admin/advertising/plans', {
    method: 'POST',
    headers: jsonAuthHeaders(token),
    body: JSON.stringify(input),
  });
}

export async function updateAdminAdsPlan(
  token: string,
  id: number,
  input: UpdateAdvertisingPlanInput,
): Promise<AdvertisingPlan> {
  return request<AdvertisingPlan>(`/admin/advertising/plans/${id}`, {
    method: 'PATCH',
    headers: jsonAuthHeaders(token),
    body: JSON.stringify(input),
  });
}

export async function activateAdminAdsPlan(
  token: string,
  id: number,
): Promise<AdvertisingPlan> {
  return request<AdvertisingPlan>(`/admin/advertising/plans/${id}/activate`, {
    method: 'POST',
    headers: authHeaders(token),
  });
}

export async function deactivateAdminAdsPlan(
  token: string,
  id: number,
): Promise<AdvertisingPlan> {
  return request<AdvertisingPlan>(`/admin/advertising/plans/${id}/deactivate`, {
    method: 'POST',
    headers: authHeaders(token),
  });
}

export async function deleteAdminAdsPlan(
  token: string,
  id: number,
): Promise<{ deleted: boolean; id: number }> {
  return request<{ deleted: boolean; id: number }>(`/admin/advertising/plans/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
}

// ==========================================
// CAMPAIGNS & MODERATION
// ==========================================

export async function getAdminAdsCampaigns(
  token: string,
  status?: string,
  search?: string,
  limit = 20,
  offset = 0,
): Promise<{ campaigns: AdminCampaignSummary[]; total: number; limit: number; offset: number }> {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (search) params.set('search', search);
  params.set('limit', limit.toString());
  params.set('offset', offset.toString());

  return request<{
    campaigns: AdminCampaignSummary[];
    total: number;
    limit: number;
    offset: number;
  }>(`/admin/advertising/campaigns?${params.toString()}`, {
    headers: authHeaders(token),
  });
}

export async function approveAdminAdsCampaign(
  token: string,
  id: number,
): Promise<AdCampaign> {
  return request<AdCampaign>(`/admin/advertising/campaigns/${id}/approve`, {
    method: 'POST',
    headers: authHeaders(token),
  });
}

export async function rejectAdminAdsCampaign(
  token: string,
  id: number,
  reason: string,
): Promise<AdCampaign> {
  return request<AdCampaign>(`/admin/advertising/campaigns/${id}/reject`, {
    method: 'POST',
    headers: jsonAuthHeaders(token),
    body: JSON.stringify({ reason }),
  });
}

export async function pauseAdminAdsCampaign(
  token: string,
  id: number,
): Promise<AdCampaign> {
  return request<AdCampaign>(`/admin/advertising/campaigns/${id}/pause`, {
    method: 'POST',
    headers: authHeaders(token),
  });
}

// ==========================================
// CREATIVES MODERATION
// ==========================================

export async function getAdminAdsCreatives(
  token: string,
  status?: string,
  limit = 20,
  offset = 0,
): Promise<{ creatives: AdminCreativeSummary[]; total: number; limit: number; offset: number }> {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  params.set('limit', limit.toString());
  params.set('offset', offset.toString());

  return request<{
    creatives: AdminCreativeSummary[];
    total: number;
    limit: number;
    offset: number;
  }>(`/admin/advertising/creatives?${params.toString()}`, {
    headers: authHeaders(token),
  });
}

export async function approveAdminAdsCreative(
  token: string,
  id: number,
): Promise<AdCreative> {
  return request<AdCreative>(`/admin/advertising/creatives/${id}/approve`, {
    method: 'POST',
    headers: authHeaders(token),
  });
}

export async function rejectAdminAdsCreative(
  token: string,
  id: number,
  reason: string,
): Promise<AdCreative> {
  return request<AdCreative>(`/admin/advertising/creatives/${id}/reject`, {
    method: 'POST',
    headers: jsonAuthHeaders(token),
    body: JSON.stringify({ reason }),
  });
}

// ==========================================
// PLACEMENTS CONTROL
// ==========================================

export async function getAdminAdsPlacements(token: string): Promise<AdPlacement[]> {
  const res = await request<{ placements: AdPlacement[] }>('/admin/advertising/placements', {
    headers: authHeaders(token),
  });
  return res.placements || [];
}

export async function toggleAdminAdsPlacement(
  token: string,
  id: number,
  isActive: boolean,
): Promise<AdPlacement> {
  return request<AdPlacement>(`/admin/advertising/placements/${id}`, {
    method: 'PATCH',
    headers: jsonAuthHeaders(token),
    body: JSON.stringify({ is_active: isActive }),
  });
}

// ==========================================
// PAYMENTS AUDIT
// ==========================================

export async function getAdminAdsPayments(
  token: string,
  status?: string,
  limit = 20,
  offset = 0,
): Promise<{ payments: AdminPaymentSummary[]; total: number; limit: number; offset: number }> {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  params.set('limit', limit.toString());
  params.set('offset', offset.toString());

  return request<{
    payments: AdminPaymentSummary[];
    total: number;
    limit: number;
    offset: number;
  }>(`/admin/advertising/payments?${params.toString()}`, {
    headers: authHeaders(token),
  });
}
