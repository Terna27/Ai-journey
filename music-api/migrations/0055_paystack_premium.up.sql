CREATE TABLE IF NOT EXISTS paystack_premium_orders (
 reference TEXT PRIMARY KEY,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 period TEXT NOT NULL CHECK(period IN ('monthly','annual')),
 amount BIGINT NOT NULL CHECK(amount>0),
 currency TEXT NOT NULL,
 domain TEXT NOT NULL DEFAULT 'test' CHECK(domain IN ('test','live')),
 status TEXT NOT NULL DEFAULT 'pending',
 paid_at TIMESTAMPTZ,
 expires_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS paystack_premium_user_idx ON paystack_premium_orders(user_id);
