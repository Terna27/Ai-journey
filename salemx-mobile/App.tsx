import {
  NavigationContainer,
  DarkTheme,
} from '@react-navigation/native'
import type { LinkingOptions } from '@react-navigation/native'
import type { AppStackParamList } from './src/navigation/AppNavigator'
import { StatusBar } from 'expo-status-bar'
import {
  SafeAreaProvider,
} from 'react-native-safe-area-context'

import { RecommendationAccount } from './src/components/music/RecommendationAccount'
import { PremiumProvider } from './src/context/PremiumContext'
import { AuthProvider } from './src/context/AuthContext'
import { PlatformSettingsProvider } from './src/context/PlatformSettingsContext'
import { PlaybackProvider } from './src/context/PlaybackContext'
import { AppNavigator } from './src/navigation/AppNavigator'
import { ErrorBoundary } from './src/components/common/ErrorBoundary'
import { configureHostReminderNotifications } from './src/notifications/hostLiveReminders'
import { colors } from './src/theme'

configureHostReminderNotifications()

const linking: LinkingOptions<AppStackParamList> = {
  prefixes: ['salemx://', 'https://salemx.com.ng', 'https://www.salemx.com.ng'],

  config: {
    screens: {
      Auth: { screens: { ResetPassword: 'reset-password' } },
      SharedTrack: { path: 'share.html', alias: ['track/:musicID'] },
    },
  },
}

const navigationTheme = {
  ...DarkTheme,

  colors: {
    ...DarkTheme.colors,
    primary: colors.primaryOrange,
    background: colors.background,
    card: colors.surface,
    text: colors.textPrimary,
    border: colors.border,
    notification:
      colors.primaryOrange,
  },
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <NavigationContainer
          theme={navigationTheme}
          linking={linking}
        >
          <StatusBar
            style="light"
          />

          <PlatformSettingsProvider>
            <AuthProvider>
              <RecommendationAccount/><PremiumProvider><PlaybackProvider>
                <AppNavigator />
              </PlaybackProvider></PremiumProvider>
            </AuthProvider>
          </PlatformSettingsProvider>
        </NavigationContainer>
      </ErrorBoundary>
    </SafeAreaProvider>
  )
}
