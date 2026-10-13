import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getMusic } from '../../api/music';
import { addTrackToPlaylist } from '../../api/playlists';
import { getAPIErrorMessage } from '../../api/errorMessages';
import type { MusicTrack } from '../../types/music';
import { colors } from '../../theme';
type Props={visible:boolean;playlistID:number;existingIDs:number[];onAdded:(track:MusicTrack)=>void;onClose:()=>void};
export function AddPlaylistSongsSheet({visible,playlistID,existingIDs,onAdded,onClose}:Props){
 const [search,setSearch]=useState('');const [tracks,setTracks]=useState<MusicTrack[]>([]);const [loading,setLoading]=useState(false);const [busy,setBusy]=useState<number|null>(null);const [error,setError]=useState('');const insets=useSafeAreaInsets();
 useEffect(()=>{if(!visible)return;let active=true;setLoading(true);setError('');const timer=setTimeout(()=>{
  void getMusic({search:search.trim(),limit:30}).then(result=>{if(active)setTracks(result)}).catch(err=>{if(active)setError(getAPIErrorMessage(err))}).finally(()=>{if(active)setLoading(false)});
 },300);return()=>{active=false;clearTimeout(timer)}},[visible,search]);
 async function add(track:MusicTrack){if(busy!==null)return;setBusy(track.id);setError('');try{await addTrackToPlaylist(playlistID,track.id);onAdded(track)}catch(err){setError(getAPIErrorMessage(err,{fallback:'Unable to add this song.'}))}finally{setBusy(null)}}
 return <Modal visible={visible} animationType="slide" onRequestClose={()=>{if(busy===null)onClose()}}><View style={[styles.screen,{paddingTop:insets.top,paddingBottom:insets.bottom}]}>
  <View style={styles.heading}><Text style={styles.title}>Add songs</Text><Pressable accessibilityRole="button" disabled={busy!==null} onPress={onClose} style={styles.button}><Text style={styles.action}>Done</Text></Pressable></View>
  <TextInput accessibilityLabel="Search songs to add" placeholder="Search songs or artists" placeholderTextColor={colors.textMuted} value={search} onChangeText={setSearch} style={styles.input}/>
  {error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}{loading&&<ActivityIndicator color={colors.primaryOrange}/>}
  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>{tracks.map(track=><View key={track.id} style={styles.row}><View style={{flex:1}}><Text style={styles.song}>{track.song_title}</Text><Text style={styles.artist}>{track.artist_name}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Add ${track.song_title}`} disabled={busy!==null||existingIDs.includes(track.id)} onPress={()=>void add(track)} style={styles.button}><Text style={styles.action}>{existingIDs.includes(track.id)?'Added':busy===track.id?'Adding…':'Add'}</Text></Pressable></View>)}
   {!loading&&!tracks.length&&<Text style={styles.artist}>No matching songs.</Text>}
  </ScrollView>
 </View></Modal>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:colors.background,paddingHorizontal:20},heading:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},title:{color:colors.textPrimary,fontSize:22,fontWeight:'800'},button:{minHeight:44,justifyContent:'center',paddingHorizontal:12},action:{color:colors.primaryOrange,fontWeight:'800'},input:{color:colors.textPrimary,borderWidth:0,borderColor:"transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,borderRadius:12,padding:14,marginVertical:14},list:{paddingBottom:40},row:{minHeight:64,flexDirection:'row',alignItems:'center',borderBottomWidth:0,borderBottomColor:"#E6BE55",gap:12},song:{color:colors.textPrimary,fontSize:15,fontWeight:'700'},artist:{color:colors.textSecondary,fontSize:13},error:{color:colors.error,marginBottom:12}});
