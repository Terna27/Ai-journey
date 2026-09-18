import {
  createNativeStackNavigator,
} from '@react-navigation/native-stack'

import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen'
import { LoginScreen } from '../screens/auth/LoginScreen'
import { RegisterScreen } from '../screens/auth/RegisterScreen'
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen'
import { VerifyEmailScreen } from '../screens/auth/VerifyEmailScreen'
import { colors } from '../theme'
import type {
  AuthStackParamList,
} from './types'

const Stack =
  createNativeStackNavigator<AuthStackParamList>()

export function AuthNavigator() {
  return (
    <Stack.Navigator
      initialRouteName="Login"
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor:
            colors.background,
        },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen
        name="Login"
        component={LoginScreen}
      />

      <Stack.Screen
        name="ForgotPassword"
        component={ForgotPasswordScreen}
      />

      <Stack.Screen
        name="ResetPassword"
        component={ResetPasswordScreen}
      />

      <Stack.Screen
        name="Register"
        component={RegisterScreen}
      />

      <Stack.Screen
        name="VerifyEmail"
        component={VerifyEmailScreen}
      />
    </Stack.Navigator>
  )
}
