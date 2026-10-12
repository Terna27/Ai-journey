import {apiRequest,authApi} from './client';
export type TriviaState={id:string;mode:'solo'|'friends';round:number;score:number;finished:boolean;choices:{id:number;title:string}[];audio_url?:string;deadline:string|null;server_time:string;expires_at:string;players:{id:number;name:string;score:number;rounds:number}[]};
export type TriviaResult={round:number;correct:boolean;correct_title:string;score:number;finished:boolean};
export const createTrivia=(mode:'solo'|'friends')=>authApi.post<{id:string;code:string}>('/api/v1/trivia',{mode});
export const joinTrivia=(code:string)=>authApi.post<{id:string}>('/api/v1/trivia/join',{code});
export const getTrivia=(id:string,signal?:AbortSignal)=>apiRequest<TriviaState>(`/api/v1/trivia/${id}`,{method:'GET',authenticated:true,signal});
export const startTrivia=(id:string,signal?:AbortSignal)=>apiRequest<TriviaState>(`/api/v1/trivia/${id}/start`,{method:'POST',authenticated:true,signal});
export const answerTrivia=(id:string,round:number,choice_id:number)=>authApi.post<TriviaResult>(`/api/v1/trivia/${id}/answer`,{round,choice_id});
