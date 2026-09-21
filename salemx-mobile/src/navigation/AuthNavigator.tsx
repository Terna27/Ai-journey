import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { AuthLandingScreen } from "../screens/auth/AuthLandingScreen";
import { ForgotPasswordScreen } from "../screens/auth/ForgotPasswordScreen";
import { LoginMethodScreen } from "../screens/auth/LoginMethodScreen";
import { LoginScreen } from "../screens/auth/LoginScreen";
import { RegisterScreen } from "../screens/auth/RegisterScreen";
import { ResetPasswordScreen } from "../screens/auth/ResetPasswordScreen";
import { SignUpMethodScreen } from "../screens/auth/SignUpMethodScreen";
import { VerifyEmailScreen } from "../screens/auth/VerifyEmailScreen";
import { colors } from "../theme";
import type { AuthStackParamList } from "./types";

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function AuthNavigator() {
  return (
    <Stack.Navigator
      initialRouteName="AuthLanding"
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: colors.background,
        },
        animation: "slide_from_right",
      }}
    >
      <Stack.Screen name="AuthLanding" component={AuthLandingScreen} />

      <Stack.Screen name="SignUpMethod" component={SignUpMethodScreen} />

      <Stack.Screen name="LoginMethod" component={LoginMethodScreen} />

      <Stack.Screen name="Register" component={RegisterScreen} />

      <Stack.Screen name="Login" component={LoginScreen} />

      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />

      <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />

      <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
    </Stack.Navigator>
  );
}
