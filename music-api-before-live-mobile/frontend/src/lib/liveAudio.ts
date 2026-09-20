import {
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
} from 'livekit-client'

export type LiveRoomState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'failed'

export type LiveRoomConnection = {
  connect_url: string
  token: string
  expires_at: string
}

type StateListener = (state: LiveRoomState) => void
type CountListener = (count: number) => void

function decodeTokenExpiration(token: string): number | null {
  try {
    const payload = token.split('.')[1]
    if (!payload) return null

    const normalized = payload
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(payload.length / 4) * 4, '=')
    const decoded = JSON.parse(atob(normalized)) as { exp?: number }

    return typeof decoded.exp === 'number' ? decoded.exp * 1000 : null
  } catch {
    return null
  }
}

export function validateLiveConnection(connection: LiveRoomConnection): URL {
  const connectURL = connection.connect_url.trim()
  const token = connection.token.trim()

  if (!connectURL || !token) {
    throw new Error('The server returned incomplete live-room credentials.')
  }

  let parsed: URL
  try {
    parsed = new URL(connectURL)
  } catch {
    throw new Error('The server returned an invalid LiveKit connection URL.')
  }

  if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    throw new Error('The LiveKit connection URL must use ws:// or wss://.')
  }

  if (window.location.protocol === 'https:' && parsed.protocol !== 'wss:') {
    throw new Error('A secure page requires a secure wss:// LiveKit connection.')
  }

  const tokenExpiration = decodeTokenExpiration(token)
  const declaredExpiration = Date.parse(connection.expires_at)

  if (
    (tokenExpiration !== null && tokenExpiration <= Date.now() + 5_000) ||
    (!Number.isNaN(declaredExpiration) && declaredExpiration <= Date.now())
  ) {
    throw new Error('The live-room credential has expired. Request a new one.')
  }

  return parsed
}

export function liveConnectionError(error: unknown, connectURL?: string): string {
  const original = error instanceof Error ? error.message : 'Unknown connection error'
  let host = ''

  try {
    host = connectURL ? new URL(connectURL).host : ''
  } catch {
    // The validation error already explains an invalid URL.
  }

  if (/signal connection|networkerror|failed to fetch|websocket/i.test(original)) {
    return host
      ? `Could not reach the live service at ${host}. Check LIVEKIT_URL and this browser's network, then try again.`
      : 'Could not reach the live service. Check the server LiveKit configuration and try again.'
  }

  if (/permission|notallowed|denied/i.test(original)) {
    return 'Microphone permission was denied. Allow microphone access in the browser and try again.'
  }

  return original
}

export class LiveAudioRoom {
  private readonly audioElement: HTMLAudioElement
  private room: Room | null = null
  private state: LiveRoomState = 'idle'
  private stateListeners = new Set<StateListener>()
  private countListeners = new Set<CountListener>()

  constructor(audioElement: HTMLAudioElement) {
    this.audioElement = audioElement
  }

  getState(): LiveRoomState {
    return this.state
  }

  onStateChange(listener: StateListener): () => void {
    this.stateListeners.add(listener)
    listener(this.state)
    return () => this.stateListeners.delete(listener)
  }

  onParticipantCountChange(listener: CountListener): () => void {
    this.countListeners.add(listener)
    listener(this.room?.remoteParticipants.size ?? 0)
    return () => this.countListeners.delete(listener)
  }

  async connect(connection: LiveRoomConnection, publishMicrophone: boolean): Promise<void> {
    if (this.room) {
      throw new Error('This live-room connection is already active.')
    }

    const parsedURL = validateLiveConnection(connection)
    this.setState('connecting')

    const room = new Room({
      adaptiveStream: true,
      dynacast: publishMicrophone,
      disconnectOnPageLeave: true,
    })

    this.room = room
    this.bindRoomEvents(room)

    try {
      await room.connect(parsedURL.toString(), connection.token, {
        autoSubscribe: true,
      })

      this.attachExistingAudio(room)
      this.emitParticipantCount()

      if (publishMicrophone) {
        await room.localParticipant.setMicrophoneEnabled(true)
      }

      this.setState('connected')
    } catch (error) {
      await this.closeRoom(room)
      this.setState('failed')
      throw new Error(liveConnectionError(error, connection.connect_url))
    }
  }

  async setMicrophone(enabled: boolean): Promise<void> {
    if (!this.room || this.room.state !== ConnectionState.Connected) {
      throw new Error('Connect to the live room before changing the microphone.')
    }

    await this.room.localParticipant.setMicrophoneEnabled(enabled)
  }

  async disconnect(): Promise<void> {
    const room = this.room

    if (!room) {
      this.clearAudio()
      this.setState('disconnected')
      return
    }

    await this.closeRoom(room)
    this.setState('disconnected')
  }

  private bindRoomEvents(room: Room): void {
    room.on(RoomEvent.ParticipantConnected, () => this.emitParticipantCount())
    room.on(RoomEvent.ParticipantDisconnected, () => this.emitParticipantCount())

    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio) {
        track.attach(this.audioElement)
        void this.audioElement.play().catch(() => undefined)
      }
    })

    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio) {
        track.detach(this.audioElement)
      }
    })

    room.on(RoomEvent.Reconnecting, () => this.setState('reconnecting'))
    room.on(RoomEvent.Reconnected, () => this.setState('connected'))
    room.on(RoomEvent.Disconnected, () => {
      if (this.room === room) {
        this.room = null
        this.clearAudio()
        this.emitParticipantCount()
        this.setState('disconnected')
      }
    })
  }

  private attachExistingAudio(room: Room): void {
    for (const participant of room.remoteParticipants.values()) {
      for (const publication of participant.audioTrackPublications.values()) {
        publication.track?.attach(this.audioElement)
      }
    }
  }

  private async closeRoom(room: Room): Promise<void> {
    if (this.room === room) {
      this.room = null
    }

    room.removeAllListeners()

    try {
      await room.disconnect(true)
    } finally {
      this.clearAudio()
      this.emitParticipantCount()
    }
  }

  private clearAudio(): void {
    this.audioElement.pause()
    this.audioElement.srcObject = null
    this.audioElement.removeAttribute('src')
    this.audioElement.load()
  }

  private emitParticipantCount(): void {
    const count = this.room?.remoteParticipants.size ?? 0
    for (const listener of this.countListeners) listener(count)
  }

  private setState(state: LiveRoomState): void {
    this.state = state
    for (const listener of this.stateListeners) listener(state)
  }
}
