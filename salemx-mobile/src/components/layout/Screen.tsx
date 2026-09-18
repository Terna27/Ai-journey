import type {
  PropsWithChildren,
} from 'react'

import {
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'

import {
  colors,
  spacing,
} from '../../theme'

type ScreenProps = PropsWithChildren<{
  scroll?: boolean
}>

export function Screen({
  children,
  scroll = true,
}: ScreenProps) {
  if (!scroll) {
    return (
      <View style={styles.screen}>
        {children}
      </View>
    )
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={
        styles.content
      }
      showsVerticalScrollIndicator={
        false
      }
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor:
      colors.background,
  },

  content: {
    flexGrow: 1,
    paddingHorizontal:
      spacing.lg,
    paddingTop: spacing.md,

    // Future mini-player will occupy
    // the area immediately above tabs.
    paddingBottom: 120,
  },
})
