import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/layout/Screen';
import { useAuth } from '../../context/AuthContext';
import { usePlayback } from '../../context/PlaybackContext';
import { controlListeningParty, getListeningParty, inviteToListeningParty, leaveListeningParty, sendPartyEvent, type ListeningParty, type PartyControl } from '../../api/listeningParties';
import { getAPIErrorMessage } from '../../api/errorMessages';
import { partyTargetSeconds, shouldApplyPartySnapshot } from '../../utils/partySync';
import { clearPartySession, savePartySession } from '../../utils/partySession';
import type { RootStackParamList } from '../../navigation/types';
import { colors } from '../../theme';
type Props=NativeStackScreenProps<RootStackParamList,'ListeningParty'>;
const reactions:Record<string,string>={love:'❤️',fire:'🔥',clap:'👏'};
export function ListeningPartyScreen({route,navigation}:Props){
 const {id}=route.params;const {user,status}=useAuth();const focused=useIsFocused();const playback=usePlayback();
 const [state,setState]=useState<ListeningParty|null>(null);const [code,setCode]=useState(route.params.code??'');const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [connected,setConnected]=useState(false);const [terminal,setTerminal]=useState(false);
 const latest=useRef<ListeningParty|null>(null);const actions=useRef(playback);actions.current=playback;const leaving=useRef(false);const commandBusy=useRef(false);const refreshRef=useRef<()=>Promise<void>>(async()=>{});const finishedRevision=useRef(0);const userID=Number(user?.id);
 const host=Boolean(state&&state.host_user_id===userID);
 useEffect(()=>{if(!focused||status!=='authenticated'||!user?.email_verified)return;let active=true;let timer:ReturnType<typeof setTimeout>|undefined;let controller:AbortController|null=null;let polling=false;let stopped=false;
  actions.current.enterParty();setConnected(false);setTerminal(false);latest.current=null;setState(null);
  void savePartySession(userID,{id,...(route.params.code?{code:route.params.code}:{})}).catch(()=>{});
  async function poll(){if(!active||leaving.current||polling||stopped||AppState.currentState!=='active')return;polling=true;controller=new AbortController();const requestController=controller;const timeout=setTimeout(()=>requestController.abort(),10000);const sent=Date.now();
   try{const result=await getListeningParty(id,requestController.signal);if(!active||leaving.current||AppState.currentState!=='active')return;if(shouldApplyPartySnapshot(latest.current,result)){latest.current=result;setState(result);await actions.current.syncParty({id,queue:result.queue,index:result.current_index,positionSeconds:partyTargetSeconds(result,Date.now()-sent),playing:result.is_playing});}if(active){setConnected(true);setError('')}}
   catch(err){if(active){actions.current.suspendParty();setConnected(false);setError(getAPIErrorMessage(err,{fallback:'Connection lost. Playback is paused while reconnecting.'}));const statusCode=(err as {status?:number}).status;if(statusCode===404||statusCode===410||statusCode===401||statusCode===403){stopped=true;setTerminal(true);void clearPartySession(userID).catch(()=>{})}}}
   finally{clearTimeout(timeout);polling=false;controller=null;}
  }
  async function tick(){await poll();if(active&&!stopped)timer=setTimeout(()=>void tick(),2000)}
  refreshRef.current=poll;void tick();const subscription=AppState.addEventListener('change',next=>{if(next!=='active'){controller?.abort();actions.current.suspendParty();setConnected(false)}else{void poll()}});
  return()=>{active=false;controller?.abort();if(timer)clearTimeout(timer);subscription.remove();refreshRef.current=async()=>{};actions.current.exitParty()};
 },[focused,id,status,userID,user?.email_verified,route.params.code]);
 async function leave(){if(leaving.current)return;leaving.current=true;actions.current.exitParty();const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),6000);try{await leaveListeningParty(id,controller.signal)}catch{}finally{clearTimeout(timeout)}await clearPartySession(userID).catch(()=>{});navigation.goBack()}
 useEffect(()=>navigation.addListener('beforeRemove',event=>{if(leaving.current)return;event.preventDefault();Alert.alert(host?'End party?':'Leave party?',host?'Ending the party stops shared playback for everyone.':'You will stop listening with this group.',[{text:'Stay',style:'cancel'},{text:host?'End party':'Leave',style:'destructive',onPress:()=>void leave()}])}),[navigation,host,id,userID]);
 const control=useCallback(async(kind:PartyControl['kind'],extra:Partial<PartyControl>={})=>{const current=latest.current;if(!current||current.host_user_id!==userID||commandBusy.current)return;commandBusy.current=true;setBusy(true);setError('');
  try{await controlListeningParty(id,{kind,revision:current.revision,...extra});await refreshRef.current()}
  catch(err){setError(getAPIErrorMessage(err));await refreshRef.current()}
  finally{commandBusy.current=false;setBusy(false)}
 },[id,userID]);
 useEffect(()=>{const current=latest.current;if(host&&connected&&playback.didJustFinish&&current?.is_playing&&playback.currentIndex===current.current_index&&finishedRevision.current!==current.revision){finishedRevision.current=current.revision;void control('next')}},[host,connected,playback.didJustFinish,playback.currentIndex,state?.revision,control]);
 async function event(kind:'chat'|'reaction',body:string){if(busy||!connected)return;setBusy(true);setError('');try{await sendPartyEvent(id,kind,body);if(kind==='chat')setMessage('');await refreshRef.current()}catch(err){setError(getAPIErrorMessage(err))}finally{setBusy(false)}}
 async function invite(){if(busy||!connected)return;setBusy(true);try{const result=await inviteToListeningParty(id);setCode(result.code);await savePartySession(userID,{id,code:result.code})}catch(err){setError(getAPIErrorMessage(err))}finally{setBusy(false)}}
 const track=state?.queue[state.current_index];
 return <Screen><Text style={styles.title}>{state?.title??'Listening party'}</Text><Text style={styles.copy}>{host?'You are the host.':'The host controls playback.'} Keep this screen open and the app in the foreground.</Text>
  {error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}{playback.playbackError&&<Text style={styles.error}>{playback.playbackError}</Text>}
  {!state&&!terminal&&<ActivityIndicator color={colors.primaryOrange}/>}
  {state&&<><View style={styles.panel}><Text style={styles.heading}>{track?.song_title}</Text><Text style={styles.copy}>{track?.artist_name}</Text><Text style={styles.copy}>{connected?(state.is_playing?'Playing together':'Paused'):'Reconnecting · audio paused'} · {Math.floor(playback.positionSeconds/60)}:{String(Math.floor(playback.positionSeconds%60)).padStart(2,'0')}</Text>
   {!state.host_connected&&<Text style={styles.copy}>Waiting for the host to reconnect.</Text>}
   {host&&<><View style={styles.buttons}><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void control('previous')} style={styles.button}><Text style={styles.action}>Previous</Text></Pressable><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void control(state.is_playing?'pause':'play')} style={styles.button}><Text style={styles.action}>{state.is_playing?'Pause':'Play'}</Text></Pressable><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void control('next')} style={styles.button}><Text style={styles.action}>Next</Text></Pressable></View>
   <View style={styles.buttons}><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void control('seek',{position_ms:Math.max(0,Math.round(playback.positionSeconds*1000)-10000)})} style={styles.button}><Text style={styles.action}>−10 seconds</Text></Pressable><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void control('seek',{position_ms:Math.round(Math.min(playback.durationSeconds||86400,playback.positionSeconds+10)*1000)})} style={styles.button}><Text style={styles.action}>+10 seconds</Text></Pressable></View>
   <Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void invite()} style={styles.button}><Text style={styles.action}>Create new invite code</Text></Pressable>{code&&<><Text selectable style={styles.code}>{code}</Text><Text style={styles.copy}>New codes replace previous codes. Expires {new Date(state.expires_at).toLocaleTimeString()}.</Text><Pressable accessibilityRole="button" disabled={busy} onPress={()=>void Share.share({message:`Join “${state.title}” on Salem-X.\nParty code: ${code}\nOpen Library → Listening parties → Join friends.`}).catch(err=>setError(getAPIErrorMessage(err)))} style={styles.button}><Text style={styles.action}>Share party invitation</Text></Pressable></>}
   </>}
  </View>
  <View style={styles.panel}><Text style={styles.heading}>Listening together · {state.members.length}/25</Text>{state.members.map(member=><Text key={member.user_id} style={styles.copy}>{member.name}{member.is_host?' · Host':''}</Text>)}</View>
  <View style={styles.panel}><Text style={styles.heading}>Chat and reactions</Text><View style={styles.buttons}>{Object.entries(reactions).map(([body,label])=><Pressable accessibilityRole="button" accessibilityLabel={`React ${body}`} key={body} disabled={busy||!connected||terminal} onPress={()=>void event('reaction',body)} style={styles.button}><Text style={{fontSize:25}}>{label}</Text></Pressable>)}</View>
  {state.events.map(item=><View key={item.id} style={styles.chat}><Text style={styles.sender}>{item.name}</Text><Text style={styles.copy}>{item.kind==='reaction'?reactions[item.body]:item.body}</Text></View>)}
  <TextInput accessibilityLabel="Party chat message" placeholder="Say something…" placeholderTextColor={colors.textMuted} value={message} onChangeText={setMessage} maxLength={500} multiline editable={!busy&&connected&&!terminal} style={styles.input}/><Pressable accessibilityRole="button" disabled={busy||!connected||terminal||!message.trim()} onPress={()=>void event('chat',message.trim())} style={styles.button}><Text style={styles.action}>Send message</Text></Pressable></View>
  <View style={styles.panel}><Text style={styles.heading}>Shared queue</Text>{state.queue.map((song,index)=><Pressable accessibilityRole="button" accessibilityLabel={`Play ${song.song_title}`} key={`${song.id}-${index}`} disabled={!host||busy||!connected||terminal} onPress={()=>void control('select',{index})} style={styles.queueRow}><Text style={index===state.current_index?styles.action:styles.copy}>{index+1}. {song.song_title} · {song.artist_name}{index===state.current_index?' · Now playing':''}</Text></Pressable>)}</View>
  </>}
  <Pressable accessibilityRole="button" onPress={()=>{if(terminal){void leave()}else navigation.goBack()}} style={styles.button}><Text style={styles.error}>{host?'End party':'Leave party'}</Text></Pressable>
 </Screen>;
}
const styles=StyleSheet.create({title:{color:colors.textPrimary,fontSize:27,fontWeight:'800'},heading:{color:colors.textPrimary,fontSize:18,fontWeight:'800'},copy:{color:colors.textSecondary,lineHeight:21},panel:{borderWidth:1,borderColor:colors.border,borderRadius:16,padding:16,gap:10,marginTop:18},button:{minHeight:48,paddingHorizontal:12,justifyContent:'center'},buttons:{flexDirection:'row',flexWrap:'wrap',gap:8},action:{color:colors.primaryOrange,fontWeight:'800'},error:{color:colors.error,marginVertical:12},code:{color:colors.textPrimary,letterSpacing:1},chat:{borderBottomWidth:1,borderBottomColor:colors.border,paddingVertical:8},sender:{color:colors.textPrimary,fontWeight:'700'},input:{color:colors.textPrimary,borderWidth:1,borderColor:colors.border,borderRadius:10,padding:12,minHeight:48},queueRow:{paddingVertical:12,minHeight:48}});
