import { apiRequest, authApi } from "./client";

export type ReelSocialStatus = {
  user_id: number;
  follower_count: number;
  following_count: number;
  is_following: boolean;
  follows_you: boolean;
  follow_back: boolean;
};
export type ReelSocialPerson = {
  user_id: number;
  name: string;
  is_following: boolean;
  follows_you: boolean;
  follow_back: boolean;
};
export type ReelSocialNotification = {
  id: number;
  actor_user_id: number;
  actor_name: string;
  created_at: string;
  is_read: boolean;
};
export type ReelCelebration = {
  id: number;
  actor_user_id: number;
  actor_name: string;
  reason: "VERIFIED_ARTIST" | "LARGE_REEL_CREATOR";
};
export const getReelSocial = (id: number) => apiRequest<ReelSocialStatus>(`/api/v1/reels-social/users/${id}/social`, {method: "GET", authenticated: true});
export const followReelUser = (id: number) => authApi.post<ReelSocialStatus>(`/api/v1/reels-social/users/${id}/follow`);
export const unfollowReelUser = (id: number) => authApi.delete<ReelSocialStatus>(`/api/v1/reels-social/users/${id}/follow`);
export const listReelSocial = (id: number, kind: "followers" | "following", offset = 0) => apiRequest<{items: ReelSocialPerson[]; has_more: boolean}>(`/api/v1/reels-social/users/${id}/${kind}?limit=20&offset=${offset}`, {method: "GET", authenticated: true});
export const getReelFollowNotifications = () => authApi.get<{items: ReelSocialNotification[]}>("/api/v1/me/reels/follow-notifications");
export const claimReelCelebration = () => authApi.post<{celebration: ReelCelebration | null}>("/api/v1/me/reels/celebrations/claim");
