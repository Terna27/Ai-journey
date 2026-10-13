# Podcast uploads, deletion and Home discovery

1. Run the supplied installer from ~/Ai-journey. It backs up replaced files and stops before making changes if it encounters unknown edits.
2. In salemx-mobile, run `npx expo install expo-document-picker` then `npx tsc --noEmit`.
3. Open `music-api/migrations/0056_podcast_monthly_visits.up.sql` and paste its complete SQL into the Neon SQL editor for the same branch/database used by the deployed API. Execute it once (it is safe to repeat). This does not need local PostgreSQL.
4. Deploy the updated music-api backend to Render after applying the migration. Include the new internal/repository, internal/services and internal/handler files and the updated cmd/server/main.go, repository/podcast.go, handler/podcast.go and handler/podcast_media.go. Cloudinary configuration already used for artwork is also needed for audio. No new merchant/payment setup is needed.
5. Build and install a new Android development build (`npx expo run:android` with your device/emulator connected, or your existing EAS development-build workflow). The newly added file picker is a native dependency, so the existing development binary may not include it. Reload after installing the new build.

## Where to find the features

- Go Live → Your broadcasts → select a podcast: Delete draft / Delete podcast. Deletion confirms first and removes associated episodes and their stored media. An active live session or unfinished recording must finish before deletion.
- The selected podcast also contains Upload recorded episode. Enter a title/description, choose an audio file (maximum 200 MB) and optional episode artwork (maximum 10 MB). Without episode artwork the player uses the podcast's artwork. Save draft or Upload & publish. Publish the parent podcast first. A transfer failure preserves the episode draft; retrying in the same form continues that draft. Draft episodes with uploaded audio can also be published from the episode list; any episode/draft can be deleted there.
- Home → immediately below Made for your listening: Podcasts. The section is 95% of device width and displays one card at a time, cycling through up to 10 ranked podcasts every six seconds. Tap its artwork/card to open the podcast or a dot to select a card.

## Ranking

The API ranks visible published podcasts by actual podcast-detail visits in the current UTC calendar month. A device contributes at most one visit to a podcast in each 30-minute window. The anonymous device identifier is hashed before storage; user IDs are not required. Counts start when this update is deployed and do not reconstruct past visits. Ties (including new podcasts with zero visits) use most recent publication, then ID. Deleted, draft, archived and moderated podcasts are excluded. Home refreshes the ranking every minute while focused and active and pauses cycling when backgrounded/off-screen. Background visitors, artificial device IDs and external web clients are not a fraud-proof analytics system; the metric is for discovery, not payments.

## Upload notes

Supported server audio types include MP3, M4A/MP4, WAV, OGG, AAC and WebM. The audio picker copies the chosen file into app cache for native multipart upload. Audio never becomes public until the upload succeeds and the episode is explicitly published. Duration metadata is read without playing the audio; the player can determine runtime if metadata cannot be loaded promptly.

The media handler grants upload requests a ten-minute read/write deadline. If a reverse proxy enforces a shorter request deadline, configure that deployment accordingly; larger files or slow connections may still require smaller uploads. All deletion endpoints retain API ownership checks.

## Verification performed

- TypeScript check and Android production bundle.
- Existing creation-recovery, artwork-transfer, enlarged-text and calendar/clock tests.
- Recorded-upload retry without duplicate drafts, delayed publication and saved-draft refresh.
- Home 95% width, rotation, navigation and timer cleanup.
- Database ranking, month filtering, deduplication, moderation filtering, deletion ownership, live/recording safeguards and cascade cleanup.
