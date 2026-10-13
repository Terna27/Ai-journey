import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { getPlaylistCollaboration, setPlaylistCollaboration, createPlaylistInvite, removePlaylistMember, leavePlaylist, type PlaylistCollaboration, type PlaylistInvite } from '../../api/playlists';
import { getAPIErrorMessage } from '../../api/errorMessages';
import { colors } from '../../theme';

type Props = { playlistID: number; name: string; onChanged: () => void; onLeft: () => void };
export function PlaylistCollaborationPanel({ playlistID, name, onChanged, onLeft }: Props) {
  const [state, setState] = useState<PlaylistCollaboration | null>(null);
  const [invite, setInvite] = useState<PlaylistInvite | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { setState(await getPlaylistCollaboration(playlistID)); }
    catch (err) { setError(getAPIErrorMessage(err, { fallback: 'Unable to load collaborators.' })); }
    finally { setLoading(false); }
  }, [playlistID]);
  useEffect(() => { let active=true; setLoading(true); setState(null); setInvite(null);
    void getPlaylistCollaboration(playlistID).then(result=>{if(active)setState(result)}).catch(err=>{if(active)setError(getAPIErrorMessage(err))}).finally(()=>{if(active)setLoading(false)});
    return()=>{active=false};
  }, [playlistID]);
  async function act(action: () => Promise<void>) {
    if (busy) return;setBusy(true);setError('');
    try { await action(); } catch (err) { setError(getAPIErrorMessage(err, { fallback: 'Unable to update collaboration.' })); }
    finally { setBusy(false); }
  }
  function disable() {
    Alert.alert('Stop collaboration?', 'This removes all collaborators and invalidates the invite code. Your playlist and songs stay saved.', [
      { text:'Cancel',style:'cancel' },{text:'Stop collaboration',style:'destructive',onPress:()=>void act(async()=>{await setPlaylistCollaboration(playlistID,false);setInvite(null);onChanged();})}
    ]);
  }
  function remove(userID: number, memberName: string) {
    Alert.alert('Remove collaborator?', `${memberName} will lose editing access. The current invite code will stop working.`,[
      {text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void act(async()=>{await removePlaylistMember(playlistID,userID);setInvite(null);await load();})}
    ]);
  }
  function leave() {
    Alert.alert('Leave playlist?', 'This playlist will leave your library. Songs you added stay in the playlist.',[
      {text:'Cancel',style:'cancel'},{text:'Leave',style:'destructive',onPress:()=>void act(async()=>{await leavePlaylist(playlistID);onLeft();})}
    ]);
  }
  return <View style={styles.panel}>
    <Text style={styles.title}>Collaborative playlist</Text>
    {loading && <ActivityIndicator color={colors.primaryOrange} />}
    {state && <>
      <Text style={styles.copy}>{state.enabled ? 'Collaborators can add songs. The owner manages the playlist and can remove songs.' : 'Enable collaboration to invite friends.'}</Text>
      {state.is_owner ? <>
        {!state.enabled ? <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={()=>void act(async()=>{await setPlaylistCollaboration(playlistID,true);onChanged();})}><Text style={styles.action}>Enable collaboration</Text></Pressable> : <>
          <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={()=>void act(async()=>{setInvite(await createPlaylistInvite(playlistID));})}><Text style={styles.action}>Create new invite code</Text></Pressable>
          <Text style={styles.copy}>New codes replace previous codes. Codes expire after 7 days; up to 50 collaborators can join.</Text>
          {invite && <View style={styles.codeBox}><Text selectable style={styles.code}>{invite.code}</Text><Text style={styles.copy}>Expires {new Date(invite.expires_at).toLocaleDateString()}</Text>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={()=>void act(async()=>{await Share.share({message:`Join “${name}” on Salem-X.\nInvite code: ${invite.code}\nOpen Library → Playlists → Join with an invite code.`})})}><Text style={styles.action}>Share invitation</Text></Pressable>
          </View>}
          <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={disable}><Text style={styles.danger}>Stop collaboration</Text></Pressable>
        </>}
      </> : <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={leave}><Text style={styles.danger}>Leave playlist</Text></Pressable>}
      {state.enabled && state.members.map(member=><View key={member.user_id} style={styles.member}><Text style={styles.copy}>{member.name}{member.is_owner?' · Owner':''}</Text>
        {state.is_owner && !member.is_owner && <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${member.name}`} disabled={busy} style={styles.button} onPress={()=>remove(member.user_id,member.name)}><Text style={styles.danger}>Remove</Text></Pressable>}
      </View>)}
    </>}
    {busy && <ActivityIndicator color={colors.primaryOrange} />}
    {error && <><Text accessibilityRole="alert" style={styles.danger}>{error}</Text><Pressable accessibilityRole="button" disabled={busy} onPress={()=>void load()} style={styles.button}><Text style={styles.action}>Retry</Text></Pressable></>}
  </View>;
}
const styles=StyleSheet.create({panel:{marginTop:20,padding:16,borderRadius:16,borderWidth:0,borderColor:"transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,backgroundColor:colors.surfaceElevated,gap:8},title:{color:colors.textPrimary,fontWeight:'800',fontSize:17},copy:{color:colors.textSecondary,lineHeight:20,fontSize:13},button:{minHeight:44,paddingHorizontal:8,justifyContent:'center'},action:{color:colors.primaryOrange,fontWeight:'800'},danger:{color:colors.error},codeBox:{padding:12,borderRadius:12,backgroundColor:colors.surface,gap:8},code:{color:colors.textPrimary,fontSize:15,letterSpacing:1},member:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',borderTopWidth:0,borderTopColor:"#E6BE55",paddingTop:8}});
