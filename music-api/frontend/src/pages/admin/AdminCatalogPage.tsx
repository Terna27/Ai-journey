import { useEffect, useMemo, useState } from "react";

import type { FormEvent } from "react";

import { Navigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import AdminNav from "../../components/admin/AdminNav";
import CatalogImportPanel from "../../components/admin/CatalogImportPanel";
import CatalogFileInput from "../../components/admin/CatalogFileInput";
import MoodPicker from "../../components/music/MoodPicker";

import {
  createAdminCatalogRelease,
  createAdminCatalogTrack,
  getAdminCatalogArtists,
  getMoods,
  updateAdminCatalogArtistMedia,
  uploadAdminCatalogArtwork,
  validateAdminCatalogRelease,
  publishAdminCatalogRelease,
} from "../../lib/api";

import type {
  AdminCatalogArtist,
  AdminCatalogRelease,
  AdminCatalogTrack,
  CatalogReleaseValidation,
} from "../../types/adminCatalog";

import type { ReleaseType } from "../../types/release";
import type { Mood } from "../../types/mood";

type CatalogTrackQueueStatus = "READY" | "UPLOADING" | "UPLOADED" | "FAILED";

type CatalogTrackQueueItem = {
  clientID: string;
  trackNumber: number;
  title: string;
  genre: string;
  audioKey: string;
  file: File;
  status: CatalogTrackQueueStatus;
  error: string;
  uploadedTrackID?: number;
};

const ADMIN_CATALOG_AUDIO_MAX_BYTES = 250 * 1024 * 1024;

function createCatalogTrackClientID(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `catalog-track-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function inferCatalogTrackTitle(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").trim();
}

function validateCatalogAudioMaster(file: File): string | null {
  const allowedTypes = new Set([
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
    "audio/flac",
    "audio/x-flac",
  ]);

  const extension = file.name.split(".").pop()?.toLowerCase();

  const allowedExtension = ["mp3", "wav", "flac"].includes(extension ?? "");

  if (!allowedTypes.has(file.type) && !allowedExtension) {
    return `${file.name}: audio master must be MP3, WAV, or FLAC.`;
  }

  if (file.size <= 0) {
    return `${file.name}: audio master is empty.`;
  }

  if (file.size > ADMIN_CATALOG_AUDIO_MAX_BYTES) {
    return `${file.name}: audio master must not exceed 250 MiB.`;
  }

  return null;
}

const ADMIN_ARTIST_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const ADMIN_ARTIST_VIDEO_MAX_BYTES = 50 * 1024 * 1024;

function validateAdminArtistImage(file: File, label: string): string | null {
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    return `${label} must be a JPEG or PNG image.`;
  }

  if (file.size <= 0) {
    return `${label} is empty.`;
  }

  if (file.size > ADMIN_ARTIST_IMAGE_MAX_BYTES) {
    return `${label} must not exceed 10 MiB.`;
  }

  return null;
}

function validateAdminArtistVideo(file: File): string | null {
  const allowedTypes = new Set(["video/mp4", "video/webm", "video/quicktime"]);

  const extension = file.name.split(".").pop()?.toLowerCase();

  if (
    !allowedTypes.has(file.type) &&
    !["mp4", "webm", "mov"].includes(extension ?? "")
  ) {
    return "Hero video must be MP4, WebM, or MOV.";
  }

  if (file.size <= 0) {
    return "Hero video is empty.";
  }

  if (file.size > ADMIN_ARTIST_VIDEO_MAX_BYTES) {
    return "Hero video must not exceed 50 MiB.";
  }

  return null;
}

function formatAdminArtistMediaFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AdminCatalogPage() {
  const { token, isSuperAdmin, isLoadingIdentity } = useAuth();

  const [artistSearch, setArtistSearch] = useState("");

  const [artists, setArtists] = useState<AdminCatalogArtist[]>([]);

  const [selectedArtist, setSelectedArtist] =
    useState<AdminCatalogArtist | null>(null);

  const [isLoadingArtists, setIsLoadingArtists] = useState(false);

  const [artistProfileImageFile, setArtistProfileImageFile] =
    useState<File | null>(null);

  const [artistHeroVideoFile, setArtistHeroVideoFile] = useState<File | null>(
    null,
  );

  const [artistHeroPosterFile, setArtistHeroPosterFile] = useState<File | null>(
    null,
  );

  const [artistProfileImagePreview, setArtistProfileImagePreview] =
    useState("");

  const [artistHeroVideoPreview, setArtistHeroVideoPreview] = useState("");

  const [artistHeroPosterPreview, setArtistHeroPosterPreview] = useState("");

  const [isUpdatingArtistMedia, setIsUpdatingArtistMedia] = useState(false);

  const [artistMediaSuccess, setArtistMediaSuccess] = useState("");

  const [title, setTitle] = useState("");

  const [releaseType, setReleaseType] = useState<ReleaseType>("SINGLE");

  const [description, setDescription] = useState("");

  const [releaseDate, setReleaseDate] = useState("");

  const [createdRelease, setCreatedRelease] =
    useState<AdminCatalogRelease | null>(null);

  const [artworkFile, setArtworkFile] = useState<File | null>(null);

  const [artworkPreview, setArtworkPreview] = useState("");

  const [isUploadingArtwork, setIsUploadingArtwork] = useState(false);

  const [trackTitle, setTrackTitle] = useState("");

  const [trackGenre, setTrackGenre] = useState("");

  const [moods, setMoods] = useState<Mood[]>([]);
  const [trackMoodIDs, setTrackMoodIDs] = useState<number[]>([]);

  const [trackNumber, setTrackNumber] = useState(1);

  const [trackAudioKey, setTrackAudioKey] = useState("");

  const [trackAudioFile, setTrackAudioFile] = useState<File | null>(null);

  const [uploadedTracks, setUploadedTracks] = useState<AdminCatalogTrack[]>([]);

  const [trackQueue, setTrackQueue] = useState<CatalogTrackQueueItem[]>([]);

  const [bulkTrackGenre, setBulkTrackGenre] = useState("");

  const [isUploadingTrackQueue, setIsUploadingTrackQueue] = useState(false);

  const [isUploadingTrack, setIsUploadingTrack] = useState(false);

  const [catalogValidation, setCatalogValidation] =
    useState<CatalogReleaseValidation | null>(null);

  const [isValidatingCatalog, setIsValidatingCatalog] = useState(false);

  const [isPublishingCatalog, setIsPublishingCatalog] = useState(false);

  const [publishSuccess, setPublishSuccess] = useState("");

  const [error, setError] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadMoods() {
      try {
        const result = await getMoods();

        if (!cancelled) {
          setMoods(result.moods ?? []);
        }
      } catch {
        if (!cancelled) {
          setMoods([]);
        }
      }
    }

    void loadMoods();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!token || !isSuperAdmin) {
      return;
    }

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setIsLoadingArtists(true);

      try {
        const result = await getAdminCatalogArtists(token, {
          search: artistSearch.trim() || undefined,
          page: 1,
          limit: 20,
        });

        if (!cancelled) {
          setArtists(result.artists ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load artists.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingArtists(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [artistSearch, isSuperAdmin, token]);

  useEffect(() => {
    if (!artworkFile) {
      setArtworkPreview("");
      return;
    }

    const objectURL = URL.createObjectURL(artworkFile);
    setArtworkPreview(objectURL);

    return () => {
      URL.revokeObjectURL(objectURL);
    };
  }, [artworkFile]);

  useEffect(() => {
    if (!artistProfileImageFile) {
      setArtistProfileImagePreview("");
      return;
    }

    const objectURL = URL.createObjectURL(artistProfileImageFile);
    setArtistProfileImagePreview(objectURL);

    return () => URL.revokeObjectURL(objectURL);
  }, [artistProfileImageFile]);

  useEffect(() => {
    if (!artistHeroVideoFile) {
      setArtistHeroVideoPreview("");
      return;
    }

    const objectURL = URL.createObjectURL(artistHeroVideoFile);
    setArtistHeroVideoPreview(objectURL);

    return () => URL.revokeObjectURL(objectURL);
  }, [artistHeroVideoFile]);

  useEffect(() => {
    if (!artistHeroPosterFile) {
      setArtistHeroPosterPreview("");
      return;
    }

    const objectURL = URL.createObjectURL(artistHeroPosterFile);
    setArtistHeroPosterPreview(objectURL);

    return () => URL.revokeObjectURL(objectURL);
  }, [artistHeroPosterFile]);

  const canCreate = useMemo(
    () => Boolean(selectedArtist && title.trim() && !isSubmitting),
    [selectedArtist, title, isSubmitting],
  );

  if (isLoadingIdentity) {
    return (
      <section className="admin-catalog-page">
        <p>Loading catalog access...</p>
      </section>
    );
  }

  if (!isSuperAdmin) {
    return <Navigate to="/admin" replace />;
  }

  function resetArtistMediaDraft() {
    setArtistProfileImageFile(null);
    setArtistHeroVideoFile(null);
    setArtistHeroPosterFile(null);
    setArtistMediaSuccess("");
  }

  function handleArtistProfileImageSelection(file: File | null) {
    setError("");
    setArtistMediaSuccess("");

    if (!file) {
      setArtistProfileImageFile(null);
      return;
    }

    const validationError = validateAdminArtistImage(file, "Profile image");

    if (validationError) {
      setArtistProfileImageFile(null);
      setError(validationError);
      return;
    }

    setArtistProfileImageFile(file);
  }

  function handleArtistHeroVideoSelection(file: File | null) {
    setError("");
    setArtistMediaSuccess("");

    if (!file) {
      setArtistHeroVideoFile(null);
      return;
    }

    const validationError = validateAdminArtistVideo(file);

    if (validationError) {
      setArtistHeroVideoFile(null);
      setError(validationError);
      return;
    }

    setArtistHeroVideoFile(file);
  }

  function handleArtistHeroPosterSelection(file: File | null) {
    setError("");
    setArtistMediaSuccess("");

    if (!file) {
      setArtistHeroPosterFile(null);
      return;
    }

    const validationError = validateAdminArtistImage(file, "Hero video poster");

    if (validationError) {
      setArtistHeroPosterFile(null);
      setError(validationError);
      return;
    }

    setArtistHeroPosterFile(file);
  }

  async function handleArtistMediaUpload() {
    if (!token || !selectedArtist) {
      setError("Select an artist before updating artist media.");
      return;
    }

    if (
      !artistProfileImageFile &&
      !artistHeroVideoFile &&
      !artistHeroPosterFile
    ) {
      setError("Choose at least one artist media file to upload.");
      return;
    }

    setError("");
    setArtistMediaSuccess("");
    setIsUpdatingArtistMedia(true);

    try {
      const updatedArtist = await updateAdminCatalogArtistMedia(
        token,
        selectedArtist.id,
        {
          profile_image: artistProfileImageFile ?? undefined,
          hero_video: artistHeroVideoFile ?? undefined,
          hero_video_poster: artistHeroPosterFile ?? undefined,
        },
      );

      setSelectedArtist((current) =>
        current?.id === updatedArtist.id
          ? { ...current, ...updatedArtist }
          : updatedArtist,
      );

      setArtists((current) =>
        current.map((artist) =>
          artist.id === updatedArtist.id
            ? { ...artist, ...updatedArtist }
            : artist,
        ),
      );

      setArtistProfileImageFile(null);
      setArtistHeroVideoFile(null);
      setArtistHeroPosterFile(null);

      setArtistMediaSuccess("Artist media updated successfully.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update artist media.",
      );
    } finally {
      setIsUpdatingArtistMedia(false);
    }
  }

  function handleArtworkSelection(file: File | null) {
    setError("");

    if (!file) {
      setArtworkFile(null);
      return;
    }

    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setArtworkFile(null);
      setError("Artwork must be a JPEG or PNG image.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setArtworkFile(null);
      setError("Artwork must not exceed 10 MB.");
      return;
    }

    setArtworkFile(file);
  }

  async function handleArtworkUpload() {
    if (!token || !createdRelease || !artworkFile) {
      setError("Choose artwork before uploading.");
      return;
    }

    setError("");
    setIsUploadingArtwork(true);

    try {
      const updatedRelease = await uploadAdminCatalogArtwork(
        token,
        createdRelease.id,
        artworkFile,
      );

      setCreatedRelease(updatedRelease);
      setArtworkFile(null);
      setArtworkPreview("");
      setCatalogValidation(null);
      setPublishSuccess("");
      setCatalogValidation(null);
      setPublishSuccess("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to upload release artwork.",
      );
    } finally {
      setIsUploadingArtwork(false);
    }
  }

  function handleTrackAudioSelection(file: File | null) {
    setError("");

    if (!file) {
      setTrackAudioFile(null);
      return;
    }

    const validationError = validateCatalogAudioMaster(file);

    if (validationError) {
      setTrackAudioFile(null);
      setError(validationError);
      return;
    }

    setTrackAudioFile(file);

    if (!trackTitle.trim()) {
      const inferredTitle = file.name.replace(/\.[^.]+$/, "").trim();
      setTrackTitle(inferredTitle);
    }
  }

  function handleTrackQueueSelection(files: FileList | null) {
    if (!files || files.length === 0 || !createdRelease) {
      return;
    }

    if (createdRelease.catalog_status !== "DRAFT") {
      setError("Scheduled or live releases cannot accept new audio masters.");
      return;
    }

    if (createdRelease.release_type === "SINGLE") {
      setError("Use the single-track form for a SINGLE release.");
      return;
    }

    const selectedFiles = Array.from(files);

    const invalidFile = selectedFiles.find(
      (file) => validateCatalogAudioMaster(file) !== null,
    );

    if (invalidFile) {
      setError(
        validateCatalogAudioMaster(invalidFile) ?? "Invalid audio master.",
      );
      return;
    }

    const existingDelivered = uploadedTracks.length;

    const existingPending = trackQueue.filter(
      (item) => item.status !== "UPLOADED",
    ).length;

    const resultingTotal =
      existingDelivered + existingPending + selectedFiles.length;

    if (createdRelease.release_type === "EP" && resultingTotal > 6) {
      const remainingSlots = Math.max(
        0,
        6 - existingDelivered - existingPending,
      );

      setError(
        remainingSlots === 0
          ? "This EP already has six delivered or queued tracks. Remove a queued track before adding another."
          : `An EP can contain a maximum of 6 tracks. You can add ${remainingSlots} more ${
              remainingSlots === 1 ? "track" : "tracks"
            }.`,
      );
      return;
    }

    const usedTrackNumbers = new Set<number>();

    uploadedTracks.forEach((track) => {
      if (
        track.track_number &&
        Number.isInteger(track.track_number) &&
        track.track_number > 0
      ) {
        usedTrackNumbers.add(track.track_number);
      }
    });

    trackQueue.forEach((item) => {
      if (
        item.status !== "UPLOADED" &&
        Number.isInteger(item.trackNumber) &&
        item.trackNumber > 0
      ) {
        usedTrackNumbers.add(item.trackNumber);
      }
    });

    let nextTrackNumber = 1;

    const takeNextTrackNumber = () => {
      while (usedTrackNumbers.has(nextTrackNumber)) {
        nextTrackNumber += 1;
      }

      const value = nextTrackNumber;
      usedTrackNumbers.add(value);
      nextTrackNumber += 1;

      return value;
    };

    const additions: CatalogTrackQueueItem[] = selectedFiles.map((file) => ({
      clientID: createCatalogTrackClientID(),
      file,
      title: inferCatalogTrackTitle(file.name),
      genre: bulkTrackGenre.trim(),
      trackNumber: takeNextTrackNumber(),
      audioKey: "",
      status: "READY",
      error: "",
    }));

    setTrackQueue((current) => [...current, ...additions]);

    setError("");
    setCatalogValidation(null);
    setPublishSuccess("");
  }

  function updateTrackQueueItem(
    clientID: string,
    updates: Partial<
      Pick<
        CatalogTrackQueueItem,
        "title" | "genre" | "audioKey" | "trackNumber"
      >
    >,
  ) {
    setTrackQueue((current) =>
      current.map((item) =>
        item.clientID === clientID &&
        item.status !== "UPLOADING" &&
        item.status !== "UPLOADED"
          ? {
              ...item,
              ...updates,
              status: "READY",
              error: "",
            }
          : item,
      ),
    );

    setCatalogValidation(null);
    setPublishSuccess("");
  }

  function removeTrackQueueItem(clientID: string) {
    if (isUploadingTrackQueue) {
      return;
    }

    setTrackQueue((current) => {
      const remaining = current.filter((item) => item.clientID !== clientID);

      const startingTrackNumber =
        uploadedTracks.reduce(
          (highest, track) => Math.max(highest, track.track_number ?? 0),
          0,
        ) + 1;

      return remaining.map((item, index) => ({
        ...item,
        trackNumber: startingTrackNumber + index,
      }));
    });

    setCatalogValidation(null);
    setPublishSuccess("");
  }

  async function retryTrackQueueItem(clientID: string) {
    if (!token || !createdRelease) {
      setError("Create a release before retrying an audio master.");
      return;
    }

    if (createdRelease.catalog_status !== "DRAFT") {
      setError("Scheduled or live releases cannot be modified.");
      return;
    }

    const queuedItem = trackQueue.find((item) => item.clientID === clientID);

    if (!queuedItem || queuedItem.status !== "FAILED") {
      return;
    }

    if (
      !queuedItem.title.trim() ||
      !queuedItem.genre.trim() ||
      !Number.isInteger(queuedItem.trackNumber) ||
      queuedItem.trackNumber < 1
    ) {
      setError("Complete the failed track metadata before retrying.");
      return;
    }

    const duplicateUploadedTrack = uploadedTracks.some(
      (track) => track.track_number === queuedItem.trackNumber,
    );

    const duplicateQueuedTrack = trackQueue.some(
      (item) =>
        item.clientID !== queuedItem.clientID &&
        item.status !== "UPLOADED" &&
        item.trackNumber === queuedItem.trackNumber,
    );

    if (duplicateUploadedTrack || duplicateQueuedTrack) {
      setError(`Track number ${queuedItem.trackNumber} is already in use.`);
      return;
    }

    setError("");
    setCatalogValidation(null);
    setPublishSuccess("");
    setIsUploadingTrackQueue(true);

    setTrackQueue((current) =>
      current.map((item) =>
        item.clientID === clientID
          ? { ...item, status: "UPLOADING", error: "" }
          : item,
      ),
    );

    try {
      const track = await createAdminCatalogTrack(token, createdRelease.id, {
        song_title: queuedItem.title.trim(),
        genre: queuedItem.genre.trim(),
        mood_ids: trackMoodIDs,
        track_number: queuedItem.trackNumber,
        audio_key: queuedItem.audioKey.trim() || undefined,
        audio: queuedItem.file,
      });

      setUploadedTracks((current) =>
        [...current.filter((item) => item.id !== track.id), track].sort(
          (a, b) => (a.track_number ?? 0) - (b.track_number ?? 0),
        ),
      );

      /*
       * A successfully persisted master no longer needs to remain
       * duplicated in the client-side delivery queue.
       */
      setTrackQueue((current) =>
        current.filter((item) => item.clientID !== clientID),
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to upload audio master.";

      setTrackQueue((current) =>
        current.map((item) =>
          item.clientID === clientID
            ? { ...item, status: "FAILED", error: message }
            : item,
        ),
      );

      setError(message);
    } finally {
      setIsUploadingTrackQueue(false);
    }
  }

  async function handleTrackQueueUpload() {
    if (!token || !createdRelease) {
      setError("Create a release before uploading audio masters.");
      return;
    }

    if (createdRelease.release_type === "SINGLE") {
      setError("Use the single-track form for a SINGLE release.");
      return;
    }

    if (createdRelease.catalog_status !== "DRAFT") {
      setError("Scheduled or live releases cannot be modified.");
      return;
    }

    const pendingItems = trackQueue.filter(
      (item) => item.status === "READY" || item.status === "FAILED",
    );

    if (pendingItems.length === 0) {
      setError("Add at least one audio master to the delivery queue.");
      return;
    }

    const invalidItem = pendingItems.find(
      (item) =>
        !item.title.trim() ||
        !item.genre.trim() ||
        !Number.isInteger(item.trackNumber) ||
        item.trackNumber < 1,
    );

    if (invalidItem) {
      setError(
        `Complete the title, genre, and valid track number for track ${invalidItem.trackNumber}.`,
      );
      return;
    }

    const allTrackNumbers = [
      ...uploadedTracks
        .map((track) => track.track_number)
        .filter((value): value is number => value != null),
      ...pendingItems.map((item) => item.trackNumber),
    ];

    if (new Set(allTrackNumbers).size !== allTrackNumbers.length) {
      setError("Every track must have a unique track number before upload.");
      return;
    }

    if (
      createdRelease.release_type === "EP" &&
      uploadedTracks.length + pendingItems.length > 6
    ) {
      setError("An EP can contain a maximum of 6 tracks.");
      return;
    }

    setError("");
    setPublishSuccess("");
    setCatalogValidation(null);
    setIsUploadingTrackQueue(true);

    let failureCount = 0;

    try {
      for (const queuedItem of pendingItems) {
        setTrackQueue((current) =>
          current.map((item) =>
            item.clientID === queuedItem.clientID
              ? {
                  ...item,
                  status: "UPLOADING",
                  error: "",
                }
              : item,
          ),
        );

        try {
          const track = await createAdminCatalogTrack(
            token,
            createdRelease.id,
            {
              song_title: queuedItem.title.trim(),
              genre: queuedItem.genre.trim(),
              mood_ids: trackMoodIDs,
              track_number: queuedItem.trackNumber,
              audio_key: queuedItem.audioKey.trim() || undefined,
              audio: queuedItem.file,
            },
          );

          setUploadedTracks((current) => {
            const withoutDuplicate = current.filter(
              (existing) => existing.id !== track.id,
            );

            return [...withoutDuplicate, track].sort(
              (a, b) => (a.track_number ?? 0) - (b.track_number ?? 0),
            );
          });

          setTrackQueue((current) =>
            current.filter((item) => item.clientID !== queuedItem.clientID),
          );
        } catch (err) {
          failureCount += 1;

          const message =
            err instanceof Error
              ? err.message
              : "Unable to upload audio master.";

          setTrackQueue((current) =>
            current.map((item) =>
              item.clientID === queuedItem.clientID
                ? {
                    ...item,
                    status: "FAILED",
                    error: message,
                  }
                : item,
            ),
          );
        }
      }

      if (failureCount > 0) {
        setError(
          `${failureCount} audio ${
            failureCount === 1 ? "master" : "masters"
          } failed to upload. Correct the issue and retry the failed tracks.`,
        );
      }
    } finally {
      setIsUploadingTrackQueue(false);
    }
  }

  async function handleTrackUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token || !createdRelease) {
      setError("Create a release before adding tracks.");
      return;
    }

    if (!trackTitle.trim()) {
      setError("Enter the track title.");
      return;
    }

    if (!trackGenre.trim()) {
      setError("Enter the track genre.");
      return;
    }

    if (trackMoodIDs.length === 0) {
      setError("Choose at least one track mood.");
      return;
    }

    if (!Number.isInteger(trackNumber) || trackNumber < 1) {
      setError("Track number must be a positive whole number.");
      return;
    }

    if (!trackAudioFile) {
      setError("Choose an audio master.");
      return;
    }

    setError("");
    setIsUploadingTrack(true);

    try {
      const track = await createAdminCatalogTrack(token, createdRelease.id, {
        song_title: trackTitle.trim(),
        genre: trackGenre.trim(),
        mood_ids: trackMoodIDs,
        track_number: trackNumber,
        audio_key: trackAudioKey.trim() || undefined,
        audio: trackAudioFile,
      });

      setUploadedTracks((current) =>
        [...current, track].sort(
          (a, b) => (a.track_number ?? 0) - (b.track_number ?? 0),
        ),
      );

      setTrackTitle("");
      setTrackMoodIDs([]);
      setTrackAudioKey("");
      setTrackAudioFile(null);
      setCatalogValidation(null);
      setPublishSuccess("");

      setTrackNumber((current) => current + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to upload audio master.",
      );
    } finally {
      setIsUploadingTrack(false);
    }
  }

  async function handleCatalogValidation() {
    if (!token || !createdRelease || createdRelease.id <= 0) {
      setError("A valid release is required before validation.");
      return;
    }

    setError("");
    setPublishSuccess("");
    setIsValidatingCatalog(true);

    try {
      const result = await validateAdminCatalogRelease(
        token,
        createdRelease.id,
      );

      setCatalogValidation(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to validate the release.",
      );
    } finally {
      setIsValidatingCatalog(false);
    }
  }

  async function handleCatalogPublish() {
    if (!token || !createdRelease || createdRelease.id <= 0) {
      setError("A valid release is required before publication.");
      return;
    }

    if (!catalogValidation?.valid) {
      setError("Validate the release successfully before publishing.");
      return;
    }

    setError("");
    setPublishSuccess("");
    setIsPublishingCatalog(true);

    try {
      const result = await publishAdminCatalogRelease(token, createdRelease.id);

      setCreatedRelease(result.release);
      setCatalogValidation(result.validation);

      const status = result.release.catalog_status || "LIVE";

      if (status === "SCHEDULED") {
        setPublishSuccess(
          "Release published successfully and scheduled for its release date.",
        );
      } else {
        setPublishSuccess("Release published successfully and is now live.");
      }
    } catch (err) {
      /*
       * Publication performs authoritative validation again inside the
       * backend transaction. If the release changed between the frontend
       * validation and publish request, refresh validation immediately.
       */
      try {
        const refreshed = await validateAdminCatalogRelease(
          token,
          createdRelease.id,
        );

        setCatalogValidation(refreshed);
      } catch {
        // Preserve the original publish error below.
      }

      setError(
        err instanceof Error ? err.message : "Unable to publish the release.",
      );
    } finally {
      setIsPublishingCatalog(false);
    }
  }

  async function handleCreateRelease(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token || !selectedArtist) {
      setError("Select an artist before creating the release.");
      return;
    }

    if (!title.trim()) {
      setError("Enter the release title.");
      return;
    }

    setError("");
    setIsSubmitting(true);

    try {
      const release = await createAdminCatalogRelease(token, {
        artist_id: selectedArtist.id,
        title: title.trim(),
        release_type: releaseType,
        description: description.trim(),
        release_date: releaseDate || null,
      });

      setCreatedRelease(release);
      setArtworkFile(null);
      setArtworkPreview("");
      setUploadedTracks([]);
      setTrackQueue([]);
      setBulkTrackGenre("");
      setTrackTitle("");
      setTrackGenre("");
      setTrackNumber(1);
      setTrackAudioKey("");
      setTrackAudioFile(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create catalog release.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="admin-catalog-page">
      <header className="page-header">
        <p className="eyebrow">SUPER ADMIN</p>

        <h2>Catalog management</h2>

        <p>
          Create professional music releases on behalf of artists. Releases
          begin as drafts and must pass catalog validation before publication.
        </p>
      </header>

      <AdminNav />

      {token && <CatalogImportPanel key={selectedArtist?.id ?? "none"} token={token} artist={selectedArtist} />}
      <div className="admin-catalog-grid">
        <section className="admin-catalog-panel">
          <div className="admin-catalog-heading">
            <span className="upload-step">1</span>

            <div>
              <h3>Select artist</h3>

              <p>Choose the canonical artist that owns this release.</p>
            </div>
          </div>

          <label className="admin-catalog-search">
            Search artists
            <input
              type="search"
              value={artistSearch}
              onChange={(event) => setArtistSearch(event.target.value)}
              placeholder="Search artist name"
            />
          </label>

          {isLoadingArtists ? (
            <p className="admin-catalog-muted">Loading artists...</p>
          ) : (
            <div className="admin-catalog-artists">
              {artists.map((artist) => {
                const selected = selectedArtist?.id === artist.id;

                return (
                  <button
                    key={artist.id}
                    type="button"
                    className={
                      selected
                        ? "admin-catalog-artist selected"
                        : "admin-catalog-artist"
                    }
                    onClick={() => {
                      setSelectedArtist(artist);
                      resetArtistMediaDraft();
                      setCreatedRelease(null);
                      setArtworkFile(null);
                      setArtworkPreview("");
                      setUploadedTracks([]);
                      setTrackQueue([]);
                      setBulkTrackGenre("");
                      setTrackTitle("");
                      setTrackGenre("");
                      setTrackNumber(1);
                      setTrackAudioKey("");
                      setTrackAudioFile(null);
                    }}
                  >
                    <div className="admin-catalog-avatar">
                      {artist.profile_image_url ? (
                        <img src={artist.profile_image_url} alt="" />
                      ) : (
                        <span>{artist.name.slice(0, 1).toUpperCase()}</span>
                      )}
                    </div>

                    <div>
                      <strong>{artist.name}</strong>

                      <small>Artist #{artist.id}</small>
                    </div>

                    {selected && (
                      <span className="admin-catalog-selected">Selected</span>
                    )}
                  </button>
                );
              })}

              {!isLoadingArtists && artists.length === 0 && (
                <p className="admin-catalog-muted">No artists found.</p>
              )}
            </div>
          )}
        </section>

        {selectedArtist && (
          <section className="admin-catalog-panel admin-catalog-media-panel">
            <div className="admin-catalog-heading">
              <span className="upload-step">2</span>

              <div>
                <h3>Artist media</h3>
                <p>
                  Manage the selected artist's public profile and hero media.
                </p>
              </div>
            </div>

            <div className="admin-catalog-media-artist">
              <div className="admin-catalog-avatar">
                {artistProfileImagePreview ||
                selectedArtist.profile_image_url ? (
                  <img
                    src={
                      artistProfileImagePreview ||
                      selectedArtist.profile_image_url ||
                      ""
                    }
                    alt=""
                  />
                ) : (
                  <span>{selectedArtist.name.slice(0, 1).toUpperCase()}</span>
                )}
              </div>

              <div>
                <strong>{selectedArtist.name}</strong>
                <small>Canonical artist ID {selectedArtist.id}</small>
              </div>
            </div>

            <div className="admin-catalog-media-grid">
              <article className="admin-catalog-media-card">
                <div className="admin-catalog-media-preview profile">
                  {artistProfileImagePreview ||
                  selectedArtist.profile_image_url ? (
                    <img
                      src={
                        artistProfileImagePreview ||
                        selectedArtist.profile_image_url ||
                        ""
                      }
                      alt={`${selectedArtist.name} profile`}
                    />
                  ) : (
                    <div className="admin-catalog-media-placeholder">
                      <strong>
                        {selectedArtist.name.slice(0, 1).toUpperCase()}
                      </strong>
                      <span>No profile image</span>
                    </div>
                  )}
                </div>

                <div className="admin-catalog-media-copy">
                  <strong>Profile image</strong>
                  <span>JPEG or PNG · max 10 MiB</span>
                </div>

                <label className="admin-catalog-media-input">
                  Choose replacement
                  <CatalogFileInput
                    type="file"
                    accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                    disabled={isUpdatingArtistMedia}
                    onChange={(event) =>
                      handleArtistProfileImageSelection(
                        event.target.files?.[0] ?? null,
                      )
                    }
                  />
                </label>

                {artistProfileImageFile && (
                  <div className="admin-catalog-media-file">
                    <span>{artistProfileImageFile.name}</span>
                    <small>
                      {formatAdminArtistMediaFileSize(
                        artistProfileImageFile.size,
                      )}
                    </small>
                  </div>
                )}
              </article>

              <article className="admin-catalog-media-card">
                <div className="admin-catalog-media-preview wide">
                  {artistHeroVideoPreview || selectedArtist.hero_video_url ? (
                    <video
                      src={
                        artistHeroVideoPreview ||
                        selectedArtist.hero_video_url ||
                        ""
                      }
                      poster={
                        artistHeroPosterPreview ||
                        selectedArtist.hero_video_poster_url ||
                        undefined
                      }
                      controls
                      preload="metadata"
                    />
                  ) : (
                    <div className="admin-catalog-media-placeholder">
                      <strong>Hero video</strong>
                      <span>No video uploaded</span>
                    </div>
                  )}
                </div>

                <div className="admin-catalog-media-copy">
                  <strong>Hero / background video</strong>
                  <span>MP4, WebM or MOV · max 50 MiB</span>
                </div>

                <label className="admin-catalog-media-input">
                  Choose replacement
                  <CatalogFileInput
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                    disabled={isUpdatingArtistMedia}
                    onChange={(event) =>
                      handleArtistHeroVideoSelection(
                        event.target.files?.[0] ?? null,
                      )
                    }
                  />
                </label>

                {artistHeroVideoFile && (
                  <div className="admin-catalog-media-file">
                    <span>{artistHeroVideoFile.name}</span>
                    <small>
                      {formatAdminArtistMediaFileSize(artistHeroVideoFile.size)}
                    </small>
                  </div>
                )}
              </article>

              <article className="admin-catalog-media-card">
                <div className="admin-catalog-media-preview wide">
                  {artistHeroPosterPreview ||
                  selectedArtist.hero_video_poster_url ? (
                    <img
                      src={
                        artistHeroPosterPreview ||
                        selectedArtist.hero_video_poster_url ||
                        ""
                      }
                      alt={`${selectedArtist.name} hero poster`}
                    />
                  ) : (
                    <div className="admin-catalog-media-placeholder">
                      <strong>Hero poster</strong>
                      <span>No poster uploaded</span>
                    </div>
                  )}
                </div>

                <div className="admin-catalog-media-copy">
                  <strong>Hero video poster</strong>
                  <span>JPEG or PNG · max 10 MiB</span>
                </div>

                <label className="admin-catalog-media-input">
                  Choose replacement
                  <CatalogFileInput
                    type="file"
                    accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                    disabled={isUpdatingArtistMedia}
                    onChange={(event) =>
                      handleArtistHeroPosterSelection(
                        event.target.files?.[0] ?? null,
                      )
                    }
                  />
                </label>

                {artistHeroPosterFile && (
                  <div className="admin-catalog-media-file">
                    <span>{artistHeroPosterFile.name}</span>
                    <small>
                      {formatAdminArtistMediaFileSize(
                        artistHeroPosterFile.size,
                      )}
                    </small>
                  </div>
                )}
              </article>
            </div>

            <div className="admin-catalog-media-footer">
              <div>
                <strong>Partial replacement</strong>
                <small>
                  Only selected files will be changed. Existing media is
                  preserved.
                </small>
              </div>

              <div className="admin-catalog-media-actions">
                {(artistProfileImageFile ||
                  artistHeroVideoFile ||
                  artistHeroPosterFile) && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={isUpdatingArtistMedia}
                    onClick={resetArtistMediaDraft}
                  >
                    Clear
                  </button>
                )}

                <button
                  type="button"
                  className="primary-button"
                  disabled={
                    isUpdatingArtistMedia ||
                    (!artistProfileImageFile &&
                      !artistHeroVideoFile &&
                      !artistHeroPosterFile)
                  }
                  onClick={handleArtistMediaUpload}
                >
                  {isUpdatingArtistMedia
                    ? "Updating..."
                    : "Update artist media"}
                </button>
              </div>
            </div>

            {artistMediaSuccess && (
              <p className="admin-catalog-success">{artistMediaSuccess}</p>
            )}
          </section>
        )}

        <form className="admin-catalog-panel" onSubmit={handleCreateRelease}>
          <div className="admin-catalog-heading">
            <span className="upload-step">3</span>

            <div>
              <h3>Release information</h3>

              <p>Create the release container. It will remain a draft.</p>
            </div>
          </div>

          {selectedArtist ? (
            <div className="admin-catalog-owner">
              <span>Release artist</span>

              <strong>{selectedArtist.name}</strong>

              <small>Canonical artist ID {selectedArtist.id}</small>
            </div>
          ) : (
            <div className="admin-catalog-owner empty">
              Select an artist first.
            </div>
          )}

          <div className="upload-fields">
            <label>
              Release title
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                placeholder="Enter release title"
                disabled={isSubmitting}
                required
              />
            </label>

            <label>
              Release type
              <select
                value={releaseType}
                onChange={(event) =>
                  setReleaseType(event.target.value as ReleaseType)
                }
                disabled={isSubmitting}
              >
                <option value="SINGLE">Single</option>

                <option value="EP">EP</option>

                <option value="ALBUM">Album</option>
              </select>
            </label>

            <label>
              Release date
              <input
                type="date"
                value={releaseDate}
                onChange={(event) => setReleaseDate(event.target.value)}
                disabled={isSubmitting}
              />
              <small>
                Optional. A future date becomes relevant after publication.
              </small>
            </label>

            <label className="admin-catalog-description">
              Description
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={5}
                maxLength={2000}
                placeholder="Optional release description"
                disabled={isSubmitting}
              />
            </label>
          </div>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <div className="admin-catalog-submit">
            <div>
              <span>Initial status</span>

              <strong>DRAFT</strong>
            </div>

            <button
              type="submit"
              className="primary-button"
              disabled={!canCreate}
            >
              {isSubmitting ? "Creating draft..." : "Create draft release"}
            </button>
          </div>
        </form>
      </div>

      {createdRelease && (
        <>
          <section className="admin-catalog-created">
            <div>
              <p className="eyebrow">RELEASE CREATED</p>

              <h3>{createdRelease.title}</h3>

              <p>
                Complete the catalog assets before validating this release for
                publication.
              </p>
            </div>

            <div className="admin-catalog-created-meta">
              <span>Release #{createdRelease.id}</span>

              <strong>{createdRelease.catalog_status || "DRAFT"}</strong>

              <span>{createdRelease.release_type}</span>
            </div>
          </section>

          <section className="admin-catalog-panel admin-catalog-artwork-panel">
            <div className="admin-catalog-heading">
              <span className="upload-step">3</span>

              <div>
                <h3>Release artwork</h3>

                <p>
                  Upload the official release cover. JPEG or PNG, maximum 10 MB.
                  The server verifies dimensions between 1000 and 6000 pixels.
                </p>
              </div>
            </div>

            <div className="admin-catalog-artwork-layout">
              <div className="admin-catalog-artwork-preview">
                {artworkPreview ? (
                  <img src={artworkPreview} alt="Selected release artwork" />
                ) : createdRelease.cover_image_url ? (
                  <img
                    src={createdRelease.cover_image_url}
                    alt={`${createdRelease.title} artwork`}
                  />
                ) : (
                  <div className="admin-catalog-artwork-empty">
                    <span>No artwork</span>
                  </div>
                )}
              </div>

              <div className="admin-catalog-artwork-controls">
                <label>
                  Artwork file
                  <CatalogFileInput
                    type="file"
                    accept="image/jpeg,image/png"
                    disabled={isUploadingArtwork}
                    onChange={(event) =>
                      handleArtworkSelection(event.target.files?.[0] ?? null)
                    }
                  />
                </label>

                {artworkFile && (
                  <div className="admin-catalog-file-meta">
                    <strong>{artworkFile.name}</strong>
                    <span>
                      {(artworkFile.size / (1024 * 1024)).toFixed(2)} MB
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  className="primary-button"
                  disabled={!artworkFile || isUploadingArtwork}
                  onClick={handleArtworkUpload}
                >
                  {isUploadingArtwork
                    ? "Uploading artwork..."
                    : createdRelease.cover_image_url
                      ? "Replace artwork"
                      : "Upload artwork"}
                </button>

                {createdRelease.cover_image_url && !artworkFile && (
                  <p className="admin-catalog-success">
                    Artwork uploaded successfully.
                  </p>
                )}
              </div>
            </div>

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
          </section>

          <section className="admin-catalog-panel admin-catalog-track-panel">
            <div className="admin-catalog-heading">
              <span className="upload-step">4</span>

              <div>
                <h3>Tracks &amp; audio masters</h3>

                <p>
                  Add the official audio masters in release order. MP3, WAV, or
                  FLAC, maximum 250 MiB per track.
                </p>
              </div>
            </div>

            {uploadedTracks.length > 0 && (
              <div className="admin-catalog-track-list">
                {uploadedTracks.map((track) => (
                  <div className="admin-catalog-track-row" key={track.id}>
                    <span className="admin-catalog-track-position">
                      {track.track_number ?? "—"}
                    </span>

                    <div className="admin-catalog-track-copy">
                      <strong>{track.song_title}</strong>

                      <small>
                        {track.genre}
                        {track.audio_key ? ` · ${track.audio_key}` : ""}
                      </small>
                    </div>

                    <span className="admin-catalog-track-state">Uploaded</span>
                  </div>
                ))}
              </div>
            )}

            {createdRelease.release_type === "SINGLE" ? (
              <form
                className="admin-catalog-track-form"
                onSubmit={handleTrackUpload}
              >
                <div className="admin-catalog-track-fields">
                  <label>
                    Track number
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={trackNumber}
                      disabled={isUploadingTrack}
                      onChange={(event) =>
                        setTrackNumber(Number(event.target.value))
                      }
                      required
                    />
                  </label>

                  <label>
                    Track title
                    <input
                      type="text"
                      value={trackTitle}
                      maxLength={200}
                      disabled={isUploadingTrack}
                      onChange={(event) => setTrackTitle(event.target.value)}
                      placeholder="Official track title"
                      required
                    />
                  </label>

                  <label>
                    Genre
                    <input
                      type="text"
                      value={trackGenre}
                      maxLength={100}
                      disabled={isUploadingTrack}
                      onChange={(event) => setTrackGenre(event.target.value)}
                      placeholder="e.g. Afrobeats"
                      required
                    />
                  </label>

                <div className="admin-catalog-mood-field">
                  <MoodPicker
                    moods={moods}
                    selected={trackMoodIDs}
                    onChange={setTrackMoodIDs}
                    disabled={isUploadingTrack}
                    label="Track moods"
                  />
                </div>

                  <label>
                    Internal audio key
                    <input
                      type="text"
                      value={trackAudioKey}
                      maxLength={200}
                      disabled={isUploadingTrack}
                      onChange={(event) => setTrackAudioKey(event.target.value)}
                      placeholder="Optional"
                    />
                  </label>
                </div>

                <label className="admin-catalog-audio-input">
                  Audio master
                  <CatalogFileInput
                    key={`${createdRelease.id}-${trackNumber}-${uploadedTracks.length}`}
                    type="file"
                    accept=".mp3,.wav,.flac,audio/mpeg,audio/wav,audio/flac"
                    disabled={isUploadingTrack}
                    onChange={(event) =>
                      handleTrackAudioSelection(event.target.files?.[0] ?? null)
                    }
                  />
                </label>

                {trackAudioFile && (
                  <div className="admin-catalog-file-meta">
                    <strong>{trackAudioFile.name}</strong>

                    <span>
                      {(trackAudioFile.size / (1024 * 1024)).toFixed(2)} MiB
                    </span>
                  </div>
                )}

                <div className="admin-catalog-track-submit">
                  <div>
                    <span>Release</span>
                    <strong>{createdRelease.title}</strong>
                  </div>

                  <button
                    type="submit"
                    className="primary-button"
                    disabled={
                      isUploadingTrack ||
                      !trackAudioFile ||
                      !trackTitle.trim() ||
                      !trackGenre.trim() ||
                      trackNumber < 1
                    }
                  >
                    {isUploadingTrack
                      ? "Uploading master..."
                      : "Add track to release"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="admin-catalog-bulk-tracks">
                <div className="admin-catalog-bulk-toolbar">
                  <label>
                    Default genre
                    <input
                      type="text"
                      value={bulkTrackGenre}
                      maxLength={100}
                      disabled={
                        isUploadingTrackQueue ||
                        createdRelease.catalog_status !== "DRAFT"
                      }
                      onChange={(event) => {
                        const value = event.target.value;

                        setBulkTrackGenre(value);

                        setTrackQueue((current) =>
                          current.map((item) =>
                            (item.status === "READY" ||
                              item.status === "FAILED") &&
                            !item.genre.trim()
                              ? {
                                  ...item,
                                  genre: value,
                                  error: "",
                                  status: "READY",
                                }
                              : item,
                          ),
                        );

                        setCatalogValidation(null);
                        setPublishSuccess("");
                      }}
                      placeholder="e.g. Afrobeats"
                    />
                  </label>

                  <label className="admin-catalog-multi-audio-input">
                    Select audio masters
                    <CatalogFileInput
                      type="file"
                      multiple
                      accept=".mp3,.wav,.flac,audio/mpeg,audio/wav,audio/flac"
                      disabled={
                        isUploadingTrackQueue ||
                        createdRelease.catalog_status !== "DRAFT"
                      }
                      onChange={(event) => {
                        handleTrackQueueSelection(event.target.files);

                        event.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>

                <div className="admin-catalog-bulk-summary">
                  <div>
                    <span>Release type</span>
                    <strong>{createdRelease.release_type}</strong>
                  </div>

                  <div>
                    <span>Delivered</span>
                    <strong>{uploadedTracks.length}</strong>
                  </div>

                  <div>
                    <span>Queued</span>
                    <strong>
                      {
                        trackQueue.filter((item) => item.status !== "UPLOADED")
                          .length
                      }
                    </strong>
                  </div>

                  <div>
                    <span>Total masters</span>
                    <strong>
                      {uploadedTracks.length +
                        trackQueue.filter((item) => item.status !== "UPLOADED")
                          .length}
                    </strong>
                  </div>
                </div>

                {trackQueue.length === 0 ? (
                  <div className="admin-catalog-queue-empty">
                    <strong>No masters queued</strong>
                    <span>
                      Select the EP or album audio masters together. Track
                      titles will initially be inferred from filenames and can
                      be edited before upload.
                    </span>
                  </div>
                ) : (
                  <div className="admin-catalog-queue">
                    {trackQueue.map((item) => {
                      const locked =
                        item.status === "UPLOADING" ||
                        item.status === "UPLOADED";

                      return (
                        <div
                          className={`admin-catalog-queue-row admin-catalog-queue-${item.status.toLowerCase()}`}
                          key={item.clientID}
                        >
                          <div className="admin-catalog-queue-position">
                            <label>
                              Track
                              <input
                                type="number"
                                min={1}
                                step={1}
                                value={item.trackNumber}
                                disabled={locked || isUploadingTrackQueue}
                                onChange={(event) =>
                                  updateTrackQueueItem(item.clientID, {
                                    trackNumber: Number(event.target.value),
                                  })
                                }
                              />
                            </label>
                          </div>

                          <div className="admin-catalog-queue-fields">
                            <label>
                              Title
                              <input
                                type="text"
                                value={item.title}
                                maxLength={200}
                                disabled={locked || isUploadingTrackQueue}
                                onChange={(event) =>
                                  updateTrackQueueItem(item.clientID, {
                                    title: event.target.value,
                                  })
                                }
                              />
                            </label>

                            <label>
                              Genre
                              <input
                                type="text"
                                value={item.genre}
                                maxLength={100}
                                disabled={locked || isUploadingTrackQueue}
                                onChange={(event) =>
                                  updateTrackQueueItem(item.clientID, {
                                    genre: event.target.value,
                                  })
                                }
                              />
                            </label>

                            <label>
                              Audio key
                              <input
                                type="text"
                                value={item.audioKey}
                                maxLength={200}
                                disabled={locked || isUploadingTrackQueue}
                                onChange={(event) =>
                                  updateTrackQueueItem(item.clientID, {
                                    audioKey: event.target.value,
                                  })
                                }
                                placeholder="Optional"
                              />
                            </label>
                          </div>

                          <div className="admin-catalog-queue-file">
                            <strong>{item.file.name}</strong>

                            <span>
                              {(item.file.size / (1024 * 1024)).toFixed(2)} MiB
                            </span>

                            {item.error && <small>{item.error}</small>}
                          </div>

                          <div className="admin-catalog-queue-actions">
                            <span
                              className={`admin-catalog-queue-status admin-catalog-queue-status-${item.status.toLowerCase()}`}
                            >
                              {item.status}
                            </span>

                            {item.status === "FAILED" && (
                              <button
                                type="button"
                                className="secondary-button"
                                disabled={isUploadingTrackQueue}
                                onClick={() =>
                                  retryTrackQueueItem(item.clientID)
                                }
                              >
                                Retry
                              </button>
                            )}

                            {item.status !== "UPLOADED" && (
                              <button
                                type="button"
                                className="secondary-button"
                                disabled={isUploadingTrackQueue}
                                onClick={() =>
                                  removeTrackQueueItem(item.clientID)
                                }
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="admin-catalog-track-submit">
                  <div>
                    <span>Release</span>
                    <strong>{createdRelease.title}</strong>
                  </div>

                  <button
                    type="button"
                    className="primary-button"
                    disabled={
                      isUploadingTrackQueue ||
                      createdRelease.catalog_status !== "DRAFT" ||
                      !trackQueue.some(
                        (item) =>
                          item.status === "READY" || item.status === "FAILED",
                      )
                    }
                    onClick={handleTrackQueueUpload}
                  >
                    {isUploadingTrackQueue
                      ? "Uploading masters..."
                      : trackQueue.some((item) => item.status === "FAILED")
                        ? "Retry failed masters"
                        : "Upload all masters"}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
          </section>
          <section className="admin-catalog-panel admin-catalog-publish-panel">
            <div className="admin-catalog-heading">
              <span className="upload-step">5</span>

              <div>
                <h3>Validate &amp; publish</h3>

                <p>
                  Run the server-side catalog checks before publication.
                  Publication is only available when every required check
                  passes.
                </p>
              </div>
            </div>

            <div className="admin-catalog-lifecycle">
              <div>
                <span>Catalog status</span>

                <strong
                  className={`admin-catalog-status admin-catalog-status-${(
                    createdRelease.catalog_status || "DRAFT"
                  ).toLowerCase()}`}
                >
                  {createdRelease.catalog_status || "DRAFT"}
                </strong>
              </div>

              <div>
                <span>Release ID</span>
                <strong>#{createdRelease.id}</strong>
              </div>

              <div>
                <span>Type</span>
                <strong>{createdRelease.release_type}</strong>
              </div>

              <div>
                <span>Tracks</span>
                <strong>
                  {catalogValidation?.track_count ?? uploadedTracks.length}
                </strong>
              </div>
            </div>

            {catalogValidation && (
              <div
                className={`admin-catalog-validation ${
                  catalogValidation.valid
                    ? "admin-catalog-validation-valid"
                    : "admin-catalog-validation-invalid"
                }`}
              >
                <div className="admin-catalog-validation-summary">
                  <div>
                    <strong>
                      {catalogValidation.valid
                        ? "Catalog ready"
                        : "Catalog needs attention"}
                    </strong>

                    <span>
                      {catalogValidation.valid
                        ? "All server-side publication checks passed."
                        : `${catalogValidation.issues.length} validation ${
                            catalogValidation.issues.length === 1
                              ? "issue"
                              : "issues"
                          } found.`}
                    </span>
                  </div>

                  <span>{catalogValidation.valid ? "READY" : "NOT READY"}</span>
                </div>

                {!catalogValidation.valid &&
                  catalogValidation.issues.length > 0 && (
                    <div className="admin-catalog-validation-issues">
                      {catalogValidation.issues.map((issue, index) => (
                        <div
                          className="admin-catalog-validation-issue"
                          key={`${issue.code}-${issue.track_id ?? "release"}-${index}`}
                        >
                          <span>{index + 1}</span>

                          <div>
                            <strong>{issue.message}</strong>

                            <small>
                              {issue.code}
                              {issue.track_number
                                ? ` · Track ${issue.track_number}`
                                : ""}
                            </small>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {!catalogValidation && (
              <div className="admin-catalog-validation-empty">
                <strong>Not validated yet</strong>

                <span>
                  Validation checks artwork, release metadata, track count,
                  track ordering, genre, artist assignment, and audio masters.
                </span>
              </div>
            )}

            {publishSuccess && (
              <p className="admin-catalog-success">{publishSuccess}</p>
            )}

            <div className="admin-catalog-publish-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={
                  isValidatingCatalog ||
                  isPublishingCatalog ||
                  createdRelease.catalog_status !== "DRAFT"
                }
                onClick={handleCatalogValidation}
              >
                {isValidatingCatalog
                  ? "Validating..."
                  : catalogValidation
                    ? "Revalidate catalog"
                    : "Validate catalog"}
              </button>

              <button
                type="button"
                className="primary-button"
                disabled={
                  isValidatingCatalog ||
                  isPublishingCatalog ||
                  !catalogValidation?.valid ||
                  createdRelease.catalog_status !== "DRAFT"
                }
                onClick={handleCatalogPublish}
              >
                {isPublishingCatalog
                  ? "Publishing..."
                  : createdRelease.catalog_status === "SCHEDULED"
                    ? "Scheduled"
                    : createdRelease.catalog_status === "LIVE"
                      ? "Published"
                      : "Publish release"}
              </button>
            </div>

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default AdminCatalogPage;
