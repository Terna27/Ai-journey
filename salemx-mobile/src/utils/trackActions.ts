import type {
  TrackAction,
  TrackActionContext,
} from '../types/trackActions'

export function buildTrackActions({
  track,
  isLiked,
}: TrackActionContext): TrackAction[] {
  const actions: TrackAction[] = []

  if (isLiked === true) {
    actions.push({
      id: 'unlike',
      label: 'Remove from Liked Songs',
    })
  } else if (isLiked === false) {
    actions.push({
      id: 'like',
      label: 'Add to Liked Songs',
    })
  }

  actions.push({
    id: 'add-to-playlist',
    label: 'Add to playlist',
  })

  if (
    track.artist_id !== null
  ) {
    actions.push({
      id: 'view-artist',
      label: 'View artist',
    })
  }

  if (
    track.release_id !== null
  ) {
    actions.push({
      id: 'view-release',
      label: 'View release',
    })
  }

  actions.push({
    id: 'lyrics',
    label: 'View lyrics',
  })

  return actions
}
