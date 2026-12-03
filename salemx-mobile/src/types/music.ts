export type MusicTrack = {
  id: number;
  artist_id: number | null;
  release_id: number | null;
  track_number: number | null;
  artist_name: string;
  song_title: string;
  genre: string;
  image_url: string;
  image_public_id: string;
  audio_url: string;
  audio_public_id: string;
  data_saver_audio_url?: string | null;
  audio_key: string;
  likes: number;
  loves: number;
  rating: number;
  date_posted: string;
};
