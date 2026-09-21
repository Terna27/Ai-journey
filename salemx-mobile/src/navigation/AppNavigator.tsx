import type { NavigatorScreenParams } from "@react-navigation/native";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { useAuth } from "../context/AuthContext";
import { colors } from "../theme";
import { AuthNavigator } from "./AuthNavigator";
import { RootNavigator } from "./RootNavigator";
import type { AuthStackParamList } from "./types";

export type AppStackParamList = {
  Root: undefined;
  Auth: NavigatorScreenParams<AuthStackParamList> | undefined;
};

const Stack = createNativeStackNavigator<AppStackParamList>();

export function AppNavigator() {
  const { status } = useAuth();

  if (status === "restoring") {
    return (
      <View style={styles.restoring}>
        <ActivityIndicator size="large" color={colors.primaryOrange} />
      </View>
    );
  }

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: "fade",
        contentStyle: {
          backgroundColor: colors.background,
        },
      }}
    >
      {status === "authenticated" ? (
        <Stack.Screen name="Root" component={RootNavigator} />
      ) : (
        <Stack.Screen name="Auth" component={AuthNavigator} />
      )}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  restoring: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
});
