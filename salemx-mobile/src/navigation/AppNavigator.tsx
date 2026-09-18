import {
  ActivityIndicator,
  StyleSheet,
  View,
} from 'react-native'
import {
  createNativeStackNavigator,
} from '@react-navigation/native-stack'

import {
  useAuth,
} from '../context/AuthContext'
import {
  colors,
} from '../theme'
import {
  AuthNavigator,
} from './AuthNavigator'
import {
  RootNavigator,
} from './RootNavigator'

export type AppStackParamList = {
  Root: undefined
  Auth: undefined
}

const Stack =
  createNativeStackNavigator<AppStackParamList>()

export function AppNavigator() {
  const { status } = useAuth()

  if (status === 'restoring') {
    return (
      <View style={styles.restoring}>
        <ActivityIndicator
          size="large"
          color={
            colors.primaryOrange
          }
        />
      </View>
    )
  }

  return (
    <Stack.Navigator
      initialRouteName="Root"
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor:
            colors.background,
        },
        animation: 'simple_push',
      }}
    >
      <Stack.Screen
        name="Root"
        component={RootNavigator}
      />

      <Stack.Screen
        name="Auth"
        component={AuthNavigator}
        options={{
          presentation: 'card',
        }}
      />
    </Stack.Navigator>
  )
}

const styles =
  StyleSheet.create({
    restoring: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        colors.background,
    },
  })
