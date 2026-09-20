import {
  useEffect,
  useState,
} from "react";

import { usePlayer } from "../../context/PlayerContext";

import LyricsPanel from "./LyricsPanel";
import QueuePanel from "./QueuePanel";

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return `${minutes}:${remainingSeconds
    .toString()
    .padStart(2, "0")}`;
}

import SaveTrackButton from "../music/SaveTrackButton";

type PlayerIconProps = {
  name:
    | "back"
    | "collapse"
    | "expand"
    | "lyrics"
    | "next"
    | "pause"
    | "play"
    | "previous"
    | "queue"
    | "repeat"
    | "shuffle";
};

function PlayerIcon({ name }: PlayerIconProps) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (name === "play") {
    return (
      <svg {...common} viewBox="0 0 24 24">
        <path
          d="M8.2 5.4v13.2L19 12 8.2 5.4Z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    );
  }

  if (name === "pause") {
    return (
      <svg {...common}>
        <path
          d="M8 5v14M16 5v14"
          strokeWidth="2.6"
        />
      </svg>
    );
  }

  if (name === "previous") {
    return (
      <svg {...common}>
        <path d="M6 5v14" />
        <path
          d="m18 6-9 6 9 6V6Z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    );
  }

  if (name === "next") {
    return (
      <svg {...common}>
        <path d="M18 5v14" />
        <path
          d="m6 6 9 6-9 6V6Z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    );
  }

  if (name === "shuffle") {
    return (
      <svg {...common}>
        <path d="M4 7h2.5c2.4 0 3.5 1.3 5 3.5l1 1.5c1.5 2.2 2.6 3.5 5 3.5H20" />
        <path d="m17 12.5 3 3-3 3" />
        <path d="M4 17h2.5c1.6 0 2.7-.6 3.7-1.7" />
        <path d="M14.2 8.7c.9-1.1 1.9-1.7 3.3-1.7H20" />
        <path d="m17 4 3 3-3 3" />
      </svg>
    );
  }

  if (name === "repeat") {
    return (
      <svg {...common}>
        <path d="M17 2.8 20.2 6 17 9.2" />
        <path d="M20 6H8a4 4 0 0 0-4 4v1" />
        <path d="m7 21.2-3.2-3.2L7 14.8" />
        <path d="M4 18h12a4 4 0 0 0 4-4v-1" />
      </svg>
    );
  }

  if (name === "lyrics") {
    return (
      <svg {...common}>
        <path d="M9 18V6l9-2v12" />
        <circle cx="6.5" cy="18" r="2.5" />
        <circle cx="15.5" cy="16" r="2.5" />
      </svg>
    );
  }

  if (name === "queue") {
    return (
      <svg {...common}>
        <path d="M10 6h10M10 12h10M10 18h10" />
        <circle
          cx="4"
          cy="6"
          r="1"
          fill="currentColor"
          stroke="none"
        />
        <circle
          cx="4"
          cy="12"
          r="1"
          fill="currentColor"
          stroke="none"
        />
        <circle
          cx="4"
          cy="18"
          r="1"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    );
  }

  if (name === "collapse" || name === "back") {
    return (
      <svg {...common}>
        <path d="m6 9 6 6 6-6" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="m8 16 8-8" />
      <path d="M9 8h7v7" />
    </svg>
  );
}

function MusicPlayer() {
  const {
    currentTrack,
    currentPlayableItem,
    isPlaying,
    currentTime,
    duration,
    playbackError,
    togglePlay,
    seek,
    playNext,
    playPrevious,
    shuffleEnabled,
    toggleShuffle,
    repeatMode,
    cycleRepeatMode,
  } = usePlayer();

  const [isQueueOpen, setIsQueueOpen] =
    useState(false);

  const [isLyricsOpen, setIsLyricsOpen] =
    useState(false);

  const [isMobileExpanded, setIsMobileExpanded] =
    useState(false);

  useEffect(() => {
    if (!currentPlayableItem) {
      setIsLyricsOpen(false);
      setIsQueueOpen(false);
      setIsMobileExpanded(false);
    }

    if (!currentTrack) {
      setIsLyricsOpen(false);
    }
  }, [currentPlayableItem, currentTrack]);

  useEffect(() => {
    if (!isMobileExpanded) {
      document.body.classList.remove(
        "mobile-player-expanded",
      );

      return;
    }

    document.body.classList.add(
      "mobile-player-expanded",
    );

    return () => {
      document.body.classList.remove(
        "mobile-player-expanded",
      );
    };
  }, [isMobileExpanded]);

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        isMobileExpanded
      ) {
        setIsMobileExpanded(false);
        setIsLyricsOpen(false);
        setIsQueueOpen(false);
      }
    }

    document.addEventListener(
      "keydown",
      handleEscape,
    );

    return () => {
      document.removeEventListener(
        "keydown",
        handleEscape,
      );
    };
  }, [isMobileExpanded]);

  const progress =
    duration > 0
      ? Math.min(
          (currentTime / duration) * 100,
          100,
        )
      : 0;

  const handleSeek = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    if (!currentPlayableItem || duration <= 0) {
      return;
    }

    const rect =
      event.currentTarget.getBoundingClientRect();

    const percentage =
      (event.clientX - rect.left) / rect.width;

    const boundedPercentage = Math.max(
      0,
      Math.min(percentage, 1),
    );

    seek(boundedPercentage * duration);
  };

  const openQueue = () => {
    setIsLyricsOpen(false);
    setIsQueueOpen((open) => !open);
  };

  const openLyrics = () => {
    if (!currentTrack) {
      return;
    }

    setIsQueueOpen(false);
    setIsLyricsOpen((open) => !open);
  };

  const closeExpandedPlayer = () => {
    setIsLyricsOpen(false);
    setIsQueueOpen(false);
    setIsMobileExpanded(false);
  };

  return (
    <>
      {isQueueOpen && (
        <QueuePanel
          onClose={() => setIsQueueOpen(false)}
        />
      )}

      {isLyricsOpen && currentTrack && (
        <LyricsPanel
          musicID={currentTrack.id}
          songTitle={currentTrack.song_title}
          artistName={currentTrack.artist_name}
          currentTime={currentTime}
          onSeek={seek}
          onClose={() =>
            setIsLyricsOpen(false)
          }
        />
      )}

      <div
        className={[
          "player",
          isMobileExpanded
            ? "is-mobile-expanded"
            : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="mobile-now-playing">
          <header className="mobile-now-playing-header">
            <button
              type="button"
              className="mobile-player-header-button"
              aria-label="Collapse now playing"
              onClick={closeExpandedPlayer}
            >
              <PlayerIcon name="collapse" />
            </button>

            <div className="mobile-now-playing-heading">
              <span>Now playing</span>

              <strong>
                {currentPlayableItem?.subtitle ??
                  "Salem-X"}
              </strong>
            </div>

            <button
              type="button"
              className="mobile-player-header-button"
              aria-label="Open playback queue"
              aria-expanded={isQueueOpen}
              onClick={openQueue}
            >
              <PlayerIcon name="queue" />
            </button>
          </header>

          <div className="mobile-now-playing-content">
            <div className="mobile-now-playing-media">
              {currentPlayableItem?.artwork_url ? (
                <img
                  src={
                    currentPlayableItem.artwork_url
                  }
                  alt={`${currentPlayableItem.title} artwork`}
                />
              ) : (
                <div className="mobile-now-playing-placeholder">
                  <PlayerIcon name="lyrics" />
                </div>
              )}

              <div
                className="mobile-now-playing-media-glow"
                aria-hidden="true"
              />
            </div>

            <div className="mobile-now-playing-details">
              <div className="mobile-now-playing-title-row">
                <div className="mobile-now-playing-copy">
                  <strong>
                    {currentPlayableItem?.title ??
                      "Nothing playing"}
                  </strong>

                  <span>
                    {currentPlayableItem?.subtitle ??
                      "Choose something to play"}
                  </span>
                </div>

                {currentTrack && (
                  <SaveTrackButton
                    track={currentTrack}
                    className="mobile-now-playing-save"
                  />
                )}
              </div>

              {playbackError && (
                <small className="player-error mobile-player-error">
                  {playbackError}
                </small>
              )}
            </div>

            <div className="mobile-now-playing-progress">
              <button
                type="button"
                className="mobile-progress-button"
                aria-label="Seek through track"
                disabled={
                  !currentPlayableItem ||
                  duration <= 0
                }
                onClick={handleSeek}
              >
                <span className="mobile-progress-track">
                  <span
                    className="mobile-progress-value"
                    style={{
                      width: `${progress}%`,
                    }}
                  >
                    <span className="mobile-progress-thumb" />
                  </span>
                </span>
              </button>

              <div className="mobile-progress-times">
                <span>
                  {formatTime(currentTime)}
                </span>

                <span>
                  {formatTime(duration)}
                </span>
              </div>
            </div>

            <div className="mobile-primary-controls">
              <button
                type="button"
                className={[
                  "mobile-media-control",
                  "mobile-mode-control",
                  shuffleEnabled ? "active" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={
                  shuffleEnabled
                    ? "Turn shuffle off"
                    : "Turn shuffle on"
                }
                aria-pressed={shuffleEnabled}
                disabled={!currentPlayableItem}
                onClick={toggleShuffle}
              >
                <PlayerIcon name="shuffle" />
              </button>

              <button
                type="button"
                className="mobile-media-control"
                aria-label="Previous track"
                disabled={!currentPlayableItem}
                onClick={playPrevious}
              >
                <PlayerIcon name="previous" />
              </button>

              <button
                type="button"
                className="mobile-media-play"
                aria-label={
                  isPlaying ? "Pause" : "Play"
                }
                disabled={!currentPlayableItem}
                onClick={togglePlay}
              >
                <PlayerIcon
                  name={
                    isPlaying ? "pause" : "play"
                  }
                />
              </button>

              <button
                type="button"
                className="mobile-media-control"
                aria-label="Next track"
                disabled={!currentPlayableItem}
                onClick={playNext}
              >
                <PlayerIcon name="next" />
              </button>

              <button
                type="button"
                className={[
                  "mobile-media-control",
                  "mobile-mode-control",
                  repeatMode !== "off"
                    ? "active"
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={
                  repeatMode === "off"
                    ? "Repeat off. Turn repeat all on"
                    : repeatMode === "all"
                      ? "Repeat all. Turn repeat one on"
                      : "Repeat one. Turn repeat off"
                }
                onClick={cycleRepeatMode}
                disabled={!currentPlayableItem}
              >
                <span className="repeat-control-icon">
                  <PlayerIcon name="repeat" />

                  {repeatMode === "one" && (
                    <span
                      className="repeat-one-indicator"
                      aria-hidden="true"
                    >
                      1
                    </span>
                  )}
                </span>
              </button>
            </div>

            <div className="mobile-secondary-controls">
              <button
                type="button"
                className={[
                  "mobile-secondary-action",
                  isLyricsOpen ? "active" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={
                  isLyricsOpen
                    ? "Close lyrics"
                    : "Open lyrics"
                }
                aria-expanded={isLyricsOpen}
                disabled={!currentTrack}
                onClick={openLyrics}
              >
                <PlayerIcon name="lyrics" />

                <span>Lyrics</span>
              </button>

              <button
                type="button"
                className={[
                  "mobile-secondary-action",
                  isQueueOpen ? "active" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={
                  isQueueOpen
                    ? "Close queue"
                    : "Open queue"
                }
                aria-expanded={isQueueOpen}
                onClick={openQueue}
              >
                <PlayerIcon name="queue" />

                <span>Queue</span>
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="mobile-mini-player-main"
          aria-label={
            currentPlayableItem
              ? `Open now playing for ${currentPlayableItem.title}`
              : "Nothing playing"
          }
          disabled={!currentPlayableItem}
          onClick={() =>
            setIsMobileExpanded(true)
          }
        >
          <span className="mobile-mini-artwork">
            {currentPlayableItem?.artwork_url ? (
              <img
                src={
                  currentPlayableItem.artwork_url
                }
                alt=""
              />
            ) : (
              <PlayerIcon name="lyrics" />
            )}
          </span>

          <span className="mobile-mini-copy">
            <span className="mobile-mini-title-marquee">
              <span className="mobile-mini-title-track">
                <strong className="mobile-mini-title-text">
                  {currentPlayableItem?.title ??
                    "Select something to play"}
                </strong>

                {currentPlayableItem && (
                  <>
                    <span
                      className="mobile-mini-title-gap"
                      aria-hidden="true"
                    >
                      •
                    </span>

                    <strong
                      className="mobile-mini-title-text"
                      aria-hidden="true"
                    >
                      {currentPlayableItem.title}
                    </strong>
                  </>
                )}
              </span>
            </span>

            <span className="mobile-mini-artist">
              {currentPlayableItem?.subtitle ??
                "Nothing playing"}
            </span>
          </span>
        </button>

        <div className="mobile-mini-actions">
          <button
            type="button"
            className="mobile-mini-action mobile-mini-previous"
            aria-label="Previous track"
            disabled={!currentPlayableItem}
            onClick={playPrevious}
          >
            <PlayerIcon name="previous" />
          </button>

          <button
            type="button"
            className="mobile-mini-action"
            aria-label={
              isPlaying ? "Pause" : "Play"
            }
            disabled={!currentPlayableItem}
            onClick={togglePlay}
          >
            <PlayerIcon
              name={isPlaying ? "pause" : "play"}
            />
          </button>

          <button
            type="button"
            className="mobile-mini-action mobile-mini-next"
            aria-label="Next track"
            disabled={!currentPlayableItem}
            onClick={playNext}
          >
            <PlayerIcon name="next" />
          </button>
        </div>

        <div
          className="mobile-mini-progress"
          aria-hidden="true"
        >
          <span
            style={{
              width: `${progress}%`,
            }}
          />
        </div>

        <div className="player-track">
          <div className="player-cover">
            {currentPlayableItem?.artwork_url ? (
              <img
                src={
                  currentPlayableItem.artwork_url
                }
                alt={`${currentPlayableItem.title} artwork`}
              />
            ) : (
              <span
                className="player-cover-placeholder"
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 18V6l9-2v12" />
                  <circle cx="6.5" cy="18" r="2.5" />
                  <circle cx="15.5" cy="16" r="2.5" />
                </svg>
              </span>
            )}
          </div>

          <div className="player-track-info">
            <strong>
              {currentPlayableItem?.title ??
                "Select something to play"}
            </strong>

            <span>
              {currentPlayableItem?.subtitle ??
                "Nothing playing"}
            </span>

            {playbackError && (
              <small className="player-error">
                {playbackError}
              </small>
            )}
          </div>
        </div>

        <div className="player-controls">
          <button
            type="button"
            className="player-control"
            aria-label="Previous track"
            disabled={!currentPlayableItem}
            onClick={playPrevious}
          >
            <PlayerIcon name="previous" />
          </button>

          <button
            type="button"
            className="player-play"
            aria-label={
              isPlaying ? "Pause" : "Play"
            }
            onClick={togglePlay}
            disabled={!currentPlayableItem}
          >
            <PlayerIcon
              name={isPlaying ? "pause" : "play"}
            />
          </button>

          <button
            type="button"
            className="player-control"
            aria-label="Next track"
            disabled={!currentPlayableItem}
            onClick={playNext}
          >
            <PlayerIcon name="next" />
          </button>

          <button
            type="button"
            className="player-control player-lyrics-button"
            aria-label={
              isLyricsOpen
                ? "Close lyrics"
                : "Open lyrics"
            }
            aria-expanded={isLyricsOpen}
            disabled={!currentTrack}
            onClick={openLyrics}
          >
            <PlayerIcon name="lyrics" />
          </button>

          <button
            type="button"
            className="player-control player-queue-button"
            aria-label={
              isQueueOpen
                ? "Close queue"
                : "Open queue"
            }
            aria-expanded={isQueueOpen}
            onClick={openQueue}
          >
            <PlayerIcon name="queue" />
          </button>
        </div>

        <div className="player-progress">
          <span>
            {formatTime(currentTime)}
          </span>

          <button
            type="button"
            className="player-progress-button"
            aria-label="Seek through track"
            disabled={
              !currentPlayableItem ||
              duration <= 0
            }
            onClick={handleSeek}
          >
            <span className="progress-track">
              <span
                className="progress-value"
                style={{
                  width: `${progress}%`,
                }}
              />
            </span>
          </button>

          <span>
            {formatTime(duration)}
          </span>
        </div>
      </div>
    </>
  );
}

export default MusicPlayer;
