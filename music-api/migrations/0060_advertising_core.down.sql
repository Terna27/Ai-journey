BEGIN;

-- Reverse Salemx Ads schema migration in dependency order
DROP TABLE IF EXISTS ad_payments CASCADE;
DROP TABLE IF EXISTS ad_creatives CASCADE;
DROP TABLE IF EXISTS ad_campaign_placements CASCADE;
DROP TABLE IF EXISTS ad_campaigns CASCADE;
DROP TABLE IF EXISTS ad_placements CASCADE;
DROP TABLE IF EXISTS advertising_plans CASCADE;
DROP TABLE IF EXISTS advertiser_members CASCADE;
DROP TABLE IF EXISTS advertisers CASCADE;

COMMIT;
