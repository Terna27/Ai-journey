import {uploadAsync,FileSystemUploadType} from 'expo-file-system/legacy';
import {env} from '../config/env';
import {APIError,type APIErrorPayload,isExplicitAuthRevocation} from './errors';
import {readAccessToken,refreshAccessTokenOnce,invalidateSession} from '../auth/sessionManager';
import type {Podcast} from '../types/podcast';
export async function uploadPodcastArtworkNative(id:number,uri:string,mimeType:string):Promise<Podcast>{
 let token=readAccessToken();
 for(let attempt=0;attempt<2;attempt++){
  if(!token)throw new APIError({status:401,code:'AUTHENTICATION_REQUIRED',message:'Sign in again before uploading artwork.'});
  let result;
  try{result=await uploadAsync(`${env.apiUrl}/api/v1/me/podcasts/${id}/artwork`,uri,{httpMethod:'PATCH',uploadType:FileSystemUploadType.MULTIPART,fieldName:'artwork',mimeType,headers:{Authorization:`Bearer ${token}`,Accept:'application/json'}})}
  catch(err){throw new APIError({status:0,code:'ARTWORK_TRANSFER_FAILED',message:`The artwork file could not be transferred to the API. ${err instanceof Error?err.message:'Native upload failed.'}`})}
  let payload:APIErrorPayload&Partial<Podcast>={};try{payload=JSON.parse(result.body)}catch{}
  if(result.status>=200&&result.status<300){if(typeof payload.id!=='number')throw new APIError({status:result.status,code:'INVALID_UPLOAD_RESPONSE',message:'The upload server returned an unexpected response.'});return payload as Podcast}
  const code=payload.error?.code;
  if(result.status===401&&code==='INVALID_TOKEN'&&attempt===0){let refreshErr:unknown=null;try{token=await refreshAccessTokenOnce()}catch(e){token=null;refreshErr=e}if(!token){if(isExplicitAuthRevocation(refreshErr))await invalidateSession();if(refreshErr instanceof Error)throw refreshErr;throw new APIError({status:401,code:'SESSION_EXPIRED',message:'Your session expired. Sign in again.'})}continue}
  throw new APIError({status:result.status,code:code??'ARTWORK_UPLOAD_FAILED',message:payload.error?.message??payload.message??`Artwork upload failed (HTTP ${result.status}).`,payload});
 }
 throw new APIError({status:401,code:'SESSION_EXPIRED',message:'Sign in again before uploading artwork.'});
}
