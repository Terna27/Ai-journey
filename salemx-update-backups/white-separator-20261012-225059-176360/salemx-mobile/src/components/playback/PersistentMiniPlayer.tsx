import {View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAuth} from '../../context/AuthContext';
import {usePlayback} from '../../context/PlaybackContext';
import {showMiniPlayer} from '../../utils/miniPlayerRoutes';
import {MiniPlayer} from './MiniPlayer';
export function PersistentMiniPlayer({route,tab,keyboard,onOpen}:{route:string;tab:string;keyboard:boolean;onOpen:()=>void}){const insets=useSafeAreaInsets();const {status}=useAuth();const {partyMode}=usePlayback();if(status!=='authenticated'||!showMiniPlayer(route,tab,partyMode,keyboard))return null;return <View pointerEvents="box-none" style={{position:'absolute',left:12,right:12,bottom:insets.bottom+(route==='MainTabs'?80:12)}}><MiniPlayer onPress={onOpen}/></View>}
