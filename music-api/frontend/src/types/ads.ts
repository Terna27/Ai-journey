export type AdvertiserAccountType = 'individual' | 'company' | 'organization';
export type AdvertiserVerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type AdvertiserAccountStatus = 'active' | 'suspended' | 'closed';
export type AdvertiserRole = 'owner' | 'admin' | 'manager' | 'viewer';

export type Advertiser = {
  id: number;
  user_id: number;
  account_type: AdvertiserAccountType;
  display_name: string;
  company_name: string;
  contact_email: string;
  contact_phone: string;
  website_url: string;
  tax_id: string;
  business_address: string;
  verification_status: AdvertiserVerificationStatus;
  status: AdvertiserAccountStatus;
  account_status?: AdvertiserAccountStatus;
  created_at: string;
  updated_at: string;
};

export type AdvertisingPlan = {
  id: number;
  name: string;
  slug: string;
  description: string;
  price_amount: number; // minor currency units (e.g. kobo for NGN)
  currency: string;
  duration_days: number;
  features: string[];
  is_active: boolean;
  is_featured?: boolean;
  sort_order?: number;
  created_at: string;
  updated_at: string;
};

export type AdPlacementLocation = 'music' | 'reels';
export type AdPlacementFormat = 'image' | 'video' | 'audio';

export type AdPlacement = {
  id: number;
  name: string;
  identifier: string;
  description: string;
  location: AdPlacementLocation;
  supported_formats: AdPlacementFormat[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type CampaignStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'active'
  | 'paused'
  | 'completed'
  | 'rejected'
  | 'archived';

export type CampaignObjective =
  | 'brand_awareness'
  | 'traffic'
  | 'conversions'
  | 'engagement'
  | 'app_promotion';

export type PlanSnapshot = {
  id: number;
  name: string;
  slug: string;
  price_amount: number;
  currency: string;
  duration_days: number;
  features: string[];
  snapshotted_at: string;
};

export type AdCampaign = {
 payment_exempt: boolean;
  id: number;
  advertiser_id: number;
  name: string;
  objective: string;
  plan_id?: number | null;
  plan_name?: string;
  plan_price_amount?: number;
  plan_currency?: string;
  plan_duration_days?: number;
  plan_snapshot?: PlanSnapshot | null;
  budget_amount: number;
  currency: string;
  start_date?: string | null;
  end_date?: string | null;
  status: CampaignStatus;
  rejection_reason?: string | null;
  created_at: string;
  updated_at: string;
};

export type CreativeMediaType = 'image' | 'video' | 'audio';
export type CreativeModerationStatus = 'pending' | 'approved' | 'rejected' | 'flagged';

export type AdCreative = {
  id: number;
  campaign_id: number;
  name: string;
  media_type: CreativeMediaType;
  mime_type: string;
  r2_key: string;
  r2_bucket: string;
  public_url: string;
  file_size_bytes: number;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  destination_url: string;
  moderation_status: CreativeModerationStatus;
  moderation_reason: string | null;
  created_at: string;
  updated_at: string;
};

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type AdPayment = {
  id: number;
  advertiser_id: number;
  campaign_id: number;
  provider: string;
  reference: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paid_at: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type AdCampaignWithDetails = AdCampaign & {
  campaign: AdCampaign;
  plan: AdvertisingPlan | null;
  placements: AdPlacement[];
  creatives: AdCreative[];
  total_spent?: number;
};

// Request DTOs
export type RegisterAdvertiserInput = {
  account_type: AdvertiserAccountType;
  display_name: string;
  company_name?: string;
  contact_email: string;
  contact_phone?: string;
  website_url?: string;
  tax_id?: string;
  business_address?: string;
};

export type CreateCampaignInput = {
  name: string;
  objective: string;
  plan_id?: number;
  budget_amount: number;
  currency: string;
  start_date?: string;
  end_date?: string;
  placement_ids: number[];
};

export type UpdateCampaignInput = {
  name?: string;
  objective?: string;
  budget_amount?: number;
  start_date?: string;
  end_date?: string;
  status?: CampaignStatus;
};

export type AddCreativeInput = {
  name: string;
  media_type: CreativeMediaType;
  mime_type: string;
  r2_key: string;
  r2_bucket: string;
  public_url: string;
  file_size_bytes: number;
  width?: number;
  height?: number;
  duration_seconds?: number;
  destination_url: string;
};

export type InitializeCheckoutResult = {
  authorization_url: string;
  reference: string;
  amount: number;
  currency: string;
  campaign_id: number;
};

export type DeliverabilityCheckResult = {
  is_deliverable: boolean;
  reasons?: string[];
};

export type CampaignFundingSummary = {
 payment_exempt: boolean;
  campaign_id: number;
  budget_amount: number;
  total_paid_amount: number;
  remaining_amount: number;
  currency: string;
  is_fully_funded: boolean;
  plan_is_active: boolean;
  plan_name?: string;
  deliverability: DeliverabilityCheckResult;
  campaign_status: CampaignStatus;
};

export type VerifyPaymentResult = {
  payment: AdPayment;
  campaign: AdCampaign;
  funding: CampaignFundingSummary;
};

export type AdminAdOverview = {
  total_advertisers: number;
  total_campaigns: number;
  pending_campaigns: number;
  active_campaigns: number;
  total_revenue_minor: number;
  pending_payments: number;
  approved_creatives: number;
  rejected_creatives: number;
  generated_at: string;
};

export type AdminCampaignSummary = AdCampaign & {
  advertiser_name: string;
  advertiser_email: string;
  account_type: AdvertiserAccountType;
  total_paid_amount: number;
  creatives_count: number;
  placements_count: number;
};

export type AdminCreativeSummary = AdCreative & {
  campaign_name: string;
  advertiser_name: string;
};

export type AdminPaymentSummary = AdPayment & {
  campaign_name: string;
  advertiser_name: string;
  advertiser_email: string;
};

export type CreateAdvertisingPlanInput = {
  name: string;
  slug?: string;
  description: string;
  price_amount: number;
  currency: string;
  duration_days: number;
  features: string[];
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
};

export type UpdateAdvertisingPlanInput = {
  name?: string;
  description?: string;
  price_amount?: number;
  duration_days?: number;
  features?: string[];
  is_active?: boolean;
  is_featured?: boolean;
  sort_order?: number;
};

export type AdDeliveryItem = {
  ad_id: string;
  campaign_id: number;
  creative_id: number;
  placement_id: number;
  placement: string;
  name: string;
  media_type: 'image' | 'video' | 'audio';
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
  event_type: 'impression' | 'click';
  idempotency_key: string;
  session_id?: string;
  visibility_percentage?: number;
  duration_ms?: number;
  metadata?: Record<string, unknown>;
};

export type PlacementCompatibility = {
  placement_id: number;
  placement_name: string;
  identifier: string;
  supported_formats: string[];
  is_active?: boolean;
  is_compatible?: boolean;
  has_creative?: boolean;
  has_approved_creative?: boolean;
  matching_creative_ids?: number[];
  available_formats?: string[];
  missing_reason?: string;
  issues?: string[];
};

export type CampaignCompatibilityResponse = {
  campaign_id: number;
  status: CampaignStatus;
  can_deliver: boolean;
  issues?: string[];
  placements: PlacementCompatibility[];
};
