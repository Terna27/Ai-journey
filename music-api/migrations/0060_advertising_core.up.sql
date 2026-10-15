BEGIN;

-- ============================================================================
-- SALEMX ADS SYSTEM — CORE DATABASE SCHEMA (MILESTONE 02 HARDENED)
-- ============================================================================

-- 1. ADVERTISERS
-- Associates advertiser accounts with authenticated Salemx users.
-- Supports individuals, companies, and organizations.
-- ON DELETE RESTRICT preserves advertiser financial history and business entity records.
CREATE TABLE IF NOT EXISTS advertisers (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    account_type VARCHAR(32) NOT NULL DEFAULT 'individual'
        CHECK (account_type IN ('individual', 'company', 'organization')),
    display_name TEXT NOT NULL
        CHECK (length(trim(display_name)) > 0),
    company_name TEXT NOT NULL DEFAULT '',
    contact_email TEXT NOT NULL
        CHECK (length(trim(contact_email)) > 0),
    contact_phone TEXT NOT NULL DEFAULT '',
    website_url TEXT NOT NULL DEFAULT '',
    tax_id TEXT NOT NULL DEFAULT '',
    business_address TEXT NOT NULL DEFAULT '',
    verification_status VARCHAR(32) NOT NULL DEFAULT 'unverified'
        CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected')),
    status VARCHAR(32) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'inactive')),
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_advertisers_user_id ON advertisers(user_id);
CREATE INDEX IF NOT EXISTS idx_advertisers_status ON advertisers(status);

-- 1b. ADVERTISER MEMBERS
-- Supports ownership and authorized multi-user team membership.
CREATE TABLE IF NOT EXISTS advertiser_members (
    advertiser_id BIGINT NOT NULL REFERENCES advertisers(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL DEFAULT 'member'
        CHECK (role IN ('owner', 'admin', 'member')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (advertiser_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_advertiser_members_user ON advertiser_members(user_id, advertiser_id);

-- 2. ADVERTISING PLANS
-- Stores plan name, price (in minor currency units e.g. kobo), currency, duration,
-- features list, and activation state. Prices are strictly database-driven.
CREATE TABLE IF NOT EXISTS advertising_plans (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL
        CHECK (length(trim(name)) > 0),
    slug TEXT NOT NULL UNIQUE
        CHECK (length(trim(slug)) > 0),
    description TEXT NOT NULL DEFAULT '',
    price_amount BIGINT NOT NULL
        CHECK (price_amount >= 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'NGN'
        CHECK (length(currency) = 3),
    duration_days INTEGER NOT NULL
        CHECK (duration_days > 0),
    features JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_advertising_plans_active ON advertising_plans(is_active, price_amount);

-- 3. AD PLACEMENTS
-- Supports Music and Reels advertising inventory locations.
-- Format check constraint guarantees supported_formats contains only valid media types ('image', 'video', 'audio').
CREATE TABLE IF NOT EXISTS ad_placements (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL
        CHECK (length(trim(name)) > 0),
    identifier VARCHAR(64) NOT NULL UNIQUE
        CHECK (length(trim(identifier)) > 0),
    description TEXT NOT NULL DEFAULT '',
    location VARCHAR(32) NOT NULL
        CHECK (location IN ('music', 'reels', 'all')),
    supported_formats TEXT[] NOT NULL DEFAULT '{}'
        CHECK (cardinality(supported_formats) > 0 AND supported_formats <@ ARRAY['image', 'video', 'audio']::text[]),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ad_placements_location_active ON ad_placements(location, is_active);

-- 4. AD CAMPAIGNS
-- Associated with advertisers and selected plans.
-- Implements plan and price snapshotting (plan_snapshot) to guarantee that future
-- plan modifications do not silently alter existing campaigns or historical billing.
-- Unique constraint on (id, advertiser_id) enables composite foreign-key enforcement for payments.
CREATE TABLE IF NOT EXISTS ad_campaigns (
    id BIGSERIAL PRIMARY KEY,
    advertiser_id BIGINT NOT NULL REFERENCES advertisers(id) ON DELETE CASCADE,
    plan_id BIGINT REFERENCES advertising_plans(id) ON DELETE SET NULL,
    name TEXT NOT NULL
        CHECK (length(trim(name)) > 0),
    objective VARCHAR(64) NOT NULL
        CHECK (objective IN ('brand_awareness', 'traffic', 'conversions', 'engagement', 'app_promotion')),
    budget_amount BIGINT NOT NULL
        CHECK (budget_amount > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'NGN'
        CHECK (length(currency) = 3),
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    status VARCHAR(32) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'pending_review', 'approved', 'active', 'paused', 'completed', 'rejected', 'archived')),
    rejection_reason TEXT,
    plan_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT uq_ad_campaigns_id_advertiser UNIQUE (id, advertiser_id),
    CONSTRAINT check_ad_campaigns_dates CHECK (end_date IS NULL OR start_date IS NULL OR end_date > start_date)
);

CREATE INDEX IF NOT EXISTS idx_ad_campaigns_advertiser_status ON ad_campaigns(advertiser_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_status ON ad_campaigns(status) WHERE deleted_at IS NULL;

-- 5. AD CAMPAIGN PLACEMENTS
-- Enforces valid campaign-to-placement associations.
CREATE TABLE IF NOT EXISTS ad_campaign_placements (
    campaign_id BIGINT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
    placement_id BIGINT NOT NULL REFERENCES ad_placements(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (campaign_id, placement_id)
);

CREATE INDEX IF NOT EXISTS idx_ad_campaign_placements_placement ON ad_campaign_placements(placement_id, campaign_id);

-- 6. AD CREATIVES
-- Stores image and video metadata, Cloudflare R2 object storage references,
-- destination URLs, and moderation status.
CREATE TABLE IF NOT EXISTS ad_creatives (
    id BIGSERIAL PRIMARY KEY,
    campaign_id BIGINT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
    name TEXT NOT NULL
        CHECK (length(trim(name)) > 0),
    media_type VARCHAR(16) NOT NULL
        CHECK (media_type IN ('image', 'video', 'audio')),
    mime_type TEXT NOT NULL
        CHECK (length(trim(mime_type)) > 0),
    r2_key TEXT NOT NULL
        CHECK (length(trim(r2_key)) > 0),
    r2_bucket TEXT NOT NULL
        CHECK (length(trim(r2_bucket)) > 0),
    public_url TEXT NOT NULL
        CHECK (public_url ~* '^https?://'),
    file_size_bytes BIGINT NOT NULL
        CHECK (file_size_bytes >= 0),
    width INTEGER
        CHECK (width IS NULL OR width > 0),
    height INTEGER
        CHECK (height IS NULL OR height > 0),
    duration_seconds NUMERIC(10, 2)
        CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    destination_url TEXT NOT NULL
        CHECK (destination_url ~* '^https?://'),
    moderation_status VARCHAR(32) NOT NULL DEFAULT 'pending'
        CHECK (moderation_status IN ('pending', 'approved', 'rejected', 'flagged')),
    moderation_reason TEXT,
    moderated_at TIMESTAMPTZ,
    moderated_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ad_creatives_campaign_id ON ad_creatives(campaign_id);
CREATE INDEX IF NOT EXISTS idx_ad_creatives_moderation ON ad_creatives(moderation_status);

-- 7. AD PAYMENTS
-- Associates payments with advertisers and campaigns.
-- 1. Uses composite FOREIGN KEY (campaign_id, advertiser_id) to guarantee advertiser_id consistency.
-- 2. Uses ON DELETE RESTRICT on advertiser and campaign to preserve financial history and prevent accidental cascading loss.
-- 3. Removed redundant unique index on reference (already enforced by the PRIMARY/UNIQUE constraint).
CREATE TABLE IF NOT EXISTS ad_payments (
    id BIGSERIAL PRIMARY KEY,
    advertiser_id BIGINT NOT NULL REFERENCES advertisers(id) ON DELETE RESTRICT,
    campaign_id BIGINT NOT NULL,
    provider VARCHAR(32) NOT NULL DEFAULT 'paystack'
        CHECK (provider IN ('paystack', 'stripe', 'manual', 'bank_transfer')),
    reference TEXT NOT NULL UNIQUE
        CHECK (length(trim(reference)) > 0),
    amount BIGINT NOT NULL
        CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL
        CHECK (length(currency) = 3),
    status VARCHAR(32) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'failed', 'refunded', 'cancelled')),
    paid_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_ad_payments_campaign_advertiser
        FOREIGN KEY (campaign_id, advertiser_id)
        REFERENCES ad_campaigns(id, advertiser_id)
        ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_ad_payments_advertiser ON ad_payments(advertiser_id, status);
CREATE INDEX IF NOT EXISTS idx_ad_payments_campaign ON ad_payments(campaign_id, status);

-- ============================================================================
-- SEED INITIAL APPROVED PLANS & PLACEMENTS
-- ============================================================================

-- Seeded plans are set INACTIVE (is_active = FALSE) until the owner explicitly approves pricing.
INSERT INTO advertising_plans (name, slug, description, price_amount, currency, duration_days, features, is_active)
VALUES
    ('Starter Spotlight', 'starter-spotlight', 'Ideal for emerging artists and independent creators seeking rapid listener reach.', 2500000, 'NGN', 7, '["music_feed_placement", "reels_interstitial", "basic_analytics"]'::jsonb, FALSE),
    ('Growth Momentum', 'growth-momentum', 'Targeted multi-placement campaign designed for sustained audience engagement.', 7500000, 'NGN', 14, '["music_feed_placement", "music_audio_interstitial", "reels_interstitial", "reels_feed_video", "standard_analytics"]'::jsonb, FALSE),
    ('Dominance Pro', 'dominance-pro', 'Maximum cross-platform reach across Music and Reels with top priority impression delivery.', 15000000, 'NGN', 30, '["all_music_placements", "all_reels_placements", "priority_delivery", "advanced_analytics", "dedicated_support"]'::jsonb, FALSE)
ON CONFLICT (slug) DO NOTHING;

-- Initial inventory: Keep Music Feed Banner and Reels Feed Sponsored ACTIVE.
-- Music Audio Interstitial and Reels Interstitial remain INACTIVE.
INSERT INTO ad_placements (name, identifier, description, location, supported_formats, is_active)
VALUES
    ('Music Audio Interstitial', 'music_audio_interstitial', 'Audio and companion image delivered between music tracks.', 'music', ARRAY['audio', 'image'], FALSE),
    ('Music Feed Banner', 'music_feed_banner', 'Display banner embedded in Salemx music discovery and home feeds.', 'music', ARRAY['image'], TRUE),
    ('Reels Feed Sponsored', 'reels_feed_video', 'Full-screen sponsored video seamlessly integrated into Salemx Reels feed.', 'reels', ARRAY['video'], TRUE),
    ('Reels Interstitial', 'reels_interstitial', 'High-impact interstitial video or visual between Reels swipe sessions.', 'reels', ARRAY['video', 'image'], FALSE)
ON CONFLICT (identifier) DO NOTHING;

COMMIT;
