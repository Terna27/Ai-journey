# Salem-X web live podcast rewrite

This package replaces the browser-side LiveKit connection layer and hardens
the backend LiveKit configuration boundary.

## Apply

From the directory that contains `music-api`:

```bash
tar -xzf ~/Downloads/salemx-web-live-podcast-rewrite.tar.gz
cd ~/Ai-journey/music-api
```

Load the active backend environment and start the API:

```bash
unset LIVEKIT_URL
unset LIVEKIT_API_KEY
unset LIVEKIT_API_SECRET
set -a
source .env
set +a
go test ./...
go run ./cmd/server
```

In another terminal:

```bash
cd ~/Ai-journey/music-api/frontend
npm install
npm run build
npm run dev
```

The backend startup log must include the configured cloud URL. The browser's
WebSocket request must use `wss://<project>.livekit.cloud/rtc/v1`, never
`ws://localhost:7880/rtc/v1`.

## Rewritten behavior

- Validates token, expiry, URL, protocol, and HTTPS/WSS compatibility before
  attempting a connection.
- Uses the installed LiveKit SDK types directly.
- Cleans up failed and superseded rooms deterministically.
- Connects existing and newly subscribed remote audio tracks.
- Separates microphone-permission errors from signaling/network failures.
- Preserves reconnect and participant-count state.
- Stops hiding API/auth/network failures as a missing live session.
- Rejects incomplete or malformed LiveKit server configuration at startup.
- Logs the active LiveKit URL and API-key length without exposing secrets.
