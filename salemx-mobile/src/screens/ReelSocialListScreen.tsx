import {useCallback, useState} from "react";
import {useFocusEffect, useNavigation, useRoute, type RouteProp} from "@react-navigation/native";
import type {NativeStackNavigationProp} from "@react-navigation/native-stack";
import {ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View} from "react-native";
import {listReelSocial, type ReelSocialPerson} from "../api/reelSocial";
import {useAuth} from "../context/AuthContext";
import {ReelSocialFollowButton} from "../components/reels/ReelSocialFollowButton";
import type {RootStackParamList} from "../navigation/types";
import {useScreenTopSpacing} from "../components/layout/Screen";
export function ReelSocialListScreen(){
 const topPadding=useScreenTopSpacing();
 const nav=useNavigation<NativeStackNavigationProp<RootStackParamList>>();const route=useRoute<RouteProp<RootStackParamList,"ReelSocialList">>();const {userID,kind}=route.params;const {user,status}=useAuth();
 const [items,setItems]=useState<ReelSocialPerson[]>([]);const [loading,setLoading]=useState(true);const [more,setMore]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useFocusEffect(useCallback(()=>{let active=true;setLoading(true);void listReelSocial(userID,kind).then(r=>{if(active){setItems(r.items);setMore(r.has_more);setError("");}}).catch(()=>{if(active)setError("Could not load the list.");}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[userID,kind]));
 const loadMore=async()=>{if(!more||busy||loading)return;setBusy(true);try{const r=await listReelSocial(userID,kind,items.length);setItems(v=>[...v,...r.items.filter(p=>!v.some(x=>x.user_id===p.user_id))]);setMore(r.has_more);}catch{setError("Could not load more creators.");}finally{setBusy(false);}};
 return <View style={[styles.page,{paddingTop:topPadding}]}><Text style={styles.title}>{kind==="followers"?"Followers":"Following"}</Text>{loading?<ActivityIndicator color="#F97316"/>:<FlatList data={items} keyExtractor={p=>String(p.user_id)} onEndReached={()=>void loadMore()} onEndReachedThreshold={0.5} ListEmptyComponent={<Text style={styles.muted}>No users yet.</Text>} ListFooterComponent={busy?<ActivityIndicator color="#F97316"/>:null} renderItem={({item})=><View style={styles.row}><Pressable style={{flex:1}} onPress={()=>nav.navigate("ReelSocialProfile",{userID:item.user_id,name:item.name})}><Text style={styles.name}>{item.name}</Text><Text style={styles.muted}>{item.follows_you?"Follows you":"View Reels profile"}</Text></Pressable><ReelSocialFollowButton userID={item.user_id} ownUserID={user?.id} signedIn={status==="authenticated"} onLogin={()=>nav.navigate("LoginGate",{message:"Sign in to follow Reels creators."})}/></View>}/>}{!!error&&<Text style={styles.error}>{error}</Text>}</View>;
}
const styles=StyleSheet.create({page:{flex:1,backgroundColor:"#10141F",padding:18},title:{fontSize:24,color:"white",fontWeight:"800",marginBottom:18},row:{padding:14,marginBottom:10,backgroundColor:"#202736",borderRadius:14,flexDirection:"row",alignItems:"center",gap:10},name:{color:"white",fontWeight:"700",fontSize:16},muted:{color:"#B8C0CE",fontSize:12,marginTop:4},error:{color:"#FCA5A5"}});
