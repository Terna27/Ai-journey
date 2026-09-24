package models

import "time"

type ReelCommentAuthor struct {
	UserID int64  `json:"user_id"`
	Name   string `json:"name"`

	Avatar *string `json:"avatar,omitempty"`
}

type ReelCommentReplyTo struct {
	CommentID int64  `json:"comment_id"`
	UserID    int64  `json:"user_id"`
	Name      string `json:"name"`

	Avatar   *string `json:"avatar,omitempty"`
	ArtistID *int64  `json:"artist_id,omitempty"`
}

type ReelComment struct {
	ID int64 `json:"id"`

	ReelID int64 `json:"reel_id"`
	UserID int64 `json:"user_id"`

	ParentCommentID *int64 `json:"parent_comment_id,omitempty"`

	ReplyTo *ReelCommentReplyTo `json:"reply_to,omitempty"`

	Body string `json:"body"`

	Author ReelCommentAuthor `json:"author"`

	Deleted bool `json:"deleted"`
	Edited  bool `json:"edited"`

	ReactionCounts map[string]int64 `json:"reaction_counts,omitempty"`

	ViewerReaction *string `json:"viewer_reaction,omitempty"`

	Replies []ReelComment `json:"replies,omitempty"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type ReelCommentsResponse struct {
	Items []ReelComment `json:"items"`

	NextCursor *int64 `json:"next_cursor,omitempty"`
	HasMore    bool   `json:"has_more"`
}

type ReelCommentReactionState struct {
	Counts map[string]int64 `json:"counts"`

	ViewerReaction *string `json:"viewer_reaction,omitempty"`

	Total int64 `json:"total"`
}

type ReelCommentReactor struct {
	UserID int64  `json:"user_id"`
	Name   string `json:"name"`

	Avatar   *string `json:"avatar,omitempty"`
	ArtistID *int64  `json:"artist_id,omitempty"`
}

type ReelCommentReactorsResponse struct {
	ReactionType string               `json:"reaction_type"`
	Count        int64                `json:"count"`
	Users        []ReelCommentReactor `json:"users"`
}

type ReelShareResult struct {
	ShareCount int64 `json:"share_count"`
}
