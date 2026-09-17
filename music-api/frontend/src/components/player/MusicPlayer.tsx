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
    | "queue";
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
    queue,
    currentQueueIndex,
    togglePlay,
    seek,
    playNext,
    playPrevious,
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

  const hasNextTrack =
    currentQueueIndex >= 0 &&
    currentQueueIndex < queue.length - 1;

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
                disabled={!hasNextTrack}
                onClick={playNext}
              >
                <PlayerIcon name="next" />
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
            <strong>
              {currentPlayableItem?.title ??
                "Select something to play"}
            </strong>

            <span>
              {currentPlayableItem?.subtitle ??
                "Nothing playing"}
            </span>
          </span>
        </button>

        <div className="mobile-mini-actions">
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
            disabled={!hasNextTrack}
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
              <span>♪</span>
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
            disabled={!hasNextTrack}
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
