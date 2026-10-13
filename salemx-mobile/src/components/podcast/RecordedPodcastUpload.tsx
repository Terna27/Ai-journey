import {useEffect,useRef,useState} from 'react';
import {Image,Pressable,Text,View} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {File} from 'expo-file-system';
import {createAudioPlayer} from 'expo-audio';
import {createPodcastEpisode,updatePodcastEpisode} from '../../api/podcasts';
import {uploadPodcastEpisodeFile} from '../../api/podcastEpisodeNative';
import {preparePodcastArtworkUpload} from '../../utils/podcastArtworkUpload';
import {KeyboardAwareInput} from '../forms/KeyboardAwareInput';
import type {TextInput} from 'react-native';
import type {Podcast} from '../../types/podcast';
import {colors} from '../../theme';
const button={backgroundColor:colors.surfaceElevated,borderRadius:10,padding:14,minHeight:48};
const text={color:colors.textPrimary,fontSize:17};
export function RecordedPodcastUpload({podcast,disabled,onBusy,onSaved,revealInput}:{podcast:Podcast;disabled:boolean;onBusy:(busy:boolean)=>void;onSaved:()=>Promise<void>;revealInput:(input:TextInput)=>void}){
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[audio,setAudio]=useState<DocumentPicker.DocumentPickerAsset|null>(null),[artwork,setArtwork]=useState<ImagePicker.ImagePickerAsset|null>(null),[message,setMessage]=useState(''),[working,setWorking]=useState(false);
 const mounted=useRef(true);useEffect(()=>()=>{mounted.current=false},[]);
 const draft=useRef<number|null>(null),locked=useRef(false),audioDone=useRef(false),artDone=useRef(false);
 const pickAudio=async()=>{try{const result=await DocumentPicker.getDocumentAsync({type:['audio/*'],copyToCacheDirectory:true});if(!result.canceled){const file=result.assets[0];const size=new File(file.uri).size;if(!size||size>200*1024*1024)throw new Error('Choose a non-empty audio file up to 200 MB.');setAudio(file);audioDone.current=false}}catch(error){setMessage(error instanceof Error?error.message:'Could not choose audio.')}};
 const pickArtwork=async()=>{try{const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.9});if(!result.canceled){setArtwork(result.assets[0]);artDone.current=false}}catch{setMessage('Could not choose artwork.')}};
 const save=async(publish:boolean)=>{
  if(locked.current||disabled)return;if(!title.trim()||!audio){setMessage('Enter an episode title and choose an audio file.');return}
  locked.current=true;setWorking(true);onBusy(true);setMessage('Saving episode draft…');
  try{
   if(!draft.current){const episode=await createPodcastEpisode(podcast.id,{title:title.trim(),description:description.trim(),season_number:1,episode_number:null,episode_type:'FULL',duration_ms:0,status:'DRAFT',is_explicit:podcast.is_explicit});draft.current=episode.id}
   if(!mounted.current)return;
   if(!audioDone.current){setMessage('Uploading audio…');const mime=audio.mimeType??({'mp3':'audio/mpeg','m4a':'audio/mp4','wav':'audio/wav','ogg':'audio/ogg','aac':'audio/aac','webm':'audio/webm'}[audio.name.split('.').pop()?.toLowerCase()??'']??'audio/mpeg');await uploadPodcastEpisodeFile(draft.current,audio.uri,mime,'audio');audioDone.current=true;
    const player=createAudioPlayer({uri:audio.uri});try{const duration=await new Promise<number>(resolve=>{let timer:ReturnType<typeof setTimeout>;const sub=player.addListener('playbackStatusUpdate',status=>{if(status.isLoaded&&status.duration>0){clearTimeout(timer);sub.remove();resolve(Math.round(status.duration*1000))}});timer=setTimeout(()=>{sub.remove();resolve(0)},5000)});if(duration>0)await updatePodcastEpisode(draft.current,{duration_ms:duration})}finally{player.remove()}
   }
   if(!mounted.current)return;
   if(artwork&&!artDone.current){setMessage('Uploading artwork…');const prepared=preparePodcastArtworkUpload(artwork);try{await uploadPodcastEpisodeFile(draft.current,prepared.uri,prepared.type,'artwork');artDone.current=true}finally{prepared.cleanup()}}
   if(!mounted.current)return;
   if(publish){setMessage('Publishing episode…');await updatePodcastEpisode(draft.current,{status:'PUBLISHED'})}
   draft.current=null;audioDone.current=false;artDone.current=false;setTitle('');setDescription('');setAudio(null);setArtwork(null);setMessage(publish?'Episode published.':'Episode draft saved.');await onSaved();
  }catch(error){await onSaved().catch(()=>{});if(mounted.current)setMessage(`${error instanceof Error?error.message:'Upload failed.'} Your saved draft is available below; retry here to continue.`)}finally{locked.current=false;setWorking(false);onBusy(false)}
 };
 return <View style={{gap:12,marginVertical:18}}><Text style={{...text,fontSize:22,fontWeight:'800'}}>Upload recorded episode</Text><Text style={{...text,color:colors.textSecondary,fontSize:16}}>Upload audio like a song. Choose episode artwork or use this podcast’s artwork. MP3, M4A, WAV, OGG, AAC or WebM · up to 200 MB.</Text><KeyboardAwareInput onFocusedInput={revealInput} editable={!working&&!draft.current} value={title} onChangeText={setTitle} placeholder="Episode title" placeholderTextColor={colors.textMuted} style={{...button,...text}}/><KeyboardAwareInput onFocusedInput={revealInput} editable={!working&&!draft.current} multiline value={description} onChangeText={setDescription} placeholder="Episode description" placeholderTextColor={colors.textMuted} style={{...button,...text,minHeight:80}}/><Pressable disabled={disabled||working} style={button} onPress={()=>void pickAudio()}><Text style={text}>{audio?audio.name:'Choose audio file'}</Text></Pressable><Pressable disabled={disabled||working} style={button} onPress={()=>void pickArtwork()}>{artwork?<Image source={{uri:artwork.uri}} style={{width:90,height:90,borderRadius:10}}/>:null}<Text style={text}>{artwork?'Change artwork':'Choose episode artwork (optional)'}</Text></Pressable>{message?<Text accessibilityLiveRegion="polite" style={text}>{message}</Text>:null}<View style={{flexDirection:'row',gap:10}}><Pressable disabled={disabled||working} style={[button,{flex:1}]} onPress={()=>void save(false)}><Text style={text}>Save draft</Text></Pressable><Pressable disabled={disabled||working||podcast.status!=='PUBLISHED'} style={[button,{flex:1,backgroundColor:colors.primaryOrange,opacity:podcast.status==='PUBLISHED'?1:0.4}]} onPress={()=>void save(true)}><Text style={{...text,color:colors.background}}>{working?'Working…':'Upload & publish'}</Text></Pressable></View>{podcast.status!=='PUBLISHED'?<Text style={text}>Publish the podcast above before publishing its episodes.</Text>:null}</View>;
}
