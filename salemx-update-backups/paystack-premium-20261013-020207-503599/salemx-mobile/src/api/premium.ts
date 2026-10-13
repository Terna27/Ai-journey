import {authApi} from './client';
export type PremiumStatus={active:boolean;expires_at:string|null;auto_renew:boolean;state:string};
export type PremiumConfig={enabled:boolean;account_id:string;monthly_product:string;annual_product:string;package_name:string};
export const getPremiumStatus=()=>authApi.get<PremiumStatus>('/api/v1/me/premium');
export const getPremiumConfig=()=>authApi.get<PremiumConfig>('/api/v1/premium/config');
export const verifyPremiumPurchase=(purchase_token:string)=>authApi.post<PremiumStatus>('/api/v1/me/premium/verify',{purchase_token});
