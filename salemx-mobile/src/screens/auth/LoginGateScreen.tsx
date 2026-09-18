import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack'
import type {
  CompositeScreenProps,
} from '@react-navigation/native'
import type {
  NativeStackScreenProps as AppNativeStackScreenProps,
} from '@react-navigation/native-stack'

import {
  PlatformBrand,
} from '../../components/layout/PlatformBrand'
import {
  colors,
  radius,
  spacing,
} from '../../theme'
import type {
  RootStackParamList,
} from '../../navigation/types'
import type {
  AppStackParamList,
} from '../../navigation/AppNavigator'

type Props =
  CompositeScreenProps<
    NativeStackScreenProps<
      RootStackParamList,
      'LoginGate'
    >,
    AppNativeStackScreenProps<
      AppStackParamList
    >
  >

export function LoginGateScreen({
  navigation,
  route,
}: Props) {
  const message =
    route.params?.message ??
    'Sign in to continue.'

  return (
    <View style={styles.screen}>
      <PlatformBrand />

      <View style={styles.content}>
        <View style={styles.lock}>
          <Text style={styles.lockMark}>
            ♪
          </Text>
        </View>

        <Text style={styles.title}>
          Sign in to continue
        </Text>

        <Text style={styles.message}>
          {message}
        </Text>

        <Text style={styles.publicNote}>
          You can continue discovering
          music, artists, releases and
          genres without an account.
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign in"
          onPress={() => {
            navigation.navigate('Auth')
          }}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed &&
              styles.pressed,
          ]}
        >
          <Text
            style={styles.primaryText}
          >
            Sign in or create account
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue browsing"
          onPress={() => {
            navigation.goBack()
          }}
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed &&
              styles.pressed,
          ]}
        >
          <Text
            style={styles.secondaryText}
          >
            Continue browsing
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles =
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor:
        colors.background,
      padding: spacing.xl,
    },

    content: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },

    lock: {
      width: 76,
      height: 76,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius:
        radius.pill,
      backgroundColor:
        'rgba(255,94,58,0.12)',
    },

    lockMark: {
      color:
        colors.primaryOrange,
      fontSize: 34,
      fontWeight: '900',
    },

    title: {
      marginTop:
        spacing.xxl,
      color:
        colors.textPrimary,
      fontSize: 26,
      fontWeight: '900',
      textAlign: 'center',
    },

    message: {
      marginTop:
        spacing.md,
      color:
        colors.textSecondary,
      fontSize: 14,
      lineHeight: 21,
      textAlign: 'center',
    },

    publicNote: {
      marginTop:
        spacing.lg,
      maxWidth: 320,
      color:
        colors.textMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
    },

    primaryButton: {
      width: '100%',
      minHeight: 52,
      marginTop:
        spacing.xxxl,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius:
        radius.md,
      backgroundColor:
        colors.primaryOrange,
    },

    primaryText: {
      color:
        colors.textPrimary,
      fontSize: 14,
      fontWeight: '900',
    },

    secondaryButton: {
      minHeight: 48,
      marginTop:
        spacing.md,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal:
        spacing.xl,
    },

    secondaryText: {
      color:
        colors.textSecondary,
      fontSize: 13,
      fontWeight: '700',
    },

    pressed: {
      opacity: 0.7,
    },
  })
