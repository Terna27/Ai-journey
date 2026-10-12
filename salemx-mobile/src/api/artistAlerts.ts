import {apiRequest,authApi} from './client';
export type ArtistAlert={id:string;kind:'release'|'live';artist:string;title:string;at:string;read:boolean;release_id:number;session_id:string;episode_id:number;podcast_title:string;artwork:string;live:boolean};
export type ArtistAlertFeed={items:ArtistAlert[];unread:number;releases:boolean;live:boolean};
export const getArtistAlerts=(signal?:AbortSignal)=>apiRequest<ArtistAlertFeed>('/api/v1/me/artist-alerts',{method:'GET',authenticated:true,signal});
export const readArtistAlert=(id:string)=>authApi.post<void>('/api/v1/me/artist-alerts/read',{id});
export const setArtistAlerts=(releases:boolean,live:boolean)=>authApi.put<void>('/api/v1/me/artist-alerts/preferences',{releases,live});
