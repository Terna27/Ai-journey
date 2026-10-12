import { useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SharedTrackScreen, PENDING_SHARED_MOMENT } from "../screens/playback/SharedTrackScreen";
import type { NavigatorScreenParams } from "@react-navigation/native";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { useAuth } from "../context/AuthContext";
import { colors } from "../theme";
import { AuthNavigator } from "./AuthNavigator";
import { RootNavigator } from "./RootNavigator";
import type { AuthStackParamList } from "./types";

export type AppStackParamList = {
  SharedTrack: { musicID: number | string; t?: number | string };
  Root: undefined;
  Auth: NavigatorScreenParams<AuthStackParamList> | undefined;
};

const Stack = createNativeStackNavigator<AppStackParamList>();

function RootWithSharedLink() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(PENDING_SHARED_MOMENT).then(async raw => {
      if (!active || !raw) return;
      const params = JSON.parse(raw) as AppStackParamList['SharedTrack'];
      await AsyncStorage.removeItem(PENDING_SHARED_MOMENT);
      if (active) navigation.navigate('SharedTrack', params);
    }).catch(() => { /* A corrupt pending link must not prevent normal login. */ });
    return () => { active = false; };
  }, [navigation]);
  return <RootNavigator />;
}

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
        <Stack.Screen name="Root" component={RootWithSharedLink} />
      ) : (
        <Stack.Screen name="Auth" component={AuthNavigator} />
      )}
      <Stack.Screen name="SharedTrack" component={SharedTrackScreen} />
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
