import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/layout/Screen';
import { getMusic } from '../../api/music';
import { createListeningParty, joinListeningParty } from '../../api/listeningParties';
import { getAPIErrorMessage } from '../../api/errorMessages';
import { usePlayback } from '../../context/PlaybackContext';
import { useAuth } from '../../context/AuthContext';
import type { MusicTrack } from '../../types/music';
import type { RootStackParamList } from '../../navigation/types';
import { readPartySession, type SavedParty } from '../../utils/partySession';
import { colors } from '../../theme';
type Props=NativeStackScreenProps<RootStackParamList,'ListeningParties'>;
export function ListeningPartiesScreen({navigation}:Props){
 const {user,status}=useAuth();const playback=usePlayback();const [saved,setSaved]=useState<SavedParty|null>(null);const [title,setTitle]=useState('Listening with friends');const [code,setCode]=useState('');const [search,setSearch]=useState('');const [tracks,setTracks]=useState<MusicTrack[]>([]);const [selected,setSelected]=useState<MusicTrack[]>([]);const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(false);const [error,setError]=useState('');
 useEffect(()=>{let active=true;if(user)void readPartySession(Number(user.id)).then(value=>{if(active)setSaved(value)});return()=>{active=false}},[user?.id]);
 useEffect(()=>{let active=true;setLoading(true);const timer=setTimeout(()=>{void getMusic({search:search.trim(),limit:20}).then(data=>{if(active)setTracks(data)}).catch(err=>{if(active)setError(getAPIErrorMessage(err))}).finally(()=>{if(active)setLoading(false)})},300);return()=>{active=false;clearTimeout(timer)}},[search]);
 async function create(){if(busy)return;if(!title.trim()||!selected.length){setError('Name your party and select at least one song.');return}setBusy(true);setError('');try{const room=await createListeningParty(title.trim(),selected.map(track=>track.id));navigation.replace('ListeningParty',room)}catch(err){setError(getAPIErrorMessage(err))}finally{setBusy(false)}}
 async function join(){if(busy)return;if(!/^[a-fA-F0-9]{32}$/.test(code.trim())){setError('Paste the 32-character party code.');return}setBusy(true);setError('');try{const room=await joinListeningParty(code.trim());navigation.replace('ListeningParty',room)}catch(err){setError(getAPIErrorMessage(err))}finally{setBusy(false)}}
 function select(track:MusicTrack){setSelected(current=>current.some(song=>song.id===track.id)?current.filter(song=>song.id!==track.id):current.length<50?[...current,track]:current)}
 if(status!=='authenticated'||!user?.email_verified)return <Screen><Text style={styles.title}>Listening parties</Text><Text style={styles.copy}>Sign in with a verified account to host or join a party.</Text></Screen>;
 return <Screen><Text style={styles.title}>Listening parties</Text><Text style={styles.copy}>The host controls the music. Keep the party screen open and the app in the foreground to stay synchronized. Rooms last up to 6 hours.</Text>
  {saved&&<Pressable accessibilityRole="button" disabled={busy} onPress={()=>navigation.replace('ListeningParty',saved)} style={styles.button}><Text style={styles.action}>Return to my party</Text></Pressable>}
  {error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  <View style={styles.panel}><Text style={styles.heading}>Join friends</Text><TextInput accessibilityLabel="Party invite code" style={styles.input} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} editable={!busy} placeholder="Paste party code" placeholderTextColor={colors.textMuted}/><Pressable accessibilityRole="button" disabled={busy} onPress={()=>void join()} style={styles.button}><Text style={styles.action}>{busy?'Please wait…':'Join party'}</Text></Pressable></View>
  <View style={styles.panel}><Text style={styles.heading}>Host a party</Text><TextInput accessibilityLabel="Party name" style={styles.input} value={title} onChangeText={setTitle} maxLength={80} editable={!busy}/>
  <Text style={styles.copy}>Selected {selected.length}/50 songs. Songs play in the order selected.</Text>
  {playback.queue.length>0&&<Pressable accessibilityRole="button" disabled={busy} onPress={()=>setSelected(playback.queue.filter((track,index,all)=>track.audio_url.trim()&&all.findIndex(item=>item.id===track.id)===index).slice(0,50))} style={styles.button}><Text style={styles.action}>Use my current queue</Text></Pressable>}
  {selected.map((track,index)=><Pressable accessibilityRole="button" key={track.id} disabled={busy} onPress={()=>select(track)} style={styles.row}><Text style={styles.copy}>{index+1}. {track.song_title} · Remove</Text></Pressable>)}
  <Pressable accessibilityRole="button" disabled={busy||!selected.length} onPress={()=>void create()} style={styles.button}><Text style={styles.action}>Create party</Text></Pressable>
  <TextInput accessibilityLabel="Search party songs" placeholder="Search songs or artists" placeholderTextColor={colors.textMuted} style={styles.input} value={search} onChangeText={setSearch}/>{loading&&<ActivityIndicator color={colors.primaryOrange}/>}
  {tracks.map(track=><Pressable accessibilityRole="button" accessibilityLabel={`Select ${track.song_title}`} key={track.id} disabled={busy} onPress={()=>select(track)} style={styles.row}><Text style={styles.song}>{track.song_title}</Text><Text style={styles.copy}>{track.artist_name} · {selected.some(item=>item.id===track.id)?'Selected ✓':'Add +'}</Text></Pressable>)}
  </View></Screen>;
}
const styles=StyleSheet.create({title:{color:colors.textPrimary,fontSize:27,fontWeight:'800'},heading:{color:colors.textPrimary,fontSize:19,fontWeight:'800'},copy:{color:colors.textSecondary,lineHeight:21},panel:{borderWidth:1,borderColor:colors.border,borderRadius:16,padding:16,gap:10,marginTop:18},input:{color:colors.textPrimary,borderWidth:1,borderColor:colors.border,borderRadius:10,padding:12,minHeight:48},button:{minHeight:48,justifyContent:'center',paddingHorizontal:8},action:{color:colors.primaryOrange,fontWeight:'800'},error:{color:colors.error,marginVertical:12},row:{paddingVertical:12,borderBottomWidth:1,borderBottomColor:colors.border},song:{color:colors.textPrimary,fontWeight:'700'}});
