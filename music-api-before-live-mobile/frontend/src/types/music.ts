export type Music = {
  id: number
  artist_id: number | null
  release_id: number | null
  track_number: number | null
  artist_name: string
  song_title: string
  genre: string
  image_url: string
  image_public_id: string
  audio_url: string
  audio_public_id: string
  audio_key: string
  likes: number
  loves: number
  rating: number
  date_posted: string
}

export type UploadMusicInput = {
  artistName: string
  songTitle: string
  genre: string
  
  moodIds: number[]
image: File
  audio: File
}

export type BulkUploadMusicItem = {
  clientId: string
  payload: UploadMusicInput
}

export type BulkUploadMusicStatus =
  | 'queued'
  | 'uploading'
  | 'success'
  | 'failed'

export type BulkUploadMusicResult = {
  clientId: string
  status: 'success' | 'failed'
  music?: Music
  error?: string
}

export type BulkUploadProgressEvent = {
  clientId: string
  status: BulkUploadMusicStatus
  music?: Music
  error?: string
}

export type BulkUploadMusicOptions = {
  concurrency?: number
  onProgress?: (
    event: BulkUploadProgressEvent,
  ) => void
}

