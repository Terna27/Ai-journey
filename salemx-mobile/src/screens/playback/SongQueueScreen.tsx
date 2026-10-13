import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {PlaybackQueue} from '../../components/playback/PlaybackQueue';
export function SongQueueScreen({navigation}:NativeStackScreenProps<RootStackParamList,'SongQueue'>){return <PlaybackQueue initialOpen hideLauncher onDismiss={()=>navigation.goBack()}/>}
