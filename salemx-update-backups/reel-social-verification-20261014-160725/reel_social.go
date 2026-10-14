package handler

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"music-api/internal/middleware"
)

// ReelSocialHandler uses the Reels-only follow graph, never artist_follows.
type ReelSocialHandler struct{ DB *pgxpool.Pool }

func (h *ReelSocialHandler) identity(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		WriteError(w, http.StatusUnauthorized, "USER_AUTHENTICATION_REQUIRED", "user authentication required")
		return 0, false
	}
	return int64(id), true
}
func reelSocialTarget(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, http.StatusBadRequest, "INVALID_USER_ID", "invalid user ID")
		return 0, false
	}
	return id, true
}
func (h *ReelSocialHandler) userExists(ctx context.Context, id int64) (bool, error) {
	var yes bool
	err := h.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)`, id).Scan(&yes)
	return yes, err
}
func reelSocialFailure(w http.ResponseWriter, err error) {
	_ = err
	WriteError(w, http.StatusInternalServerError, "REEL_SOCIAL_ERROR", "could not process Reels social request")
}

// Follow is idempotent. A notification and optional celebration are created
// in the same transaction only when a new follow row was inserted.
func (h *ReelSocialHandler) Follow(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.identity(w, r)
	if !ok {
		return
	}
	target, ok := reelSocialTarget(w, r)
	if !ok {
		return
	}
	if actor == target {
		WriteError(w, http.StatusBadRequest, "SELF_FOLLOW", "you cannot follow yourself")
		return
	}
	ctx := r.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	defer tx.Rollback(ctx)
	// Serialize all follow/unfollow operations for this pair, including first follows.
	_, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':' || $2::text, 57))`, actor, target)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	var exists bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)`, target).Scan(&exists)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	if !exists {
		WriteError(w, http.StatusNotFound, "USER_NOT_FOUND", "user not found")
		return
	}
	var created time.Time
	err = tx.QueryRow(ctx, `INSERT INTO reel_user_follows(follower_user_id,followed_user_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING created_at`, actor, target).Scan(&created)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		reelSocialFailure(w, err)
		return
	}
	inserted := err == nil
	if inserted {
		var notificationID int64
		err = tx.QueryRow(ctx, `INSERT INTO reel_follow_notifications(recipient_user_id,actor_user_id,follow_created_at) VALUES($1,$2,$3) RETURNING id`, target, actor, created).Scan(&notificationID)
		if err != nil {
			reelSocialFailure(w, err)
			return
		}
		var actorCount, targetCount int64
		err = tx.QueryRow(ctx, `SELECT (SELECT count(*) FROM reel_user_follows WHERE followed_user_id=$1), (SELECT count(*) FROM reel_user_follows WHERE followed_user_id=$2)`, actor, target).Scan(&actorCount, &targetCount)
		if err != nil {
			reelSocialFailure(w, err)
			return
		}
		// Fail closed if artist verification is not represented by recognized fields.
		// Never interpret an ordinary artist profile as verified.
		var verified bool
		err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM artists a WHERE a.user_id=$1 AND (lower(coalesce(to_jsonb(a)->>'verification_status',''))='verified' OR lower(coalesce(to_jsonb(a)->>'is_verified',''))='true' OR lower(coalesce(to_jsonb(a)->>'verified',''))='true'))`, actor).Scan(&verified)
		if err != nil {
			reelSocialFailure(w, err)
			return
		}
		reason := ""
		if actorCount > targetCount {
			if verified {
				reason = "VERIFIED_ARTIST"
			} else if actorCount > 500000 {
				reason = "LARGE_REEL_CREATOR"
			}
		}
		if reason != "" {
			_, err = tx.Exec(ctx, `INSERT INTO reel_celebration_events(notification_id,recipient_user_id,actor_user_id,reason,actor_reel_follower_count_at_follow,recipient_reel_follower_count_at_follow) VALUES($1,$2,$3,$4,$5,$6)`, notificationID, target, actor, reason, actorCount, targetCount)
			if err != nil {
				reelSocialFailure(w, err)
				return
			}
		}
	}
	if err = tx.Commit(ctx); err != nil {
		reelSocialFailure(w, err)
		return
	}
	h.socialResponse(w, r, actor, target)
}
func (h *ReelSocialHandler) Unfollow(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.identity(w, r)
	if !ok {
		return
	}
	target, ok := reelSocialTarget(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':' || $2::text, 57))`, actor, target)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	_, err = tx.Exec(ctx, `DELETE FROM reel_user_follows WHERE follower_user_id=$1 AND followed_user_id=$2`, actor, target)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	if err = tx.Commit(ctx); err != nil {
		reelSocialFailure(w, err)
		return
	}
	h.socialResponse(w, r, actor, target)
}
func (h *ReelSocialHandler) Status(w http.ResponseWriter, r *http.Request) {
	target, ok := reelSocialTarget(w, r)
	if !ok {
		return
	}
	var actor int64
	if id, found := middleware.UserIDFromContext(r.Context()); found {
		actor = int64(id)
	}
	h.socialResponse(w, r, actor, target)
}
func (h *ReelSocialHandler) socialResponse(w http.ResponseWriter, r *http.Request, actor, target int64) {
	exists, err := h.userExists(r.Context(), target)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	if !exists {
		WriteError(w, http.StatusNotFound, "USER_NOT_FOUND", "user not found")
		return
	}
	var followers, following int64
	var isFollowing, followsYou bool
	err = h.DB.QueryRow(r.Context(), `SELECT (SELECT count(*) FROM reel_user_follows WHERE followed_user_id=$2),(SELECT count(*) FROM reel_user_follows WHERE follower_user_id=$2), EXISTS(SELECT 1 FROM reel_user_follows WHERE follower_user_id=$1 AND followed_user_id=$2),EXISTS(SELECT 1 FROM reel_user_follows WHERE follower_user_id=$2 AND followed_user_id=$1)`, actor, target).Scan(&followers, &following, &isFollowing, &followsYou)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"user_id": target, "follower_count": followers, "following_count": following, "is_following": isFollowing, "follows_you": followsYou, "follow_back": followsYou && !isFollowing && actor != target && actor > 0})
}
func (h *ReelSocialHandler) List(w http.ResponseWriter, r *http.Request) {
	target, ok := reelSocialTarget(w, r)
	if !ok {
		return
	}
	exists, err := h.userExists(r.Context(), target)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	if !exists {
		WriteError(w, http.StatusNotFound, "USER_NOT_FOUND", "user not found")
		return
	}
	kind := r.PathValue("kind")
	if kind != "followers" && kind != "following" {
		WriteError(w, http.StatusBadRequest, "INVALID_LIST", "invalid list")
		return
	}
	limit := 20
	if v, e := strconv.Atoi(r.URL.Query().Get("limit")); e == nil && v > 0 {
		limit = v
	}
	if limit > 100 {
		limit = 100
	}
	offset := 0
	if v, e := strconv.Atoi(r.URL.Query().Get("offset")); e == nil && v >= 0 {
		offset = v
	}
	var viewer int64
	if id, yes := middleware.UserIDFromContext(r.Context()); yes {
		viewer = int64(id)
	}
	query := `SELECT u.id,u.name, EXISTS(SELECT 1 FROM reel_user_follows x WHERE x.follower_user_id=$2 AND x.followed_user_id=u.id) AS is_following,EXISTS(SELECT 1 FROM reel_user_follows y WHERE y.follower_user_id=u.id AND y.followed_user_id=$2) AS follows_you FROM reel_user_follows f JOIN users u ON u.id=f.follower_user_id WHERE f.followed_user_id=$1 ORDER BY f.created_at DESC,u.id DESC LIMIT $3 OFFSET $4`
	if kind == "following" {
		query = `SELECT u.id,u.name, EXISTS(SELECT 1 FROM reel_user_follows x WHERE x.follower_user_id=$2 AND x.followed_user_id=u.id),EXISTS(SELECT 1 FROM reel_user_follows y WHERE y.follower_user_id=u.id AND y.followed_user_id=$2) FROM reel_user_follows f JOIN users u ON u.id=f.followed_user_id WHERE f.follower_user_id=$1 ORDER BY f.created_at DESC,u.id DESC LIMIT $3 OFFSET $4`
	}
	rows, err := h.DB.Query(r.Context(), query, target, viewer, limit, offset)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	defer rows.Close()
	items := make([]map[string]any, 0)
	for rows.Next() {
		var id int64
		var name string
		var following, followsYou bool
		if err = rows.Scan(&id, &name, &following, &followsYou); err != nil {
			reelSocialFailure(w, err)
			return
		}
		items = append(items, map[string]any{"user_id": id, "name": name, "is_following": following, "follows_you": followsYou, "follow_back": followsYou && !following && viewer != id && viewer > 0})
	}
	if err = rows.Err(); err != nil {
		reelSocialFailure(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"items": items, "limit": limit, "offset": offset, "has_more": len(items) == limit})
}
func (h *ReelSocialHandler) Notifications(w http.ResponseWriter, r *http.Request) {
	id, ok := h.identity(w, r)
	if !ok {
		return
	}
	rows, err := h.DB.Query(r.Context(), `SELECT n.id,n.actor_user_id,u.name,n.created_at,n.read_at IS NOT NULL FROM reel_follow_notifications n JOIN users u ON u.id=n.actor_user_id WHERE n.recipient_user_id=$1 ORDER BY n.created_at DESC,n.id DESC LIMIT 50`, id)
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	defer rows.Close()
	items := make([]map[string]any, 0)
	for rows.Next() {
		var nid, actor int64
		var name string
		var created time.Time
		var read bool
		if err = rows.Scan(&nid, &actor, &name, &created, &read); err != nil {
			reelSocialFailure(w, err)
			return
		}
		items = append(items, map[string]any{"id": nid, "actor_user_id": actor, "actor_name": name, "created_at": created, "is_read": read})
	}
	if err = rows.Err(); err != nil {
		reelSocialFailure(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"items": items})
}

// Claim atomically marks one pending event as shown. Concurrent clients cannot claim it twice.
func (h *ReelSocialHandler) ClaimCelebration(w http.ResponseWriter, r *http.Request) {
	id, ok := h.identity(w, r)
	if !ok {
		return
	}
	var eventID, actorID int64
	var name, reason string
	err := h.DB.QueryRow(r.Context(), `WITH picked AS (SELECT id FROM reel_celebration_events WHERE recipient_user_id=$1 AND shown_at IS NULL ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED), claimed AS (UPDATE reel_celebration_events c SET shown_at=NOW() FROM picked WHERE c.id=picked.id RETURNING c.id,c.actor_user_id,c.reason) SELECT claimed.id,claimed.actor_user_id,u.name,claimed.reason FROM claimed JOIN users u ON u.id=claimed.actor_user_id`, id).Scan(&eventID, &actorID, &name, &reason)
	if errors.Is(err, pgx.ErrNoRows) {
		WriteJSON(w, http.StatusOK, map[string]any{"celebration": nil})
		return
	}
	if err != nil {
		reelSocialFailure(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"celebration": map[string]any{"id": eventID, "actor_user_id": actorID, "actor_name": name, "reason": reason}})
}
