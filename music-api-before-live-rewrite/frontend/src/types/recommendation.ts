import type {
  Music,
} from './music'

export type HomeRecommendation = {
  mode:
    | 'PERSONALIZED'
    | 'POPULAR'

  title: string

  subtitle: string

  anchor?: Music

  tracks: Music[]
}
