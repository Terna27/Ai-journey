import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";

import { useAuth } from "../../context/AuthContext";

import {
  getPlatformGenreMedia,
  updateAdminGenreVideo,
  type PlatformGenreMedia,
} from "../../lib/api";

const MAX_VIDEO_SIZE = 50 * 1024 * 1024;

function AdminGenreMediaSection() {
  const { token, isSuperAdmin } = useAuth();
  const [media, setMedia] = useState<PlatformGenreMedia | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const result = await getPlatformGenreMedia();

        if (!cancelled) {
          setMedia(result);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Failed to load genre media.",
          );
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!isSuperAdmin) {
    return null;
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const selectedVideo = event.target.files?.[0] ?? null;

    setError("");
    setSuccess("");

    if (selectedVideo && selectedVideo.size > MAX_VIDEO_SIZE) {
      setVideo(null);
      event.target.value = "";
      setError("The genre video must be 50 MB or smaller.");
      return;
    }

    setVideo(selectedVideo);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token) {
      setError("Your session is missing. Please log in again.");
      return;
    }

    if (!video) {
      setError("Choose a genre background video.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      const updated = await updateAdminGenreVideo(video, token);

      setMedia(updated);
      setVideo(null);
      setSuccess("Genre background video updated successfully.");
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Failed to update genre video.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="content-panel admin-mood-media-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">GENRE DISCOVERY</p>

          <h3>Genre background video</h3>

          <p className="admin-mood-media-help">
            This video will play behind the Genre section on the public Home
            page. Only Super Admin can replace it.
          </p>
        </div>
      </div>

      {media?.video_url ? (
        <div className="admin-mood-video-preview">
          <video src={media.video_url} muted loop autoPlay playsInline />
        </div>
      ) : (
        <div className="admin-mood-media-empty">
          No Genre background video has been uploaded yet.
        </div>
      )}

      <form className="admin-mood-media-form" onSubmit={handleSubmit}>
        <label>
          <span>Background video</span>

          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            onChange={handleFile}
            disabled={submitting}
          />
        </label>

        <small>MP4, WebM or MOV. Maximum file size: 50 MB.</small>

        {video ? <p>Selected: {video.name}</p> : null}
        {error ? <p className="form-error">{error}</p> : null}
        {success ? <p className="form-success">{success}</p> : null}

        <button
          type="submit"
          className="primary-button"
          disabled={submitting || !video}
        >
          {submitting
            ? "Uploading..."
            : media?.video_url
              ? "Replace genre video"
              : "Upload genre video"}
        </button>
      </form>
    </section>
  );
}

export default AdminGenreMediaSection;
