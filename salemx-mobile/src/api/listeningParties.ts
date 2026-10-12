import { apiRequest, authApi } from './client';
import type { MusicTrack } from '../types/music';
export type PartyEvent = { count?:number; id:number;user_id:number;name:string;kind:'chat'|'reaction';body:string;created_at:string };
export type ListeningParty = { social?:PartySocial; id:string;title:string;host_user_id:number;queue:MusicTrack[];current_index:number;position_ms:number;is_playing:boolean;revision:number;server_time:string;expires_at:string|null;host_connected:boolean;members:{user_id:number;name:string;is_host:boolean}[];events:PartyEvent[] };
export type PartyControl = {kind:'play'|'pause'|'seek'|'next'|'previous'|'select';revision:number;position_ms?:number;index?:number};
const base='/api/v1/listening-parties';
export const createListeningParty=(title:string,queue:number[],options?:{mode:'host'|'timed';duration_minutes?:number})=>authApi.post<{id:string;code:string}>(base,{title,queue_ids:queue,...options});
export const joinListeningParty=(code:string)=>authApi.post<{id:string}>(`${base}/join`,{code});
export const getListeningParty=(id:string,signal?:AbortSignal)=>apiRequest<ListeningParty>(`${base}/${id}`,{method:'GET',authenticated:true,signal});
export const controlListeningParty=(id:string,control:PartyControl)=>authApi.post<void>(`${base}/${id}/control`,control);
export const inviteToListeningParty=(id:string)=>authApi.post<{code:string}>(`${base}/${id}/invite`);
export const sendPartyEvent=(id:string,kind:'chat'|'reaction',body:string)=>authApi.post<void>(`${base}/${id}/events`,{kind,body});
export const leaveListeningParty=(id:string,signal?:AbortSignal)=>apiRequest<void>(`${base}/${id}/membership`,{method:'DELETE',authenticated:true,signal});

export type PartySocialAction={bursts?:{emoji:string;count:number}[];kind:'burst'|'request'|'approve'|'reject'|'vote'|'typing'|'pin'|'handover'|'remove';track_id?:number;request_id?:string;user_id?:number;text?:string;revision?:number};
export type PartySocial={requests?:{id:string;user_id:number;name:string;track_id:number;title:string}[];pinned?:string;typing?:Record<string,number>;votes?:number[]};
export const partySocialAction=(id:string,action:PartySocialAction)=>authApi.post<void>(`${base}/${id}/social`,action);
