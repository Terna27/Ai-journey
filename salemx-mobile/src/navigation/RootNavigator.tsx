import { PersistentMiniPlayer } from "../components/playback/PersistentMiniPlayer";
import { MusicTriviaScreen } from "../screens/library/MusicTriviaScreen";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArtistAlertsProvider } from "../context/ArtistAlertsContext";
import { SongQueueScreen } from "../screens/playback/SongQueueScreen";
import { PremiumScreen } from "../screens/library/PremiumScreen";
import { ArtistAlertsScreen, ArtistAlertBell } from "../screens/library/ArtistAlertsScreen";
import { ListeningRecapScreen } from "../screens/library/ListeningRecapScreen";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useState, useEffect, useRef, useCallback } from "react";
import { Alert, Keyboard, StyleSheet, View } from "react-native";
import * as Notifications from "expo-notifications";
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";

import { getOwnedPodcastLive } from "../api/podcasts";
import { TabIcon } from "../components/layout/TabIcon";
import { MixHistoryTracker } from "../components/playback/MixHistoryTracker";
import { HomeMixScreen } from "../screens/details/HomeMixScreen";
import { useAuth } from "../context/AuthContext";
import {
  configureHostReminderNotifications,
  resolveHostReminderTapTarget,
} from "../notifications/hostLiveReminders";
import { ArtistDetailsScreen } from "../screens/details/ArtistDetailsScreen";
import { GenreBrowseScreen } from "../screens/details/GenreBrowseScreen";
import { MoodDetailsScreen } from "../screens/details/MoodDetailsScreen";
import { MoodsScreen } from "../screens/details/MoodsScreen";
import { ReleaseDetailsScreen } from "../screens/details/ReleaseDetailsScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { ChartsScreen } from "../screens/details/ChartsScreen";
import { HomeCollectionScreen } from "../screens/details/HomeCollectionScreen";
import { ListeningPartiesScreen } from "../screens/party/ListeningPartiesScreen";
import { ListeningPartyScreen } from "../screens/party/ListeningPartyScreen";
import { LibraryScreen } from "../screens/LibraryScreen";
import { LoginGateScreen } from "../screens/auth/LoginGateScreen";
import { NowPlayingScreen } from "../screens/playback/NowPlayingScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { PodcastsScreen } from "../screens/PodcastsScreen";
import { ReelsScreen } from "../screens/ReelsScreen";
import { ReelSocialProfileScreen } from "../screens/ReelSocialProfileScreen";
import { ReelSocialListScreen } from "../screens/ReelSocialListScreen";
import { ReelFollowNotificationsScreen } from "../screens/ReelFollowNotificationsScreen";
import { CreateReelScreen } from "../screens/CreateReelScreen";
import { ReelDraftsScreen } from "../screens/ReelDraftsScreen";
import { MyReelsScreen } from "../screens/MyReelsScreen";
import { SearchScreen } from "../screens/SearchScreen";
import { LikedSongsScreen } from "../screens/library/LikedSongsScreen";
import { PlaylistDetailsScreen } from "../screens/library/PlaylistDetailsScreen";
import { PlaylistsScreen } from "../screens/library/PlaylistsScreen";
import { RecentlyPlayedScreen } from "../screens/library/RecentlyPlayedScreen";
import { PodcastHistoryScreen } from "../screens/library/PodcastHistoryScreen";
import { PodcastDetailsScreen } from "../screens/details/PodcastDetailsScreen";
import { LiveRoomScreen } from "../screens/LiveRoomScreen";
import { GoLiveScreen } from "../screens/GoLiveScreen";
import { MenuSheet } from "../screens/MenuScreen";
import { StartLiveScreen } from "../screens/StartLiveScreen";
import { colors } from "../theme";
import { formatDisplayLabel } from "../utils/displayLabels";
import type { RootStackParamList, RootTabParamList } from "./types";

const Tab = createBottomTabNavigator<RootTabParamList>();

const Stack = createNativeStackNavigator<RootStackParamList>();

function MainTabs({
  onStackNavReady,
}: {
  onStackNavReady?: (
    nav: NativeStackNavigationProp<RootStackParamList>,
  ) => void;
}) {
 const alertInsets=useSafeAreaInsets();
  const { status } = useAuth();
  const [menuVisible, setMenuVisible] = useState(false);

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  useEffect(() => {
    onStackNavReady?.(navigation);
  }, [navigation, onStackNavReady]);

  return (
    <View style={styles.tabsShell}>
      <MixHistoryTracker />
      <Tab.Navigator
        initialRouteName="Home"
        screenOptions={{
          headerShown: false,

          sceneStyle: {
            backgroundColor: colors.background,
          },

          tabBarHideOnKeyboard: true,

          tabBarActiveTintColor: colors.accentTurquoise,

          tabBarInactiveTintColor: colors.textMuted,

          tabBarStyle: {
            height: 68,
            paddingTop: 6,
            paddingBottom: 7,
            borderTopWidth: 1,
            borderTopColor: "rgba(255, 255, 255, 0.06)",
            backgroundColor: colors.darkCharcoal,
            elevation: 8,
          },

          tabBarLabelStyle: {
            fontSize: 9,
            fontWeight: "700",
          },
        }}
      >
        <Tab.Screen
          name="Home"
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon name="home" focused={focused} />
            ),
          }}
        >
          {() => (
            <HomeScreen
              onOpenProfileMenu={() => {
                setMenuVisible(true);
              }}
            />
          )}
        </Tab.Screen>

        <Tab.Screen
          name="Search"
          component={SearchScreen}
          listeners={{
            tabPress: (event) => {
              if (status !== "authenticated") {
                event.preventDefault();

                navigation.navigate("LoginGate", {
                  message: "Create a free account or log in to search Salem-X.",
                });
              }
            },
          }}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon name="search" focused={focused} />
            ),
          }}
        />

        <Tab.Screen
          name="GoLive"
          component={GoLiveScreen}
          listeners={{
            tabPress: (event) => {
              if (status !== "authenticated") {
                event.preventDefault();

                navigation.navigate("LoginGate", {
                  message:
                    "Create a free account or log in to schedule and host live podcasts.",
                });
              }
            },
          }}
          options={{
            title: "Go Live",
            tabBarIcon: ({ focused }) => (
              <TabIcon name="live" focused={focused} />
            ),
          }}
        />

        <Tab.Screen
          name="Library"
          component={LibraryScreen}
          listeners={{
            tabPress: (event) => {
              if (status !== "authenticated") {
                event.preventDefault();

                navigation.navigate("LoginGate", {
                  message:
                    "Sign in to access your liked songs, playlists and listening history.",
                });
              }
            },
          }}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon name="library" focused={focused} />
            ),
          }}
        />
      </Tab.Navigator>

<View style={{position:"absolute",top:alertInsets.top+33,right:16,backgroundColor:colors.surface,borderRadius:10}}><ArtistAlertBell/></View>
      <MenuSheet visible={menuVisible} onClose={() => setMenuVisible(false)} />


    </View>
  );
}

export function RootNavigator() {
 const [activeRoute,setActiveRoute]=useState('MainTabs');const [activeTab,setActiveTab]=useState('Home');const [keyboard,setKeyboard]=useState(false);const openPlayer=useRef<()=>void>(()=>{});
 const [stackNav, setStackNav] =
   useState<NativeStackNavigationProp<RootStackParamList> | null>(null);
 const { user } = useAuth();
 const handledNotificationKeysRef = useRef<Set<string>>(new Set());

 useEffect(() => {
   configureHostReminderNotifications();
 }, []);

 const handleReminderResponse = useCallback(
   async (response: Notifications.NotificationResponse | null | undefined) => {
     if (
       !response ||
       !stackNav ||
       !user?.id ||
       response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
     ) {
       return;
     }

     const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
     if (handledNotificationKeysRef.current.has(responseKey)) {
       return;
     }
     handledNotificationKeysRef.current.add(responseKey);

     await Notifications.clearLastNotificationResponseAsync().catch(
       () => undefined,
     );

     const resolution = await resolveHostReminderTapTarget({
       data: response.notification.request.content.data,
       signedInUserId: user.id,
       fetchOwnedLive: getOwnedPodcastLive,
     });

     if (resolution.kind === "open_host_setup") {
       stackNav.navigate("LiveRoom", resolution.params);
     } else if (resolution.kind === "unavailable") {
       Alert.alert("Live reminder", resolution.message);
     }
   },
   [stackNav, user?.id],
 );

 const lastNotificationResponse = Notifications.useLastNotificationResponse();

 useEffect(() => {
   void handleReminderResponse(lastNotificationResponse);
 }, [handleReminderResponse, lastNotificationResponse]);

 useEffect(() => {
   const subscription = Notifications.addNotificationResponseReceivedListener(
     (response) => {
       void handleReminderResponse(response);
     },
   );
   return () => {
     subscription.remove();
   };
 }, [handleReminderResponse]);

 useEffect(()=>{const show=Keyboard.addListener('keyboardDidShow',()=>setKeyboard(true));const hide=Keyboard.addListener('keyboardDidHide',()=>setKeyboard(false));return()=>{show.remove();hide.remove()}},[]);

  return (
    <ArtistAlertsProvider><View style={{flex:1}}><Stack.Navigator initialRouteName="MainTabs" screenListeners={({navigation})=>{openPlayer.current=()=>navigation.navigate('NowPlaying');return {state:event=>{const navState=event.data.state;const route=navState.routes[navState.index??0];setActiveRoute(route?.name??'MainTabs');const nested=route?.state;setActiveTab(nested?.routes[nested.index??0]?.name??'Home')}}}}
      screenOptions={{headerRight:()=> <ArtistAlertBell/>,
        headerStyle: {
          backgroundColor: colors.background,
        },
        headerTintColor: colors.textPrimary,
        headerShadowVisible: false,
        contentStyle: {
          backgroundColor: colors.background,
        },

        /*
         * Salem-X native card transition.
         *
         * Keep the outgoing screen fully rendered while
         * Android performs the push/pop slide transition.
         * All stack surfaces use the Salem-X dark background.
         */
        /*
         * Use the native simple push/pop transition so the
         * outgoing Salem-X screen remains an opaque surface
         * while the previous screen is revealed underneath.
         */
        animation: "simple_push",
        presentation: "card",
        navigationBarColor: colors.background,
      }}
    >
      <Stack.Screen name="SongQueue" component={SongQueueScreen} options={{headerShown:false,presentation:"transparentModal"}}/>
      <Stack.Screen name="Premium" component={PremiumScreen} options={{title:"Premium"}}/>
      <Stack.Screen
        name="MainTabs"
        options={{
          headerShown: false,
        }}
      >
        {() => <MainTabs onStackNavReady={setStackNav} />}
      </Stack.Screen>

      <Stack.Screen
        name="LoginGate"
        component={LoginGateScreen}
        options={{
          title: "Sign in",
        }}
      />

      <Stack.Screen
        name="HomeMix"
        component={HomeMixScreen}
        options={({ route }) => ({
          title: route.params.mix === "afromix" ? "Afromix" : "PartyJam",
        })}
      />

      <Stack.Screen
        name="HomeCollection"
        component={HomeCollectionScreen}
        options={({ route }) => ({
          title:
            route.params.collection === "releases"
              ? "New releases"
              : route.params.collection === "music"
                ? "New music"
                : "Trending now",
        })}
      />

      <Stack.Screen
        name="Charts"
        component={ChartsScreen}
        options={{
          title: "Salem-X Charts",
        }}
      />

      <Stack.Screen
        name="NowPlaying"
        component={NowPlayingScreen}
        options={{
          title: "Now Playing",
        }}
      />

      <Stack.Screen
        name="LikedSongs"
        component={LikedSongsScreen}
        options={{ title: "Liked Songs" }}
      />

      <Stack.Screen name="MusicTrivia" component={MusicTriviaScreen} options={{title:"Music trivia"}} />
      <Stack.Screen name="ArtistAlerts" component={ArtistAlertsScreen} options={{title:"Artist alerts"}} />
      <Stack.Screen name="ListeningRecap" component={ListeningRecapScreen} options={{title:"Listening recap"}} />
      <Stack.Screen name="ListeningParties" component={ListeningPartiesScreen} options={{title:"Listening parties"}} />
      <Stack.Screen name="ListeningParty" component={ListeningPartyScreen} options={{title:"Listening party"}} />
      <Stack.Screen
        name="Playlists"
        component={PlaylistsScreen}
        options={{ title: "Playlists" }}
      />

      <Stack.Screen
        name="PlaylistDetails"
        component={PlaylistDetailsScreen}
        options={{ title: "Playlist" }}
      />

      <Stack.Screen
        name="RecentlyPlayed"
        component={RecentlyPlayedScreen}
        options={{ title: "Recently Played" }}
      />

      <Stack.Screen
        name="PodcastHistory"
        component={PodcastHistoryScreen}
        options={{ title: "Podcast History" }}
      />

      <Stack.Screen
        name="PodcastDetails"
        component={PodcastDetailsScreen}
        options={{ title: "Podcast" }}
      />

      <Stack.Screen
        name="Podcasts"
        component={PodcastsScreen}
        options={{ title: "Podcasts" }}
      />

      <Stack.Screen name="ReelSocialProfile" component={ReelSocialProfileScreen} options={{title:"Reels profile"}} />
      <Stack.Screen name="ReelSocialList" component={ReelSocialListScreen} options={{title:"Reels connections"}} />
      <Stack.Screen name="ReelFollowNotifications" component={ReelFollowNotificationsScreen} options={{title:"Reels notifications"}} />
      <Stack.Screen
        name="Reels"
        component={ReelsScreen}
        options={{
          headerShown: false,
          animation: "fade",
        }}
      />
      <Stack.Screen
        name="ReelDrafts"
        component={ReelDraftsScreen}
        options={{ headerShown: false, animation: "slide_from_right" }}
      />
      <Stack.Screen
        name="CreateReel"
        component={CreateReelScreen}
        options={{
          headerShown: false,
          animation: "slide_from_bottom",
        }}
      />

      <Stack.Screen
        name="MyReels"
        component={MyReelsScreen}
        options={{
          headerShown: false,
          animation: "slide_from_right",
        }}
      />

      <Stack.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ title: "Profile" }}
      />

      <Stack.Screen
        name="StartLive"
        component={StartLiveScreen}
        options={{ title: "Go Live" }}
      />

      <Stack.Screen
        name="LiveRoom"
        component={LiveRoomScreen}
        options={{
          title: "Live Podcast",
        }}
      />

      <Stack.Screen
        name="ArtistDetails"
        component={ArtistDetailsScreen}
        options={{
          title: "Artist",
        }}
      />

      <Stack.Screen
        name="ReleaseDetails"
        component={ReleaseDetailsScreen}
        options={{
          title: "Release",
        }}
      />

      <Stack.Screen
        name="GenreBrowse"
        component={GenreBrowseScreen}
        options={({ route }) => ({
          title: formatDisplayLabel(route.params.genre) || route.params.genre,
        })}
      />

      <Stack.Screen
        name="Moods"
        component={MoodsScreen}
        options={{
          title: "Moods",
        }}
      />

      <Stack.Screen
        name="MoodDetails"
        component={MoodDetailsScreen}
        options={({ route }) => ({
          title: formatDisplayLabel(route.params.name) || route.params.name,
        })}
      />
    </Stack.Navigator><PersistentMiniPlayer route={activeRoute} tab={activeTab} keyboard={keyboard} onOpen={()=>openPlayer.current()}/></View></ArtistAlertsProvider>
  );
}

const styles = StyleSheet.create({
  tabsShell: {
    flex: 1,
    backgroundColor: colors.background,
  },

  miniPlayerLayer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 68,
  },
});
