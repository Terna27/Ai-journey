import {useEffect,useRef,useState} from 'react';
import {Animated,Modal,PanResponder,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {usePlayback} from '../../context/PlaybackContext';
import {Artwork} from '../music/Artwork';
import {colors} from '../../theme';
import {QUEUE_ROW_HEIGHT,queueDropPosition,shouldDismissQueueRow} from '../../utils/queueGestures';
import type {MusicTrack} from '../../types/music';
type Drag = {position:number;target:number};
type RowProps={track:MusicTrack;index:number;position:number;length:number;shift:number;valid:()=>boolean;onDrag:(value:Drag|null)=>void;onHeld:(value:boolean)=>void;onMove:(index:number,target:number)=>void;onRemove:(index:number)=>void;onPlay:(index:number)=>void};
function QueueRow(props:RowProps){
 const latest=useRef(props);latest.current=props;const translation=useRef(new Animated.ValueXY()).current;
 const held=useRef(false);const timer=useRef<ReturnType<typeof setTimeout>|null>(null);const mode=useRef<'x'|'y'|null>(null);const width=useRef(1);const initial=useRef(props);const mounted=useRef(true);const [moving,setMoving]=useState(false);
 const clearHold=()=>{if(timer.current){clearTimeout(timer.current);timer.current=null}};
 const reset=()=>{clearHold();held.current=false;mode.current=null;latest.current.onHeld(false);latest.current.onDrag(null);setMoving(false);translation.setValue({x:0,y:0})};
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;clearHold();translation.stopAnimation()}},[translation]);
 const pan=useRef(PanResponder.create({
  onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)>8&&Math.abs(g.dx)>Math.abs(g.dy)||held.current&&Math.abs(g.dy)>4,
  onPanResponderGrant:(_,g)=>{clearHold();initial.current=latest.current;mode.current=Math.abs(g.dx)>Math.abs(g.dy)?'x':'y';setMoving(true);latest.current.onHeld(true)},
  onPanResponderMove:(_,g)=>{if(!initial.current.valid()){reset();return}if(mode.current==='x')translation.setValue({x:g.dx,y:0});else{const dy=Math.max(-initial.current.position*QUEUE_ROW_HEIGHT,Math.min((initial.current.length-1-initial.current.position)*QUEUE_ROW_HEIGHT,g.dy));translation.setValue({x:0,y:dy});latest.current.onDrag({position:initial.current.position,target:queueDropPosition(initial.current.position,dy,initial.current.length)})}},
  onPanResponderRelease:(_,g)=>{const start=initial.current;if(!start.valid()){reset();return}if(mode.current==='x'&&shouldDismissQueueRow(g.dx,width.current)){Animated.timing(translation,{toValue:{x:Math.sign(g.dx)*width.current,y:0},duration:160,useNativeDriver:true}).start(({finished})=>{if(!mounted.current)return;if(finished&&start.valid())start.onRemove(start.index);reset()})}else if(mode.current==='y'){start.onMove(start.index,queueDropPosition(start.position,g.dy,start.length));reset()}else{Animated.spring(translation,{toValue:{x:0,y:0},useNativeDriver:true}).start();clearHold();held.current=false;mode.current=null;setMoving(false);latest.current.onHeld(false);latest.current.onDrag(null)}},
  onPanResponderTerminate:()=>reset(),onPanResponderTerminationRequest:()=>false,
 })).current;
 return <View style={styles.rowSlot}><Text style={styles.removeHint}>Remove</Text><Animated.View {...pan.panHandlers} onLayout={event=>{width.current=event.nativeEvent.layout.width}} style={[styles.row,{zIndex:moving?10:0,transform:[{translateX:translation.x},{translateY:moving?translation.y:props.shift}]}]}>
 <Pressable style={styles.rowTouch} accessibilityRole="button" accessibilityLabel={`${props.track.song_title}. Hold and drag to reorder; swipe halfway to remove.`} accessibilityActions={[{name:'increment',label:'Move down'},{name:'decrement',label:'Move up'},{name:'delete',label:'Remove from queue'}]} onAccessibilityAction={event=>{if(event.nativeEvent.actionName==='delete')props.onRemove(props.index);else props.onMove(props.index,Math.max(0,Math.min(props.length-1,props.position+(event.nativeEvent.actionName==='increment'?1:-1))))}} onPress={()=>{if(!held.current&&!mode.current)props.onPlay(props.index)}} onPressIn={()=>{clearHold();timer.current=setTimeout(()=>{held.current=true;latest.current.onHeld(true)},250)}} onPressOut={()=>{clearHold();if(!mode.current){held.current=false;latest.current.onHeld(false)}}}>
 <Artwork uri={props.track.image_url} label={`${props.track.song_title} artwork`} size={44} radiusValue={10}/><View style={styles.song}><Text numberOfLines={1} style={styles.accent}>{props.track.song_title}</Text><Text numberOfLines={1} style={styles.copy}>{props.track.artist_name}</Text></View><Ionicons name="reorder-three" size={24} color={colors.textSecondary}/>
 </Pressable></Animated.View></View>;
}
export function PlaybackQueue({compact=false}:{compact?:boolean}){
 const [open,setOpen]=useState(false),[held,setHeld]=useState(false),[drag,setDrag]=useState<Drag|null>(null);const playback=usePlayback();const insets=useSafeAreaInsets();
 const signature=JSON.stringify([playback.currentIndex,playback.queue.map(track=>track.id),playback.upcomingQueue.map(item=>item.index),playback.partyMode]);const latestSignature=useRef(signature);latestSignature.current=signature;
 useEffect(()=>{setDrag(null);setHeld(false)},[signature,open]);
 if(playback.partyMode)return null;
 const close=()=>{setOpen(false);setDrag(null);setHeld(false)};
 return <><Pressable accessibilityRole="button" accessibilityLabel="Open playback queue" style={compact?styles.dots:styles.button} onPress={()=>setOpen(true)}>{compact?<Ionicons name="ellipsis-vertical" size={23} color={colors.textPrimary}/>:<Text style={styles.accent}>Queue</Text>}</Pressable>
 <Modal visible={open} animationType="slide" onRequestClose={close}><View style={[styles.screen,{paddingTop:insets.top+16,paddingBottom:insets.bottom+16}]}><View style={styles.heading}><Text style={styles.title}>Your queue</Text><Pressable accessibilityRole="button" accessibilityLabel="Close queue" style={styles.dots} onPress={close}><Ionicons name="close" size={24} color={colors.textPrimary}/></Pressable></View>
 <Text style={styles.copy}>Now playing</Text><Text style={styles.accent}>{playback.currentTrack?.song_title}</Text><Text style={styles.copy}>{playback.currentTrack?.artist_name}</Text><Text style={styles.copy}>Hold a song, then drag up or down. Swipe halfway left or right to remove. Reordering turns shuffle off.</Text>
 <ScrollView scrollEnabled={!held} removeClippedSubviews={false} contentContainerStyle={{paddingBottom:40}}>{playback.upcomingQueue.length===0?<Text style={styles.copy}>No upcoming songs. Add songs from their ••• menu.</Text>:playback.upcomingQueue.map(({track,index},position)=>{const shift=drag&&position!==drag.position?(drag.target>drag.position&&position>drag.position&&position<=drag.target?-QUEUE_ROW_HEIGHT:drag.target<drag.position&&position>=drag.target&&position<drag.position?QUEUE_ROW_HEIGHT:0):0;return <QueueRow key={`${index}:${track.id}`} track={track} index={index} position={position} length={playback.upcomingQueue.length} shift={shift} valid={()=>latestSignature.current===signature} onDrag={setDrag} onHeld={setHeld} onMove={playback.moveQueuedTrackTo} onRemove={playback.removeQueuedTrack} onPlay={playback.playQueuedTrack}/>})}</ScrollView>
 </View></Modal></>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:colors.nightshade,paddingHorizontal:16,gap:12},heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},title:{color:colors.textPrimary,fontSize:24,fontWeight:'800'},copy:{color:colors.textSecondary,fontSize:12},accent:{color:colors.primaryOrange,fontWeight:'700'},button:{minHeight:44,padding:12,backgroundColor:colors.nightshade,borderRadius:10,justifyContent:'center'},dots:{width:44,minHeight:44,alignItems:'center',justifyContent:'center'},rowSlot:{height:QUEUE_ROW_HEIGHT,justifyContent:'center'},removeHint:{position:'absolute',alignSelf:'center',color:colors.textSecondary},row:{height:66,backgroundColor:colors.nightshade,borderRadius:10},rowTouch:{flex:1,flexDirection:'row',alignItems:'center',gap:10,padding:10},song:{flex:1}});
