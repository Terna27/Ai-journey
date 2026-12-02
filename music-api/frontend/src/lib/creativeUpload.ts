import { useEffect, useMemo } from 'react';

export const CREATIVE_UPLOAD_ACCEPT =
  'image/*,video/mp4,video/quicktime,video/webm,audio/mpeg,.mp3';

export const MAX_CREATIVE_FILE_BYTES = 50 * 1024 * 1024;

const MP3_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/x-mpeg',
  'audio/x-mp3',
  'audio/mpeg3',
  'audio/x-mpeg-3',
]);

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov']);
const UNSUPPORTED_AUDIO_EXTENSIONS = new Set([
  '.wav',
  '.ogg',
  '.m4a',
  '.aac',
  '.flac',
  '.opus',
]);

function fileExtension(name: string): string {
  const trimmed = name.trim().toLowerCase();
  const dot = trimmed.lastIndexOf('.');
  return dot >= 0 ? trimmed.slice(dot) : '';
}

export function isMP3AudioFile(file: File): boolean {
  const ext = fileExtension(file.name);
  const mime = (file.type || '').toLowerCase().split(';')[0].trim();
  if (ext === '.mp3') {
    return mime === '' || mime === 'application/octet-stream' || MP3_MIME_TYPES.has(mime);
  }
  return ext === '' && MP3_MIME_TYPES.has(mime);
}

export function validateSelectedCreativeFile(file: File): string | null {
  if (file.size <= 0) {
    return 'Selected creative file is empty.';
  }
  if (file.size > MAX_CREATIVE_FILE_BYTES) {
    return 'Creative file exceeds the 50MB maximum upload size.';
  }

  const ext = fileExtension(file.name);
  const mime = (file.type || '').toLowerCase().split(';')[0].trim();

  if (isMP3AudioFile(file)) {
    return null;
  }

  if (mime.startsWith('audio/') || UNSUPPORTED_AUDIO_EXTENSIONS.has(ext) || ext === '.mp3') {
    return 'Voice-ad uploads must be valid MP3 (.mp3) audio files.';
  }

  if (mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) {
    return null;
  }

  if (mime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext)) {
    return null;
  }

  return 'Unsupported file type. Upload JPG, PNG, WebP, MP4, WebM, or MP3 audio.';
}

export function useMP3PreviewUrl(file: File | null): string | null {
  const previewUrl = useMemo(() => {
    if (!file || !isMP3AudioFile(file)) {
      return null;
    }
    return URL.createObjectURL(file);
  }, [file]);

  useEffect(() => {
    if (!previewUrl) {
      return;
    }
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  return previewUrl;
}
