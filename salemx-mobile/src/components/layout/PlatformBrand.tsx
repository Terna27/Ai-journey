import {
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  usePlatformSettings,
} from '../../context/PlatformSettingsContext'

import {
  colors,
  radius,
  spacing,
} from '../../theme'

type PlatformBrandProps = {
  compact?: boolean
}

export function PlatformBrand({
  compact = false,
}: PlatformBrandProps) {
  const {
    settings,
  } = usePlatformSettings()

  return (
    <View
      style={styles.container}
    >
      {settings.logo_url ? (
        <Image
          accessibilityLabel={`${settings.platform_name} logo`}
          source={{
            uri: settings.logo_url,
          }}
          resizeMode="contain"
          style={[
            styles.logo,

            compact &&
              styles.logoCompact,
          ]}
        />
      ) : (
        <View
          style={[
            styles.fallbackLogo,

            compact &&
              styles.logoCompact,
          ]}
        >
          <Text
            style={
              styles.fallbackMark
            }
          >
            S
          </Text>
        </View>
      )}

      <Text
        numberOfLines={1}
        style={[
          styles.name,

          compact &&
            styles.nameCompact,
        ]}
      >
        {settings.platform_name}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 0,
  },

  logo: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
  },

  logoCompact: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
  },

  fallbackLogo: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor:
      colors.primaryOrange,
  },

  fallbackMark: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '900',
  },

  name: {
    flexShrink: 1,
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.35,
  },

  nameCompact: {
    fontSize: 15,
  },
})
