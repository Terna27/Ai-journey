import { requestRecordingPermissionsAsync, type AudioPlayer, type AudioSample } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Alert, AppState, Keyboard, KeyboardAvoidingView, Platform, ScrollView, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useHeaderHeight } from '@react-navigation/elements';
import { ArtistHeroMedia } from '../../components/media/ArtistHeroMedia';
import { getArtistProfile } from '../../api/artists';
import type { ArtistProfile } from '../../types/artist';
import { useAuth } from '../../context/AuthContext';
import { usePlayback } from '../../context/PlaybackContext';
import { controlListeningParty, getListeningParty, inviteToListeningParty, leaveListeningParty, sendPartyEvent, type ListeningParty, type PartyControl, type PartyEvent } from '../../api/listeningParties';
import { getAPIErrorMessage } from '../../api/errorMessages';
import { partyTargetSeconds, shouldApplyPartySnapshot } from '../../utils/partySync';
import { clearPartySession, savePartySession } from '../../utils/partySession';
import type { RootStackParamList } from '../../navigation/types';
import { colors as baseColors } from '../../theme';
type Props=NativeStackScreenProps<RootStackParamList,'ListeningParty'>;
const reactions:Record<string,string>={love:'❤️',fire:'🔥',clap:'👏'};
function PartyPlaybackBars({active,player}:{active:boolean;player:AudioPlayer}){
 const values=useRef(Array.from({length:24},()=>new Animated.Value(0.12))).current;
 const enabled=useRef(active);enabled.current=active;const [available,setAvailable]=useState(false);
 useEffect(()=>{let alive=true;let subscription:{remove:()=>void}|undefined;let last=0;
  async function start(){try{
   if(!player.isAudioSamplingSupported)return;
   if(Platform.OS==='android'){const permission=await requestRecordingPermissionsAsync();if(!permission.granted||!alive)return}
   if(!alive)return;
   subscription=player.addListener('audioSampleUpdate',(sample:AudioSample)=>{
    if(!alive||!enabled.current||Date.now()-last<70)return;last=Date.now();
    const channels=sample.channels.filter(channel=>channel.frames.length>0);if(!channels.length)return;
    values.forEach((value,index)=>{let sum=0,count=0;for(const channel of channels){const frames=channel.frames;const begin=Math.floor(index*frames.length/24),end=Math.floor((index+1)*frames.length/24);for(let i=begin;i<end;i++){const frame=frames[i];if(Number.isFinite(frame)){sum+=frame*frame;count++}}}
     const rms=count?Math.sqrt(sum/count):0;const height=Math.max(0.12,Math.min(1,Math.sqrt(rms)*2));
     Animated.timing(value,{toValue:height,duration:70,easing:Easing.linear,useNativeDriver:true}).start();
    });
   });player.setAudioSamplingEnabled(true);setAvailable(true);
  }catch{if(alive)setAvailable(false)}}
  void start();return()=>{alive=false;subscription?.remove();try{player.setAudioSamplingEnabled(false)}catch{}values.forEach(value=>value.stopAnimation())};
 },[player,values]);
 useEffect(()=>{if(!active)values.forEach(value=>{value.stopAnimation();value.setValue(0.12)})},[active,values]);
 return <View><View accessible accessibilityLabel={active&&available?'Live music waveform':'Music waveform inactive'} style={{height:24,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:2,overflow:'hidden'}}>{values.map((value,index)=><Animated.View key={index} style={{width:2.5,height:20,borderRadius:1.5,backgroundColor:'#4ade80',opacity:active&&available?1:0.4,transform:[{scaleY:value}]}}/>)}</View>{!available&&<Text style={{color:'#ffffff',fontSize:11,textAlign:'center'}}>Live waveform unavailable without audio permission or device support.</Text>}</View>;
}
export function ListeningPartyScreen({route,navigation}:Props){
 const [light,setLight]=useState(false);const [themeReady,setThemeReady]=useState(false);
 const colors={...baseColors,...(light?{background:'#f4f7f5',textPrimary:'#14231b',textSecondary:'#405549',textMuted:'#62796a',border:'#ccdad1',surface:'#ffffff',surfaceElevated:'#e8f0eb'}:{})};
 const green=light?'#15803d':'#22c55e';const styles=createStyles(colors,green);const headerHeight=useHeaderHeight();
 const scroll=useRef<ScrollView>(null);const scrollOffset=useRef(0);const keyboardTop=useRef<number|null>(null);const revealTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [artist,setArtist]=useState<ArtistProfile|null>(null);
 useEffect(()=>{let active=true;void AsyncStorage.getItem('@salemx:party-light').then(value=>{if(active){setLight(value==='true');setThemeReady(true)}}).catch(()=>{if(active)setThemeReady(true)});return()=>{active=false}},[]);
 useEffect(()=>{if(themeReady)void AsyncStorage.setItem('@salemx:party-light',String(light)).catch(()=>{})},[light,themeReady]);
 function revealComposer(){if(revealTimer.current)clearTimeout(revealTimer.current);revealTimer.current=setTimeout(()=>{messageInput.current?.measureInWindow((_x,y,_w,height)=>{const top=keyboardTop.current;if(top!==null&&y+height+24>top)scroll.current?.scrollTo({y:Math.max(0,scrollOffset.current+y+height+24-top),animated:true})})},150)}
 useEffect(()=>{const show=Keyboard.addListener('keyboardDidShow',event=>{keyboardTop.current=event.endCoordinates.screenY;revealComposer()});const hide=Keyboard.addListener('keyboardDidHide',()=>{keyboardTop.current=null});return()=>{show.remove();hide.remove();if(revealTimer.current)clearTimeout(revealTimer.current)}},[]);
 const {id}=route.params;const {user,status}=useAuth();const focused=useIsFocused();const playback=usePlayback();
 const [state,setState]=useState<ListeningParty|null>(null);const [code,setCode]=useState(route.params.code??'');const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [connected,setConnected]=useState(false);const [terminal,setTerminal]=useState(false);
 const latest=useRef<ListeningParty|null>(null);const actions=useRef(playback);actions.current=playback;const leaving=useRef(false);const commandBusy=useRef(false);const refreshRef=useRef<()=>Promise<void>>(async()=>{});const finishedRevision=useRef(0);const userID=Number(user?.id);
 const [replyTo,setReplyTo]=useState<PartyEvent|null>(null);const messageInput=useRef<TextInput>(null);
 const replyPrefix=replyTo?`↪ ${replyTo.name.replace(/\s+/g,' ').slice(0,40)}: ${replyTo.body.replace(/\s+/g,' ').slice(0,120)}\n\n`:'';
 const messageLimit=500-replyPrefix.length;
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
 async function event(kind:'chat'|'reaction',body:string){if(busy||!connected)return;setBusy(true);setError('');try{await sendPartyEvent(id,kind,body);if(kind==='chat'){setMessage('');setReplyTo(null);}await refreshRef.current()}catch(err){setError(getAPIErrorMessage(err))}finally{setBusy(false)}}
 async function invite(){if(busy||!connected)return;setBusy(true);try{const result=await inviteToListeningParty(id);setCode(result.code);await savePartySession(userID,{id,code:result.code})}catch(err){setError(getAPIErrorMessage(err))}finally{setBusy(false)}}
 const track=state?.queue[state.current_index];
 useEffect(()=>{let active=true;setArtist(null);if(track?.artist_id)void getArtistProfile(track.artist_id).then(value=>{if(active)setArtist(value)}).catch(()=>{});return()=>{active=false}},[track?.artist_id]);
 return <KeyboardAvoidingView style={{flex:1,backgroundColor:colors.background}} behavior={Platform.OS==='ios'?'padding':'height'} keyboardVerticalOffset={headerHeight}><ScrollView ref={scroll} style={{flex:1}} contentContainerStyle={{padding:20,paddingBottom:60}} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onScroll={event=>{scrollOffset.current=event.nativeEvent.contentOffset.y}} scrollEventThrottle={16}><Pressable accessibilityRole="button" accessibilityLabel={light?'Switch to dark mode':'Switch to light mode'} onPress={()=>setLight(value=>!value)} style={[styles.iconButton,{alignSelf:'flex-end'}]}><Ionicons name={light?'moon-outline':'sunny-outline'} size={25} color={green}/></Pressable><Text style={styles.title}>{state?.title??'Listening party'}</Text><Text style={styles.copy}>{host?'You are the host.':'The host controls playback.'} Keep this screen open and the app in the foreground.</Text>
  {error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}{playback.playbackError&&<Text style={styles.error}>{playback.playbackError}</Text>}
  {!state&&!terminal&&<ActivityIndicator color={green}/>}
  {state&&<><ArtistHeroMedia key={track?.artist_id??track?.id??'empty'} videoURL={artist?.artist.hero_video_url} posterURL={artist?.artist.hero_video_poster_url} fallbackImageURL={track?.image_url} accessibilityLabel={`${track?.artist_name??'Artist'} hero video`} height={250} radiusValue={0} style={styles.heroPanel}><View style={styles.heroOverlay}><Text style={[styles.heading,styles.heroText]}>{track?.song_title}</Text><Text style={[styles.copy,styles.heroText]}>{track?.artist_name}</Text><Text style={[styles.copy,styles.heroText]}>{connected?(state.is_playing?'Playing together':'Paused'):'Reconnecting · audio paused'} · {Math.floor(playback.positionSeconds/60)}:{String(Math.floor(playback.positionSeconds%60)).padStart(2,'0')}</Text>
   {!state.host_connected&&<Text style={[styles.copy,styles.heroText]}>Waiting for the host to reconnect.</Text>}
   {host&&<><View style={styles.buttons}><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} accessibilityLabel="Previous song" onPress={()=>void control('previous')} style={styles.iconButton}><Ionicons name="play-skip-back" size={26} color="#22c55e"/></Pressable><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} accessibilityLabel={state.is_playing?'Pause':'Play'} onPress={()=>void control(state.is_playing?'pause':'play')} style={styles.iconButton}><Ionicons name={state.is_playing?'pause':'play'} size={30} color="#22c55e"/></Pressable><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} accessibilityLabel="Next song" onPress={()=>void control('next')} style={styles.iconButton}><Ionicons name="play-skip-forward" size={26} color="#22c55e"/></Pressable></View>
   <View style={styles.buttons}><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void control('seek',{position_ms:Math.max(0,Math.round(playback.positionSeconds*1000)-10000)})} style={styles.button}><Text style={[styles.action,{color:'#4ade80'}]}>−10 seconds</Text></Pressable><Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void control('seek',{position_ms:Math.round(Math.min(playback.durationSeconds||86400,playback.positionSeconds+10)*1000)})} style={styles.button}><Text style={[styles.action,{color:'#4ade80'}]}>+10 seconds</Text></Pressable></View>
   <Pressable accessibilityRole="button" disabled={busy||!connected||terminal} onPress={()=>void invite()} style={styles.button}><Text style={[styles.action,{color:'#4ade80'}]}>Create new invite code</Text></Pressable>{code&&<><Text selectable style={[styles.code,styles.heroText]}>{code}</Text><Text style={[styles.copy,styles.heroText]}>New codes replace previous codes. Expires {new Date(state.expires_at).toLocaleTimeString()}.</Text><Pressable accessibilityRole="button" disabled={busy} onPress={()=>void Share.share({message:`Join “${state.title}” on Salem-X.\nParty code: ${code}\nOpen Library → Listening parties → Join friends.`}).catch(err=>setError(getAPIErrorMessage(err)))} style={styles.button}><Text style={[styles.action,{color:'#4ade80'}]}>Share party invitation</Text></Pressable><PartyPlaybackBars player={playback.audioPlayer} active={focused&&connected&&playback.isPlaying&&!playback.isBuffering&&!terminal}/></>}
   </>}
  </View></ArtistHeroMedia>
  <View style={styles.panel}><Text style={styles.heading}>Listening together · {state.members.length}/25</Text>{state.members.map(member=><Text key={member.user_id} style={[styles.copy,member.is_host&&styles.hostName]}>{member.name}{member.is_host?' · Host':''}</Text>)}</View>
  <View style={[styles.panel,styles.chatPanel]}><Text style={styles.heading}>Chat and reactions</Text><View style={styles.buttons}>{Object.entries(reactions).map(([body,label])=><Pressable accessibilityRole="button" accessibilityLabel={`React ${body}`} key={body} disabled={busy||!connected||terminal} onPress={()=>void event('reaction',body)} style={styles.button}><Text style={{fontSize:25}}>{label}</Text></Pressable>)}</View>
  <ScrollView nestedScrollEnabled style={styles.chatHistory} contentContainerStyle={{paddingBottom:8}} keyboardShouldPersistTaps="handled" accessibilityLabel="Party chat history">{state.events.map(item=><View key={item.id} style={styles.chat}><View style={styles.chatHeader}><Text style={[styles.sender,item.user_id===state.host_user_id&&styles.hostName]}>{item.name}{item.user_id===state.host_user_id?' · Host':''}</Text>{item.kind==='chat'&&<Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${item.name}`} disabled={busy||!connected||terminal} onPress={()=>{setReplyTo(item);messageInput.current?.focus()}} style={styles.replyButton}><Ionicons name="arrow-undo-outline" size={20} color={green}/></Pressable>}</View><Text style={styles.copy}>{item.kind==='reaction'?reactions[item.body]:item.body}</Text></View>)}</ScrollView>
  {replyTo&&<View style={styles.replyPreview}><View style={styles.replyText}><Text style={styles.action}>Replying to {replyTo.name}</Text><Text numberOfLines={2} style={styles.copy}>{replyTo.body}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={()=>setReplyTo(null)} style={styles.replyButton}><Ionicons name="close" size={22} color={colors.textSecondary}/></Pressable></View>}
  <TextInput ref={messageInput} onFocus={revealComposer} accessibilityLabel="Party chat message" placeholder="Say something…" placeholderTextColor={colors.textMuted} value={message} onChangeText={setMessage} maxLength={messageLimit} multiline editable={!busy&&connected&&!terminal} style={styles.input}/><Pressable accessibilityRole="button" disabled={busy||!connected||terminal||!message.trim()} accessibilityLabel="Send message" onPress={()=>void event('chat',replyPrefix+message.trim().slice(0,messageLimit))} style={styles.iconButton}><Ionicons name="send" size={25} color={busy||!connected||terminal||!message.trim()?colors.textMuted:green}/></Pressable></View>
  <View style={styles.panel}><Text style={styles.heading}>Shared queue</Text>{state.queue.map((song,index)=><Pressable accessibilityRole="button" accessibilityLabel={`Play ${song.song_title}`} key={`${song.id}-${index}`} disabled={!host||busy||!connected||terminal} onPress={()=>void control('select',{index})} style={styles.queueRow}><Text style={index===state.current_index?styles.action:styles.copy}>{index+1}. {song.song_title} · {song.artist_name}{index===state.current_index?' · Now playing':''}</Text></Pressable>)}</View>
  </>}
  <Pressable accessibilityRole="button" onPress={()=>{if(terminal){void leave()}else navigation.goBack()}} style={styles.button}><Text style={styles.error}>{host?'End party':'Leave party'}</Text></Pressable>
 </ScrollView></KeyboardAvoidingView>;
}
const createStyles=(colors:{[K in keyof typeof baseColors]:string},green:string)=>StyleSheet.create({heroPanel:{marginTop:18,marginHorizontal:-20,borderTopWidth:1,borderBottomWidth:1,borderColor:colors.border},heroOverlay:{padding:16,gap:10,backgroundColor:'rgba(0,0,0,0.48)'},heroText:{color:'#ffffff'},chatPanel:{height:480,overflow:'hidden',marginHorizontal:-20,borderRadius:0,borderLeftWidth:0,borderRightWidth:0},chatHistory:{flex:1,minHeight:0},hostName:{color:green,fontWeight:'800'},iconButton:{minWidth:48,minHeight:48,alignItems:'center',justifyContent:'center'},chatHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},replyButton:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},replyPreview:{flexDirection:'row',alignItems:'center',borderLeftWidth:3,borderLeftColor:green,paddingLeft:10},replyText:{flex:1},title:{color:colors.textPrimary,fontSize:27,fontWeight:'800'},heading:{color:colors.textPrimary,fontSize:18,fontWeight:'800'},copy:{color:colors.textSecondary,lineHeight:21},panel:{borderWidth:1,borderColor:colors.border,borderRadius:16,padding:16,gap:10,marginTop:18},button:{minHeight:48,paddingHorizontal:12,justifyContent:'center'},buttons:{flexDirection:'row',flexWrap:'wrap',gap:8},action:{color:green,fontWeight:'800'},error:{color:colors.error,marginVertical:12},code:{color:colors.textPrimary,letterSpacing:1},chat:{borderBottomWidth:1,borderBottomColor:colors.border,paddingVertical:8},sender:{color:colors.textPrimary,fontWeight:'700'},input:{color:colors.textPrimary,borderWidth:1,borderColor:colors.border,borderRadius:10,padding:12,minHeight:48,maxHeight:90},queueRow:{paddingVertical:12,minHeight:48}});
