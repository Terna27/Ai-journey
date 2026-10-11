# Artist and super admin song deletion

These changes target the active `music-api` backend and its web frontend.
The backup projects and Expo mobile application are unchanged.

## Apply

From your local Ai-journey repository, with the downloaded patch:

```bash
git apply --check ~/Downloads/song-deletion.patch
git apply ~/Downloads/song-deletion.patch
cd music-api
```

Load your normal backend environment, including DATABASE_URL, then apply the
migration to Neon BEFORE starting the updated API:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0046_music_media_cleanup.up.sql
go test ./...
go run ./cmd/server
```

Rebuild and deploy the web frontend using your existing deployment process:

```bash
cd frontend
npm ci
npm run build
```

## Behavior

- Existing verified artist upload access stays in place.
- Artists use My Music → Delete song, confirm deletion, and can delete only their
  own songs. My Music now loads the authenticated artist's full list, including
  hidden tracks, rather than filtering a public page of songs.
- Super admins use Administration → Music, search by title or artist, then
  Delete song. Ordinary admins retain hide/restore controls.
- Deletion removes metadata immediately. Likes, playlists, lyrics and playback
  records follow existing foreign-key rules. Reel links and trim windows are
  cleared so the reel constraints do not block deletion.
- Admin deletions are audited in the same database transaction.
- File cleanup is queued in that transaction and runs at API startup and every
  minute when R2 is configured. Failed files remain queued, with a five-minute
  delay before retry. Shared release covers and artist artwork are retained.
- Previously deleted tracks without queued cleanup are not backfilled.
- R2 configuration must remain available to process pending cleanup. The existing
  storage adapter skips legacy Cloudinary IDs; those require separate cleanup.
- Songs removed from the platform can still exist in listeners' prior downloads
  or external caches. This feature does not revoke those copies.

## Endpoints

- `GET /api/v1/me/music`: authenticated verified artist's songs.
- `DELETE /api/v1/music/{id}`: authenticated verified owner only.
- `DELETE /api/v1/admin/music/{id}`: super admin only.
- Existing `GET /api/v1/admin/music?search=...` supports admin search.

## Verification

The Go test suite and web production build passed. Additional PostgreSQL engine
checks exercised owner/non-owner permissions, admin/super-admin/suspended roles,
reel trim constraints, shared artwork, retry scheduling and transaction rollback.
No live Neon or Cloudflare account was accessed, and no live song was deleted.

After deployment, verify with disposable songs and two distinct artist accounts:
owner deletion succeeds; another artist's deletion fails; an ordinary admin's
admin-delete request is forbidden; a super admin can search and delete. Confirm
that shared artwork remains and queued audio cleanup finishes.
