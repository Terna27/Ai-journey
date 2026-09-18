import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import { Screen } from '../components/layout/Screen'
import {
  colors,
  radius,
  spacing,
} from '../theme'

const sections = [
  {
    symbol: '♥',
    title: 'Liked songs',
    subtitle: 'Music you saved',
  },
  {
    symbol: '≡',
    title: 'Playlists',
    subtitle: 'Your collections',
  },
  {
    symbol: '↺',
    title: 'Recently played',
    subtitle: 'Continue listening',
  },
  {
    symbol: '◉',
    title: 'Podcast history',
    subtitle: 'Episodes you played',
  },
]

export function LibraryScreen() {
  return (
    <Screen>
      <Text style={styles.eyebrow}>
        YOUR MUSIC
      </Text>

      <Text style={styles.title}>
        Library
      </Text>

      <Text style={styles.subtitle}>
        Everything you save,
        follow and listen to.
      </Text>

      <View style={styles.list}>
        {sections.map((item) => (
          <Pressable
            key={item.title}
            style={({ pressed }) => [
              styles.row,
              pressed &&
                styles.pressed,
            ]}
          >
            <View style={styles.iconBox}>
              <Text style={styles.icon}>
                {item.symbol}
              </Text>
            </View>

            <View style={styles.copy}>
              <Text
                style={styles.rowTitle}
              >
                {item.title}
              </Text>

              <Text
                style={
                  styles.rowSubtitle
                }
              >
                {item.subtitle}
              </Text>
            </View>

            <Text style={styles.arrow}>
              ›
            </Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
  },

  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -0.8,
  },

  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 11,
  },

  list: {
    gap: spacing.sm,
    marginTop: spacing.xxxl,
  },

  row: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor:
      colors.surface,
  },

  iconBox: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor:
      'rgba(255,94,58,0.10)',
  },

  icon: {
    color: colors.primaryOrange,
    fontSize: 18,
    fontWeight: '800',
  },

  copy: {
    flex: 1,
  },

  rowTitle: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '800',
  },

  rowSubtitle: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
  },

  arrow: {
    color: colors.textMuted,
    fontSize: 24,
  },

  pressed: {
    opacity: 0.72,
  },
})
