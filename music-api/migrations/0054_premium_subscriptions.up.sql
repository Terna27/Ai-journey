CREATE TABLE IF NOT EXISTS premium_subscriptions (
 purchase_token TEXT PRIMARY KEY,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL,
 subscription_state TEXT NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL,
 auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
 verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS premium_subscriptions_user_idx ON premium_subscriptions(user_id);
