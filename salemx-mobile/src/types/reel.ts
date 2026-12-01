export type ReelVisibility = "PUBLIC" | "FOLLOWERS" | "PRIVATE";

export type ReelProcessingStatus =
  "PENDING" | "PROCESSING" | "READY" | "FAILED";

export type ReelModerationStatus =
  "PENDING" | "APPROVED" | "REJECTED" | "BLOCKED";

export type Reel = {
  id: number;
  creator_user_id: number;
  artist_id?: number | null;

  video_url: string;
  poster_url?: string | null;
  caption?: string | null;

  music_id?: number | null;
  podcast_episode_id?: number | null;
  live_session_id?: string | null;

  duration_ms: number;

  music_start_ms?: number | null;
  music_end_ms?: number | null;
  music_volume: number;
  original_audio_volume: number;
  original_audio_muted: boolean;

  visibility: ReelVisibility;
  processing_status: ReelProcessingStatus;
  moderation_status: ReelModerationStatus;

  published_at?: string | null;

  view_count: number;
  like_count: number;
  comment_count: number;
  save_count: number;
  share_count: number;

  created_at: string;
  updated_at: string;
};

export type ReelCreatorSummary = {
  user_id: number;
  name: string;
  avatar?: string | null;
};

export type ReelArtistSummary = {
  id: number;
  name: string;
  profile_image_url?: string | null;
};

export type ReelMusicSummary = {
  id: number;
  title: string;
  artist_name: string;
  image_url?: string | null;
  audio_url?: string | null;
};

export type ReelViewerState = {
  liked: boolean;
  saved: boolean;
  followed_creator: boolean;
};

export type ReelLiveBroadcast = {
  session_id: string;
  status: "LIVE" | "SCHEDULED";
  title: string;
  episode_id: number;
  episode_title: string;
  podcast_title: string;
  artwork_url?: string | null;
  scheduled_start_at: string;
  total_listener_entries: number;
};

import type { AdDeliveryItem } from "./ads";

export type ReelFeedItem = {
  reel: Reel;
  creator?: ReelCreatorSummary | null;
  artist?: ReelArtistSummary | null;
  music?: ReelMusicSummary | null;
  viewer: ReelViewerState;
  is_sponsored?: boolean;
  ad?: AdDeliveryItem;
  live_broadcast?: ReelLiveBroadcast | null;
};

export type ReelFeedResponse = {
  items: ReelFeedItem[];
  next_cursor?: string | null;
  has_more: boolean;
};

export type ReelEngagementState = {
  liked: boolean;
  saved: boolean;
  like_count: number;
  save_count: number;
};

export type ReelViewSession = {
  id: number;
  reel_id: number;
  user_id?: number | null;
  session_id: string;
  duration_ms: number;
  watched_ms: number;
  position_ms: number;
  completed: boolean;
  replay_count: number;
  counted_view: boolean;
  qualified_at?: string | null;
  started_at: string;
  last_progress_at: string;
  created_at: string;
  updated_at: string;
};

export type ReelViewProgressInput = {
  session_id: string;
  duration_ms: number;
  watched_ms: number;
  position_ms: number;
};

export type ReelCommentAuthor = {
  user_id: number;
  name: string;
  avatar?: string | null;
};

export type ReelCommentReactionType =
  "LOVE" | "LIKE" | "LAUGH" | "FIRE" | "WOW" | "SAD";

export type ReelCommentReplyTo = {
  comment_id: number;
  user_id: number;
  name: string;
  avatar?: string | null;
  artist_id?: number | null;
};

export type ReelComment = {
  id: number;
  reel_id: number;
  user_id: number;
  parent_comment_id?: number | null;
  reply_to?: ReelCommentReplyTo | null;
  body: string;
  author: ReelCommentAuthor;

  deleted: boolean;
  edited: boolean;

  reaction_counts?: Partial<Record<ReelCommentReactionType, number>>;
  viewer_reaction?: ReelCommentReactionType | null;

  replies?: ReelComment[];

  created_at: string;
  updated_at: string;
};

export type ReelCommentsResponse = {
  items: ReelComment[];
  next_cursor?: number | null;
  has_more: boolean;
};

export type ReelCommentReactionState = {
  counts: Partial<Record<ReelCommentReactionType, number>>;
  viewer_reaction?: ReelCommentReactionType | null;
  total: number;
};

export type ReelCommentReactor = {
  user_id: number;
  name: string;
  avatar?: string | null;
  artist_id?: number | null;
};

export type ReelCommentReactorsResponse = {
  reaction_type: ReelCommentReactionType;
  count: number;
  users: ReelCommentReactor[];
};

export type ReelShareResult = {
  share_count: number;
};
