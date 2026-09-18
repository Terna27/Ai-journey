import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import type {
  DiscoveryHeroArtist,
} from '../../types/artist'

import {
  ArtistHeroMedia,
} from '../media/ArtistHeroMedia'

import {
  colors,
  radius,
  spacing,
} from '../../theme'

type FeaturedArtistHeroProps = {
  artist: DiscoveryHeroArtist
  onPress?: () => void
  onPlaybackEnd?: () => void
  onPlaybackError?: () => void
}

export function FeaturedArtistHero({
  artist,
  onPress,
  onPlaybackEnd,
  onPlaybackError,
}: FeaturedArtistHeroProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        `Open featured artist ${artist.name}`
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.hero,
        pressed &&
          styles.pressed,
      ]}
    >
      <ArtistHeroMedia
        videoURL={
          artist.hero_video_url
        }
        posterURL={
          artist.hero_video_poster_url
        }
        fallbackImageURL={
          artist.profile_image_url
        }
        accessibilityLabel={
          `${artist.name} featured hero video`
        }
        height={198}
        radiusValue={radius.xl}
        bordered
        onPlaybackEnd={
          onPlaybackEnd
        }
        onPlaybackError={
          onPlaybackError
        }
      >
        <View
          pointerEvents="none"
          style={styles.scrim}
        />

        <View
          pointerEvents="none"
          style={styles.glow}
        />

        <View style={styles.content}>
          <Text style={styles.eyebrow}>
            FEATURED ARTIST
          </Text>

          <Text
            numberOfLines={2}
            style={styles.name}
          >
            {artist.name}
          </Text>

          {artist.bio ? (
            <Text
              numberOfLines={1}
              style={styles.bio}
            >
              {artist.bio}
            </Text>
          ) : null}

          <View style={styles.metaRow}>
            <Text style={styles.meta}>
              {artist.track_count === 1
                ? '1 track'
                : `${artist.track_count} tracks`}
            </Text>

            <View
              style={styles.metaDot}
            />

            <Text style={styles.meta}>
              Featured on Salem-X
            </Text>
          </View>

          <View style={styles.button}>
            <Text
              style={styles.buttonText}
            >
              View artist
            </Text>

            <Text
              style={styles.buttonArrow}
            >
              ›
            </Text>
          </View>
        </View>
      </ArtistHeroMedia>
    </Pressable>
  )
}

const styles =
  StyleSheet.create({
    hero: {
      borderRadius:
        radius.xl,

      /*
       * Soft depth below the featured
       * hero instead of a hard card edge.
       */
      shadowColor: '#000000',
      shadowOffset: {
        width: 0,
        height: 12,
      },
      shadowOpacity: 0.48,
      shadowRadius: 20,
      elevation: 10,

      marginBottom:
        spacing.sm,
      backgroundColor:
        colors.background,
    },

    scrim: {
      ...StyleSheet.absoluteFill,
      backgroundColor:
        'rgba(11,11,13,0.24)',
    },

    glow: {
      position: 'absolute',
      left: -70,
      bottom: -90,
      width: 270,
      height: 270,
      borderRadius:
        radius.pill,
      backgroundColor:
        'rgba(0,0,0,0.42)',
    },

    content: {
      flex: 1,
      justifyContent: 'flex-end',
      padding: spacing.lg,
      paddingTop: 36,
    },

    eyebrow: {
      marginBottom:
        spacing.sm,
      color:
        colors.primaryOrange,
      fontSize: 10,
      fontWeight: '900',
      letterSpacing: 1.5,
    },

    name: {
      maxWidth: '88%',
      color:
        colors.textPrimary,
      fontSize: 28,
      lineHeight: 31,
      fontWeight: '900',
      letterSpacing: -0.8,
    },

    bio: {
      maxWidth: '90%',
      marginTop: 4,
      color:
        colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
    },

    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginTop:
        spacing.sm,
    },

    meta: {
      color:
        colors.textSecondary,
      fontSize: 10,
      fontWeight: '600',
    },

    metaDot: {
      width: 3,
      height: 3,
      borderRadius:
        radius.pill,
      backgroundColor:
        colors.primaryOrange,
    },

    button: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 38,
      marginTop:
        spacing.md,
      paddingHorizontal:
        spacing.lg,
      borderRadius:
        radius.pill,
      backgroundColor:
        colors.primaryOrange,
    },

    buttonText: {
      color:
        colors.textPrimary,
      fontSize: 12,
      fontWeight: '800',
    },

    buttonArrow: {
      color:
        colors.textPrimary,
      fontSize: 20,
      lineHeight: 20,
      fontWeight: '500',
    },

    pressed: {
      opacity: 0.94,
      transform: [
        {
          scale: 0.995,
        },
      ],
    },
  })
