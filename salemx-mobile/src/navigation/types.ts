export type AuthStackParamList = {
  Login: undefined
  Register: undefined
  VerifyEmail: {
    email: string
  }
  ForgotPassword: undefined
  ResetPassword: {
    token: string
  }
}

export type RootTabParamList = {
  Home: undefined
  Search:
    | {
        genre?: string
      }
    | undefined
  Library: undefined
  Profile: undefined
}

export type RootStackParamList = {
  LoginGate: {
    message?: string
  }
  MainTabs: undefined
  NowPlaying: undefined
  ArtistDetails: {
    artistID: number
  }
  ReleaseDetails: {
    releaseID: number
  }
  GenreBrowse: {
    genre: string
  }
}
