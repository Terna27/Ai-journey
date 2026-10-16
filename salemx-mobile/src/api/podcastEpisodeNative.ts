import {uploadAsync,FileSystemUploadType} from 'expo-file-system/legacy';
import {env} from '../config/env';
import {APIError,type APIErrorPayload,isExplicitAuthRevocation} from './errors';
import {readAccessToken,refreshAccessTokenOnce,invalidateSession} from '../auth/sessionManager';
import type {PodcastEpisode} from '../types/podcast';
export async function uploadPodcastEpisodeFile(id:number,uri:string,mimeType:string,field:'audio'|'artwork'):Promise<PodcastEpisode>{
 let token=readAccessToken();
 for(let attempt=0;attempt<2;attempt++){
  if(!token)throw new Error('Sign in again before uploading.');
  let result;try{result=await uploadAsync(`${env.apiUrl}/api/v1/me/podcast-episodes/${id}/media`,uri,{httpMethod:'PATCH',uploadType:FileSystemUploadType.MULTIPART,fieldName:field,mimeType,headers:{Authorization:`Bearer ${token}`,Accept:'application/json'}})}catch{throw new Error(`Could not transfer ${field}. Your episode draft is saved; check your connection and retry.`)}
  let payload:APIErrorPayload&Partial<PodcastEpisode>={};try{payload=JSON.parse(result.body)}catch{}
  if(result.status>=200&&result.status<300){if(typeof payload.id!=='number')throw new Error('Unexpected upload response.');return payload as PodcastEpisode}
  if(result.status===401&&payload.error?.code==='INVALID_TOKEN'&&attempt===0){let refreshErr:unknown=null;try{token=await refreshAccessTokenOnce()}catch(e){token=null;refreshErr=e}if(!token){if(isExplicitAuthRevocation(refreshErr))await invalidateSession();if(refreshErr instanceof Error)throw refreshErr;throw new Error('Your session expired. Sign in again.');}continue}
  throw new APIError({status:result.status,code:payload.error?.code??'UPLOAD_FAILED',message:payload.error?.message??`Could not upload ${field} (HTTP ${result.status}).`,payload});
 }throw new Error('Your session expired. Sign in again.');
}
