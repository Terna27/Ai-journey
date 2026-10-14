-- Salemx Reels social graph: independent of artist_follows.
BEGIN;

CREATE TABLE reel_user_follows (
    follower_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followed_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (follower_user_id, followed_user_id),
    CONSTRAINT reel_user_follows_no_self CHECK (follower_user_id <> followed_user_id)
);

CREATE INDEX idx_reel_user_follows_followed_created
    ON reel_user_follows (followed_user_id, created_at DESC, follower_user_id);
CREATE INDEX idx_reel_user_follows_follower_created
    ON reel_user_follows (follower_user_id, created_at DESC, followed_user_id);

CREATE TABLE reel_follow_notifications (
    id BIGSERIAL PRIMARY KEY,
    recipient_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    follow_created_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ,
    CONSTRAINT reel_follow_notification_not_self CHECK (recipient_user_id <> actor_user_id),
    CONSTRAINT reel_follow_notification_unique UNIQUE (recipient_user_id, actor_user_id, follow_created_at)
);
CREATE INDEX idx_reel_follow_notifications_recipient
    ON reel_follow_notifications (recipient_user_id, created_at DESC, id DESC);

CREATE TABLE reel_celebration_events (
    id BIGSERIAL PRIMARY KEY,
    notification_id BIGINT NOT NULL UNIQUE
        REFERENCES reel_follow_notifications(id) ON DELETE CASCADE,
    recipient_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK (reason IN ('VERIFIED_ARTIST', 'LARGE_REEL_CREATOR')),
    actor_reel_follower_count_at_follow BIGINT NOT NULL DEFAULT 0
        CHECK (actor_reel_follower_count_at_follow >= 0),
    recipient_reel_follower_count_at_follow BIGINT NOT NULL DEFAULT 0
        CHECK (recipient_reel_follower_count_at_follow >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    shown_at TIMESTAMPTZ,
    CONSTRAINT reel_celebration_not_self CHECK (recipient_user_id <> actor_user_id)
);
CREATE INDEX idx_reel_celebrations_pending
    ON reel_celebration_events (recipient_user_id, created_at, id)
    WHERE shown_at IS NULL;

COMMIT;
