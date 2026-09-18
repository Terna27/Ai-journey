export type Mood = {
  id: number
  name: string
  slug: string
  description: string
  is_active: boolean
  sort_order: number
  track_count: number
}

export type MoodListResponse = {
  moods: Mood[]
}


import type { Music } from "./music"

export type MoodTracksResponse = {
  mood: Mood
  tracks: Music[]
}
