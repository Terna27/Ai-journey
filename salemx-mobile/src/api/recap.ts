import {apiRequest} from './client';
export type RecapItem={id?:number;label:string;artist?:string;image?:string;listened_ms:number;plays:number};
export type ListeningRecap={month:string;timezone:string;listened_ms:number;sessions:number;songs:number;top_songs:RecapItem[];top_artists:RecapItem[];top_genres:RecapItem[]};
export function getListeningRecap(month:string,timezone:string,signal?:AbortSignal){return apiRequest<ListeningRecap>(`/api/v1/me/listening-recap?${new URLSearchParams({month,timezone})}`,{method:'GET',authenticated:true,signal})}
