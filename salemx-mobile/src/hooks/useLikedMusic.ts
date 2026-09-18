import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  getLikedMusic,
  likeMusic,
  unlikeMusic,
} from '../api/likes'

export function useLikedMusic(
  enabled: boolean,
) {
  const [
    likedIDs,
    setLikedIDs,
  ] = useState<Set<number>>(
    () => new Set(),
  )

  const [
    loading,
    setLoading,
  ] = useState(enabled)

  const [
    error,
    setError,
  ] = useState('')

  const refresh = useCallback(
    async () => {
      if (!enabled) {
        setLikedIDs(new Set())
        setLoading(false)
        setError('')
        return
      }

      setLoading(true)
      setError('')

      try {
        const tracks =
          await getLikedMusic()

        setLikedIDs(
          new Set(
            tracks.map(
              (track) => track.id,
            ),
          ),
        )
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Unable to load liked songs.',
        )
      } finally {
        setLoading(false)
      }
    },
    [enabled],
  )

  useEffect(() => {
    void refresh()
  }, [refresh])

  const isLiked = useCallback(
    (musicID: number) =>
      likedIDs.has(musicID),
    [likedIDs],
  )

  const like = useCallback(
    async (musicID: number) => {
      await likeMusic(musicID)

      setLikedIDs((current) => {
        const next = new Set(current)
        next.add(musicID)
        return next
      })
    },
    [],
  )

  const unlike = useCallback(
    async (musicID: number) => {
      await unlikeMusic(musicID)

      setLikedIDs((current) => {
        const next = new Set(current)
        next.delete(musicID)
        return next
      })
    },
    [],
  )

  return {
    loading,
    error,
    isLiked,
    like,
    unlike,
    refresh,
  }
}
