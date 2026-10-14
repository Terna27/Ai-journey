export type AuthStackParamList = {
  AuthLanding: undefined;
  SignUpMethod: undefined;
  LoginMethod: undefined;
  Login: undefined;
  Register:
    | {
        message?: string;
      }
    | undefined;
  VerifyEmail: {
    email: string;
  };
  ForgotPassword: undefined;
  ResetPassword: {
    token: string;
  };
};

export type RootTabParamList = {
  Home: undefined;
  Search:
    | {
        genre?: string;
      }
    | undefined;
  GoLive: undefined;
  Library: undefined;
  Menu: undefined;
};

export type RootStackParamList = {
  HomeMix: { mix: "afromix" | "partyjam" };
  HomeCollection: {
    collection: "releases" | "music" | "trending";
  };
  LoginGate: {
    message?: string;
  };
  MainTabs: undefined;
  NowPlaying: undefined;
  ArtistDetails: {
    artistID: number;
  };
  ReleaseDetails: {
    releaseID: number;
  };
  GenreBrowse: {
    genre: string;
  };
  Moods: undefined;
  MoodDetails: {
    slug: string;
    name: string;
  };
  LikedSongs: undefined;
  ListeningParties: { track?: import("../types/music").MusicTrack } | undefined;
  SongQueue: undefined;
  ListeningParty: { id: string; code?: string };
  Premium: undefined;
  Playlists: undefined;
  PlaylistDetails: {
    playlistID: number;
  };
  MusicTrivia: undefined;
  ArtistAlerts: undefined;
  ListeningRecap: undefined;
  RecentlyPlayed: undefined;
  PodcastDetails: {
    slug: string;
  };
  PodcastHistory: undefined;
  Podcasts: undefined;
  Reels: undefined;
  CreateReel: { draftId?: string } | undefined;
  ReelDrafts: undefined;
  MyReels: undefined;
  Profile: undefined;
  LiveRoom: {
    mode: "host" | "listener";
    sessionID: string;
    episodeID: number;
    episodeTitle: string;
    podcastTitle: string;
    artworkURL?: string;
    sessionStatus: "SCHEDULED" | "LIVE";
  };
  StartLive: undefined;
};
