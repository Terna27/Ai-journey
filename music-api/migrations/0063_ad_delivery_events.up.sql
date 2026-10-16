BEGIN;

-- ============================================================================
-- SALEMX ADS SYSTEM — AD DELIVERY EVENTS (IMPRESSIONS & CLICKS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ad_delivery_events (
    id BIGSERIAL PRIMARY KEY,
    campaign_id BIGINT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
    creative_id BIGINT NOT NULL REFERENCES ad_creatives(id) ON DELETE CASCADE,
    placement_id BIGINT REFERENCES ad_placements(id) ON DELETE SET NULL,
    event_type VARCHAR(32) NOT NULL
        CHECK (event_type IN ('impression', 'click')),
    session_id TEXT NOT NULL DEFAULT '',
    idempotency_key TEXT NOT NULL UNIQUE
        CHECK (length(trim(idempotency_key)) > 0),
    user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ad_delivery_events_campaign ON ad_delivery_events(campaign_id, event_type);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_events_creative ON ad_delivery_events(creative_id, event_type);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_events_created ON ad_delivery_events(created_at DESC);

COMMIT;
