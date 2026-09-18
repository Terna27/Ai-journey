import {
  useEffect,
  useState,
} from 'react'

import {
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  colors,
  radius,
} from '../../theme'

type ArtworkProps = {
  uri?: string | null
  label: string
  size?: number
  radiusValue?: number
}

export function Artwork({
  uri,
  label,
  size = 150,
  radiusValue = radius.md,
}: ArtworkProps) {
  const [failed, setFailed] =
    useState(false)

  useEffect(() => {
    setFailed(false)
  }, [uri])

  const dimensions = {
    width: size,
    height: size,
    borderRadius: radiusValue,
  }

  if (!uri || failed) {
    return (
      <View
        style={[
          styles.artwork,
          styles.fallback,
          dimensions,
        ]}
      >
        <Text style={styles.fallbackMark}>
          ♪
        </Text>
      </View>
    )
  }

  return (
    <Image
      accessibilityLabel={label}
      source={{ uri }}
      resizeMode="cover"
      onError={() => {
        setFailed(true)
      }}
      style={[
        styles.artwork,
        dimensions,
      ]}
    />
  )
}

const styles = StyleSheet.create({
  artwork: {
    backgroundColor:
      colors.surfaceElevated,
  },

  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },

  fallbackMark: {
    color: colors.primaryOrange,
    fontSize: 30,
    fontWeight: '800',
  },
})
