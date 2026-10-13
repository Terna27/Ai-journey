import AsyncStorage from '@react-native-async-storage/async-storage';
let account='';
export function setRecommendationAccount(value:string){account=value}
const key=(id:string)=>`@salemx:recommendation-exclusions:${id}`;
export async function excludedRecommendationIDs(){const owner=account;if(!owner)return [];try{const value=JSON.parse(await AsyncStorage.getItem(key(owner))??'[]');return account===owner&&Array.isArray(value)?value.filter(id=>Number.isSafeInteger(id)&&id>0) as number[]:[]}catch{return []}}
export async function setRecommendationExcluded(id:number,excluded:boolean){const owner=account;if(!owner)throw Error('Sign in to manage recommendations.');const ids=await excludedRecommendationIDs();if(account!==owner)throw Error('Account changed. Please try again.');const next=excluded?[...new Set([...ids,id])]:ids.filter(value=>value!==id);await AsyncStorage.setItem(key(owner),JSON.stringify(next));}
