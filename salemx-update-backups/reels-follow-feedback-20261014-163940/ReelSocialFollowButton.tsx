import {useCallback, useEffect, useState} from "react";
import {Pressable, StyleSheet, Text} from "react-native";
import {followReelUser, getReelSocial, unfollowReelUser} from "../../api/reelSocial";

type Props = {userID: number; ownUserID?: number | null; signedIn: boolean; onLogin: () => void};
export function ReelSocialFollowButton({userID, ownUserID, signedIn, onLogin}: Props) {
  const [following, setFollowing] = useState(false);
  const [followsYou, setFollowsYou] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const s = await getReelSocial(userID);
      setFollowing(s.is_following);
      setFollowsYou(s.follows_you);
      setLoaded(true);
    } catch {setLoaded(false);}
  }, [userID]);
  useEffect(() => {let active=true; void getReelSocial(userID).then(s=>{if(active){setFollowing(s.is_following);setFollowsYou(s.follows_you);setLoaded(true);}}).catch(()=>{if(active)setLoaded(false);});return()=>{active=false;};},[userID]);
  if (!userID || (signedIn && ownUserID === userID)) return null;
  return <Pressable accessibilityRole="button" disabled={busy} onPress={async(event)=>{
    event.stopPropagation();
    if (!signedIn) {onLogin();return;}
    if (busy) return;
    setBusy(true);
    try {const s=following?await unfollowReelUser(userID):await followReelUser(userID);setFollowing(s.is_following);setFollowsYou(s.follows_you);}
    catch {await refresh();}
    finally {setBusy(false);}
  }} style={[styles.button, following && styles.following]}>
    <Text style={styles.label}>{busy?"...":following?"Following":followsYou?"Follow back":loaded?"Follow":"Follow"}</Text>
  </Pressable>;
}
const styles=StyleSheet.create({button:{paddingHorizontal:13,paddingVertical:8,borderRadius:20,backgroundColor:"#F97316",minWidth:75,alignItems:"center"},following:{backgroundColor:"#475569"},label:{color:"#FFFFFF",fontWeight:"700",fontSize:12}});
