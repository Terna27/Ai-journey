import { ActivityIndicator, StyleSheet, View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { useAuth } from "../context/AuthContext";
import { colors } from "../theme";
import { AuthNavigator } from "./AuthNavigator";
import { RootNavigator } from "./RootNavigator";

export type AppStackParamList = {
  Root: undefined;
  Auth: undefined;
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
      initialRouteName="Root"
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: colors.background,
        },
        animation: "simple_push",
      }}
    >
      {/* Reset nested tabs and login gates when the session changes.
          The new Root starts on Home and cannot return to the old auth flow. */}
      <Stack.Screen
        name="Root"
        component={RootNavigator}
        navigationKey={status === "authenticated" ? "member" : "guest"}
      />

      {status === "unauthenticated" && (
        <Stack.Screen
          name="Auth"
          component={AuthNavigator}
          options={{
            presentation: "card",
          }}
        />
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
