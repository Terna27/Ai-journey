import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { joinPlaylist } from '../../api/playlists';
import { getAPIErrorMessage } from '../../api/errorMessages';
import { colors } from '../../theme';
export function JoinPlaylistPanel({ onJoined }: { onJoined: (id: number) => void }) {
  const [code,setCode]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  async function join(){if(busy)return;const normalized=code.trim();if(!/^[a-fA-F0-9]{32}$/.test(normalized)){setError('Paste the 32-character invite code.');return}
    setBusy(true);setError('');try{const result=await joinPlaylist(normalized);setCode('');onJoined(result.playlist_id)}catch(err){setError(getAPIErrorMessage(err,{fallback:'Unable to join this playlist.'}))}finally{setBusy(false)}
  }
  return <View style={styles.panel}><Text style={styles.title}>Join with an invite code</Text><Text style={styles.copy}>Ask the playlist owner for their code.</Text>
    <TextInput accessibilityLabel="Playlist invite code" placeholder="Paste invite code" placeholderTextColor={colors.textMuted} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} editable={!busy} style={styles.input} />
    {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>void join()} style={styles.button}><Text style={styles.action}>{busy?'Joining…':'Join playlist'}</Text></Pressable>
  </View>;
}
const styles=StyleSheet.create({panel:{marginVertical:20,padding:16,borderRadius:10,borderWidth:0,borderColor:"transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,gap:8},title:{color:colors.textPrimary,fontWeight:'800',fontSize:17},copy:{color:colors.textSecondary,fontSize:13},input:{color:colors.textPrimary,borderWidth:0,borderColor:"transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,borderRadius:10,padding:12,minHeight:48},button:{minHeight:44,justifyContent:'center'},action:{color:colors.primaryOrange,fontWeight:'800'},error:{color:colors.error}});
