import {
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs'
import {
  StyleSheet,
  View,
} from 'react-native'
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack'
import {
  useNavigation,
} from '@react-navigation/native'

import { TabIcon } from '../components/layout/TabIcon'
import { MiniPlayer } from '../components/playback/MiniPlayer'
import { useAuth } from '../context/AuthContext'
import { ArtistDetailsScreen } from '../screens/details/ArtistDetailsScreen'
import { GenreBrowseScreen } from '../screens/details/GenreBrowseScreen'
import { ReleaseDetailsScreen } from '../screens/details/ReleaseDetailsScreen'
import { HomeScreen } from '../screens/HomeScreen'
import { LibraryScreen } from '../screens/LibraryScreen'
import { LoginGateScreen } from '../screens/auth/LoginGateScreen'
import { NowPlayingScreen } from '../screens/playback/NowPlayingScreen'
import { ProfileScreen } from '../screens/ProfileScreen'
import { SearchScreen } from '../screens/SearchScreen'
import { colors } from '../theme'
import type {
  RootStackParamList,
  RootTabParamList,
} from './types'

const Tab =
  createBottomTabNavigator<RootTabParamList>()

const Stack =
  createNativeStackNavigator<RootStackParamList>()

function MainTabs() {
  const {
    status,
  } = useAuth()

  const navigation =
    useNavigation<
      NativeStackNavigationProp<
        RootStackParamList
      >
    >()

  return (
    <View style={styles.tabsShell}>
      <Tab.Navigator
      initialRouteName="Home"
      screenOptions={{
        headerShown: false,

        sceneStyle: {
          backgroundColor:
            colors.background,
        },

        tabBarHideOnKeyboard: true,

        tabBarActiveTintColor:
          colors.primaryOrange,

        tabBarInactiveTintColor:
          colors.textMuted,

        tabBarStyle: {
          height: 68,
          paddingTop: 6,
          paddingBottom: 7,
          borderTopWidth: 1,
          borderTopColor:
            colors.border,
          backgroundColor:
            colors.surface,
          elevation: 0,
        },

        tabBarLabelStyle: {
          fontSize: 9,
          fontWeight: '700',
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarIcon: ({
            focused,
          }) => (
            <TabIcon
              name="home"
              focused={focused}
            />
          ),
        }}
      />

      <Tab.Screen
        name="Search"
        component={SearchScreen}
        options={{
          tabBarIcon: ({
            focused,
          }) => (
            <TabIcon
              name="search"
              focused={focused}
            />
          ),
        }}
      />

      <Tab.Screen
        name="Library"
        component={LibraryScreen}
        listeners={{
          tabPress: event => {
            if (
              status !==
              'authenticated'
            ) {
              event.preventDefault()

              navigation.navigate(
                'LoginGate',
                {
                  message:
                    'Sign in to access your liked songs, playlists and listening history.',
                },
              )
            }
          },
        }}
        options={{
          tabBarIcon: ({
            focused,
          }) => (
            <TabIcon
              name="library"
              focused={focused}
            />
          ),
        }}
      />

      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          title: 'Me',

          tabBarIcon: ({
            focused,
          }) => (
            <TabIcon
              name="profile"
              focused={focused}
            />
          ),
        }}
      />
      </Tab.Navigator>

      <View
        pointerEvents="box-none"
        style={styles.miniPlayerLayer}
      >
        <MiniPlayer
          onPress={() => {
            navigation.navigate(
              'NowPlaying',
            )
          }}
        />
      </View>
    </View>
  )
}

export function RootNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor:
            colors.background,
        },
        headerTintColor:
          colors.textPrimary,
        headerShadowVisible: false,
        contentStyle: {
          backgroundColor:
            colors.background,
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
        animation: 'simple_push',
        presentation: 'card',
        navigationBarColor:
          colors.background,
      }}
    >
      <Stack.Screen
        name="MainTabs"
        component={MainTabs}
        options={{
          headerShown: false,
        }}
      />

      <Stack.Screen
        name="LoginGate"
        component={LoginGateScreen}
        options={{
          title: 'Sign in',
        }}
      />

      <Stack.Screen
        name="NowPlaying"
        component={NowPlayingScreen}
        options={{
          title: 'Now Playing',
        }}
      />

      <Stack.Screen
        name="ArtistDetails"
        component={ArtistDetailsScreen}
        options={{
          title: 'Artist',
        }}
      />

      <Stack.Screen
        name="ReleaseDetails"
        component={ReleaseDetailsScreen}
        options={{
          title: 'Release',
        }}
      />

      <Stack.Screen
        name="GenreBrowse"
        component={GenreBrowseScreen}
        options={({ route }) => ({
          title: route.params.genre,
        })}
      />
    </Stack.Navigator>
  )
}


const styles =
  StyleSheet.create({
    tabsShell: {
      flex: 1,
      backgroundColor:
        colors.background,
    },

    miniPlayerLayer: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 68,
    },
  })
