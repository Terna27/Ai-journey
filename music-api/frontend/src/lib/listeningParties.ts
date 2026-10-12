import { request, readStoredAccessToken } from './api';
import type { Music } from '../types/music';
export type Party = {
 code: string; name: string; host_id: number; queue: number[]; index: number;
 playing: boolean; position: number; anchor_ms: number; revision: number; closed: boolean;
 members: { user_id: number; name: string; seen_ms: number }[];
 messages: { id: number; user_id: number; name: string; text: string; reaction: boolean; sent_ms: number }[];
};
export type PartySnapshot = { party: Party; tracks: Music[]; position: number; server_ms: number };
export type PartyCommand = { action: string; text?: string; position?: number; track_id?: number; index?: number; revision?: number };
export function partyRequest(path: string, method = 'GET', body?: object, signal?: AbortSignal) {
 return request<PartySnapshot>(`/listening-parties${path}`, {
  method, signal, headers: { Authorization: `Bearer ${readStoredAccessToken() ?? ''}`, 'Content-Type': 'application/json' },
  ...(body ? { body: JSON.stringify(body) } : {}),
 });
}
