import {useEffect, useRef, useState} from "react";
import {AccessibilityInfo, Pressable, StyleSheet, Text, View} from "react-native";
import {claimReelCelebration, type ReelCelebration} from "../../api/reelSocial";
export function ReelCelebrationOverlay({enabled}:{enabled:boolean}){
 const [event,setEvent]=useState<ReelCelebration|null>(null);const [reduceMotion,setReduceMotion]=useState(true);const checked=useRef(false);
 useEffect(()=>{let active=true;void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(active)setReduceMotion(v);}).catch(()=>{});return()=>{active=false;};},[]);
 useEffect(()=>{if(!enabled||checked.current)return;checked.current=true;let active=true;void claimReelCelebration().then(r=>{if(active)setEvent(r.celebration);}).catch(()=>{});return()=>{active=false;};},[enabled]);
 if(!event)return null;
 return <View pointerEvents="box-none" style={styles.overlay}><View style={styles.card}><Text style={styles.flowers}>{reduceMotion?"🌸":"🌸 🌺 🎊 🌷 ✨ 🌼"}</Text><Text style={styles.title}>A special new follower!</Text><Text style={styles.body}>{event.actor_name} followed you on Salemx Reels.</Text><Text style={styles.body}>{event.reason==="VERIFIED_ARTIST"?"Verified Salemx artist":"Popular Reels creator"}</Text><Pressable onPress={()=>setEvent(null)} style={styles.button}><Text style={styles.buttonText}>Celebrate!</Text></Pressable></View></View>;
}
const styles=StyleSheet.create({overlay:{...StyleSheet.absoluteFill,alignItems:"center",justifyContent:"center",backgroundColor:"#00000099",zIndex:100},card:{backgroundColor:"#25283C",padding:28,borderRadius:24,alignItems:"center",marginHorizontal:24},flowers:{fontSize:34},title:{fontSize:23,fontWeight:"800",color:"white",marginTop:12},body:{color:"#F4F4F5",fontSize:15,textAlign:"center",marginTop:10},button:{backgroundColor:"#F97316",borderRadius:20,paddingHorizontal:30,paddingVertical:12,marginTop:20},buttonText:{color:"white",fontWeight:"800"}});
