import {useCallback, useState} from "react";
import {useFocusEffect, useNavigation, useRoute, type RouteProp} from "@react-navigation/native";
import type {NativeStackNavigationProp} from "@react-navigation/native-stack";
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View} from "react-native";
import {getReelSocial, followReelUser, unfollowReelUser, type ReelSocialStatus} from "../api/reelSocial";
import {useAuth} from "../context/AuthContext";
import type {RootStackParamList} from "../navigation/types";
import {useScreenTopSpacing} from "../components/layout/Screen";
export function ReelSocialProfileScreen(){
 const topPadding=useScreenTopSpacing();
 const nav=useNavigation<NativeStackNavigationProp<RootStackParamList>>();
 const route=useRoute<RouteProp<RootStackParamList,"ReelSocialProfile">>();
 const {user,status}=useAuth(); const {userID,name}=route.params;
 const [social,setSocial]=useState<ReelSocialStatus|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useFocusEffect(useCallback(()=>{let active=true;void getReelSocial(userID).then(s=>{if(active){setSocial(s);setError("");}}).catch(()=>{if(active)setError("Unable to load this Reels profile.");});return()=>{active=false;};},[userID]));
 const self=Number(user?.id)===userID;
 const toggle=async()=>{if(status!=="authenticated"){nav.navigate("LoginGate",{message:"Sign in to follow Reels creators."});return;}if(busy||!social)return;setBusy(true);try{setSocial(social.is_following?await unfollowReelUser(userID):await followReelUser(userID));}catch{setError("Could not update follow. Try again.");}finally{setBusy(false);}};
 return <ScrollView contentContainerStyle={[styles.page,{paddingTop:topPadding}]}><Text style={styles.heading}>{name?.trim()||`Creator #${userID}`}</Text><Text style={styles.sub}>Salemx Reels profile</Text>{!social?<ActivityIndicator color="#F97316"/>:<><View style={styles.row}><Pressable onPress={()=>nav.navigate("ReelSocialList",{userID,kind:"followers",name})} style={styles.stat}><Text style={styles.num}>{social.follower_count}</Text><Text style={styles.sub}>Followers</Text></Pressable><Pressable onPress={()=>nav.navigate("ReelSocialList",{userID,kind:"following",name})} style={styles.stat}><Text style={styles.num}>{social.following_count}</Text><Text style={styles.sub}>Following</Text></Pressable></View>{!self&&<Pressable disabled={busy} onPress={()=>void toggle()} style={styles.action}><Text style={styles.actionText}>{busy?"Please wait...":social.is_following?"Following":social.follow_back?"Follow back":"Follow"}</Text></Pressable>}{social.follows_you&&!self&&<Text style={styles.sub}>Follows you</Text>}</>}{!!error&&<Text style={styles.error}>{error}</Text>}</ScrollView>;
}
const styles=StyleSheet.create({page:{flexGrow:1,backgroundColor:"#10141F",padding:24,alignItems:"center",gap:20},heading:{color:"white",fontSize:26,fontWeight:"800"},sub:{color:"#B8C0CE",fontSize:14},row:{flexDirection:"row",gap:16},stat:{padding:20,alignItems:"center",backgroundColor:"#202736",borderRadius:14,minWidth:130},num:{color:"white",fontSize:22,fontWeight:"800"},action:{backgroundColor:"#F97316",paddingVertical:14,paddingHorizontal:48,borderRadius:24},actionText:{color:"white",fontWeight:"800"},error:{color:"#FCA5A5"}});
