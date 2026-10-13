import {useEffect} from 'react';
import {useAuth} from '../../context/AuthContext';
import {setRecommendationAccount} from '../../utils/recommendationPreferences';
export function RecommendationAccount(){const {status,user}=useAuth();useEffect(()=>{setRecommendationAccount(status==='authenticated'?String(user?.id??''):'');return()=>setRecommendationAccount('')},[status,user?.id]);return null}
