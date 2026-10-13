import {View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAuth} from '../../context/AuthContext';
import {usePlayback} from '../../context/PlaybackContext';
import {showMiniPlayer} from '../../utils/miniPlayerRoutes';
import {MiniPlayer} from './MiniPlayer';
export function PersistentMiniPlayer({route,tab,keyboard,onOpen}:{route:string;tab:string;keyboard:boolean;onOpen:()=>void}){const insets=useSafeAreaInsets();const {status}=useAuth();const {partyMode}=usePlayback();if(status!=='authenticated'||!showMiniPlayer(route,tab,partyMode,keyboard))return null;return <View pointerEvents="box-none" style={{position:'absolute',left:0,right:0,bottom:insets.bottom+(route==='MainTabs'?68:0)}}><MiniPlayer onPress={onOpen}/>{route==='MainTabs'&&<View pointerEvents="none" style={{height:1,backgroundColor:"#FFFFFF"}}/>}</View>}
