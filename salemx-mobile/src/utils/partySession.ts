import AsyncStorage from '@react-native-async-storage/async-storage';
export type SavedParty = {id:string;code?:string};
const key=(userID:number)=>`@salemx:party:${userID}`;
export async function readPartySession(userID:number):Promise<SavedParty|null>{try{const raw=await AsyncStorage.getItem(key(userID));if(!raw)return null;const value=JSON.parse(raw) as SavedParty;return /^[a-f0-9]{32}$/.test(value.id)?value:null}catch{return null}}
export const savePartySession=(userID:number,value:SavedParty)=>AsyncStorage.setItem(key(userID),JSON.stringify(value));
export const clearPartySession=(userID:number)=>AsyncStorage.removeItem(key(userID));
