import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Navigate } from "react-router-dom";

import AdminNav from "../../components/admin/AdminNav";
import { useAuth } from "../../context/AuthContext";
import { usePlatformSettings } from "../../context/PlatformSettingsContext";
import {
  APIError,
  resetAdminPlatformFavicon,
  updateAdminPlatformFavicon,
  updateAdminPlatformLogo,
  updateAdminPlatformName,
} from "../../lib/api";
import { FALLBACK_FAVICON_URL } from "../../lib/favicon";

const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const MAX_FAVICON_BYTES = 2 * 1024 * 1024;
const ALLOWED_FAVICON_EXTENSIONS = [".ico", ".png", ".svg", ".webp"];
const ALLOWED_FAVICON_MIME_TYPES = new Set([
  "",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/png",
  "image/svg+xml",
  "image/webp",
]);

function hasAllowedFaviconExtension(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  return ALLOWED_FAVICON_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function getErrorMessage(error: unknown): string {
  if (error instanceof APIError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

export default function AdminBrandingPage() {
  const {
    token,
    isSuperAdmin,
    isLoadingIdentity,
  } = useAuth();

  const {
    platformName,
    logoURL,
    faviconURL,
    refreshPlatformSettings,
  } = usePlatformSettings();

  const [name, setName] = useState(platformName);
  const [selectedLogo, setSelectedLogo] =
    useState<File | null>(null);
  const [previewURL, setPreviewURL] =
    useState<string | null>(null);

  const [selectedFavicon, setSelectedFavicon] =
    useState<File | null>(null);
  const [faviconPreviewURL, setFaviconPreviewURL] =
    useState<string | null>(null);

  const [isSavingName, setIsSavingName] =
    useState(false);
  const [isSavingLogo, setIsSavingLogo] =
    useState(false);
  const [isSavingFavicon, setIsSavingFavicon] =
    useState(false);

  const [nameMessage, setNameMessage] =
    useState<string | null>(null);
  const [nameError, setNameError] =
    useState<string | null>(null);

  const [logoMessage, setLogoMessage] =
    useState<string | null>(null);
  const [logoError, setLogoError] =
    useState<string | null>(null);

  const [faviconMessage, setFaviconMessage] =
    useState<string | null>(null);
  const [faviconError, setFaviconError] =
    useState<string | null>(null);

  useEffect(() => {
    setName(platformName);
  }, [platformName]);

  useEffect(() => {
    if (!selectedLogo) {
      setPreviewURL(null);
      return;
    }

    const objectURL = URL.createObjectURL(selectedLogo);

    setPreviewURL(objectURL);

    return () => {
      URL.revokeObjectURL(objectURL);
    };
  }, [selectedLogo]);

  useEffect(() => {
    if (!selectedFavicon) {
      setFaviconPreviewURL(null);
      return;
    }

    const objectURL = URL.createObjectURL(selectedFavicon);

    setFaviconPreviewURL(objectURL);

    return () => {
      URL.revokeObjectURL(objectURL);
    };
  }, [selectedFavicon]);

  const displayedLogoURL =
    previewURL ?? logoURL;

  const displayedFaviconURL =
    faviconPreviewURL ?? faviconURL ?? FALLBACK_FAVICON_URL;

  const normalizedName = name.trim();

  const canSaveName = useMemo(
    () =>
      normalizedName.length > 0 &&
      normalizedName.length <= 80 &&
      normalizedName !== platformName &&
      !isSavingName,
    [
      normalizedName,
      platformName,
      isSavingName,
    ],
  );

  if (isLoadingIdentity) {
    return (
      <section className="admin-page">
        <div className="admin-branding-state">
          Loading platform settings…
        </div>
      </section>
    );
  }

  if (!isSuperAdmin) {
    return <Navigate to="/admin" replace />;
  }

  async function handleNameSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setNameError(null);
    setNameMessage(null);

    if (!token) {
      setNameError("Your admin session is unavailable.");
      return;
    }

    if (!normalizedName) {
      setNameError("Platform name is required.");
      return;
    }

    if (normalizedName.length > 80) {
      setNameError(
        "Platform name must be 80 characters or fewer.",
      );
      return;
    }

    setIsSavingName(true);

    try {
      await updateAdminPlatformName(
        normalizedName,
        token,
      );

      await refreshPlatformSettings();

      setNameMessage("Platform name updated.");
    } catch (error) {
      setNameError(getErrorMessage(error));
    } finally {
      setIsSavingName(false);
    }
  }

  function handleLogoSelection(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file =
      event.target.files?.[0] ?? null;

    setLogoError(null);
    setLogoMessage(null);

    if (!file) {
      setSelectedLogo(null);
      return;
    }

    if (
      file.type !== "image/png" &&
      file.type !== "image/jpeg"
    ) {
      event.target.value = "";
      setSelectedLogo(null);
      setLogoError(
        "Choose a PNG or JPEG image.",
      );
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      event.target.value = "";
      setSelectedLogo(null);
      setLogoError(
        "Logo must be 5 MB or smaller.",
      );
      return;
    }

    setSelectedLogo(file);
  }

  async function handleLogoSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setLogoError(null);
    setLogoMessage(null);

    if (!token) {
      setLogoError("Your admin session is unavailable.");
      return;
    }

    if (!selectedLogo) {
      setLogoError("Choose a logo first.");
      return;
    }

    setIsSavingLogo(true);

    try {
      await updateAdminPlatformLogo(
        selectedLogo,
        token,
      );

      await refreshPlatformSettings();

      setSelectedLogo(null);
      setLogoMessage("Platform logo updated.");
    } catch (error) {
      setLogoError(getErrorMessage(error));
    } finally {
      setIsSavingLogo(false);
    }
  }

  function handleFaviconSelection(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file =
      event.target.files?.[0] ?? null;

    setFaviconError(null);
    setFaviconMessage(null);

    if (!file) {
      setSelectedFavicon(null);
      return;
    }

    if (
      !hasAllowedFaviconExtension(file.name) ||
      !ALLOWED_FAVICON_MIME_TYPES.has(file.type)
    ) {
      event.target.value = "";
      setSelectedFavicon(null);
      setFaviconError(
        "Choose an ICO, PNG, SVG, or WebP favicon file.",
      );
      return;
    }

    if (file.size > MAX_FAVICON_BYTES) {
      event.target.value = "";
      setSelectedFavicon(null);
      setFaviconError(
        "Site favicon must be 2 MB or smaller.",
      );
      return;
    }

    setSelectedFavicon(file);
  }

  async function handleFaviconSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setFaviconError(null);
    setFaviconMessage(null);

    if (!token) {
      setFaviconError("Your admin session is unavailable.");
      return;
    }

    if (!selectedFavicon) {
      setFaviconError("Choose a favicon file first.");
      return;
    }

    setIsSavingFavicon(true);

    try {
      await updateAdminPlatformFavicon(
        selectedFavicon,
        token,
      );

      await refreshPlatformSettings();

      setSelectedFavicon(null);
      setFaviconMessage("Site favicon updated.");
    } catch (error) {
      setFaviconError(getErrorMessage(error));
    } finally {
      setIsSavingFavicon(false);
    }
  }

  async function handleFaviconReset() {
    setFaviconError(null);
    setFaviconMessage(null);

    if (!token) {
      setFaviconError("Your admin session is unavailable.");
      return;
    }

    setIsSavingFavicon(true);

    try {
      await resetAdminPlatformFavicon(token);
      await refreshPlatformSettings();
      setSelectedFavicon(null);
      setFaviconMessage("Site favicon reset to default.");
    } catch (error) {
      setFaviconError(getErrorMessage(error));
    } finally {
      setIsSavingFavicon(false);
    }
  }

  return (
    <section className="admin-page admin-branding-page">
      <AdminNav />

      <header className="admin-page-header">
        <div>
          <p className="admin-branding-eyebrow">
            Platform settings
          </p>

          <h1>Branding</h1>

          <p>
            Manage the public platform identity shown
            across the application.
          </p>
        </div>
      </header>

      <div className="admin-branding-grid">
        <article className="admin-branding-card">
          <div className="admin-branding-card-header">
            <div>
              <h2>Platform name</h2>

              <p>
                Update the public product name without
                changing music-domain labels or routes.
              </p>
            </div>
          </div>

          <form
            className="admin-branding-form"
            onSubmit={handleNameSubmit}
          >
            <label
              className="admin-branding-field"
              htmlFor="platform-name"
            >
              <span>Platform name</span>

              <input
                id="platform-name"
                type="text"
                value={name}
                maxLength={80}
                autoComplete="off"
                onChange={(event) => {
                  setName(event.target.value);
                  setNameError(null);
                  setNameMessage(null);
                }}
              />
            </label>

            <div className="admin-branding-form-meta">
              <span>
                {normalizedName.length}/80
              </span>
            </div>

            {nameError && (
              <p
                className="admin-branding-feedback is-error"
                role="alert"
              >
                {nameError}
              </p>
            )}

            {nameMessage && (
              <p
                className="admin-branding-feedback is-success"
                role="status"
              >
                {nameMessage}
              </p>
            )}

            <div className="admin-branding-actions">
              <button
                type="submit"
                className="admin-button"
                disabled={!canSaveName}
              >
                {isSavingName
                  ? "Saving…"
                  : "Save name"}
              </button>
            </div>
          </form>
        </article>

        <article className="admin-branding-card">
          <div className="admin-branding-card-header">
            <div>
              <h2>Platform logo</h2>

              <p>
                Upload a square PNG or JPEG. The backend
                performs the authoritative media validation.
              </p>
            </div>
          </div>

          <div className="admin-branding-logo-layout">
            <div className="admin-branding-logo-preview">
              {displayedLogoURL ? (
                <img
                  src={displayedLogoURL}
                  alt={`${platformName} logo preview`}
                />
              ) : (
                <span>
                  {platformName
                    .trim()
                    .charAt(0)
                    .toUpperCase() || "S"}
                </span>
              )}
            </div>

            <div className="admin-branding-current">
              <span>Current identity</span>
              <strong>{platformName}</strong>
              <small>
                Recommended: square artwork with a clear,
                simple mark.
              </small>
            </div>
          </div>

          <form
            className="admin-branding-form"
            onSubmit={handleLogoSubmit}
          >
            <label
              className="admin-branding-upload"
              htmlFor="platform-logo"
            >
              <span>
                {selectedLogo
                  ? selectedLogo.name
                  : "Choose new logo"}
              </span>

              <small>PNG or JPEG · maximum 5 MB</small>

              <input
                id="platform-logo"
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleLogoSelection}
              />
            </label>

            {logoError && (
              <p
                className="admin-branding-feedback is-error"
                role="alert"
              >
                {logoError}
              </p>
            )}

            {logoMessage && (
              <p
                className="admin-branding-feedback is-success"
                role="status"
              >
                {logoMessage}
              </p>
            )}

            <div className="admin-branding-actions">
              {selectedLogo && (
                <button
                  type="button"
                  className="admin-branding-secondary-button"
                  disabled={isSavingLogo}
                  onClick={() => {
                    setSelectedLogo(null);
                    setLogoError(null);
                    setLogoMessage(null);
                  }}
                >
                  Cancel
                </button>
              )}

              <button
                type="submit"
                className="admin-button"
                disabled={
                  !selectedLogo ||
                  isSavingLogo
                }
              >
                {isSavingLogo
                  ? "Uploading…"
                  : "Update logo"}
              </button>
            </div>
          </form>
        </article>

        <article className="admin-branding-card admin-branding-card-wide">
          <div className="admin-branding-card-header">
            <div>
              <h2>Site Favicon</h2>

              <p>
                Upload a custom browser-tab and search icon (.ico,
                .png, .svg, or .webp). Recommended square sizes:
                32×32, 64×64, or 512×512.
              </p>
            </div>
          </div>

          <div className="admin-branding-favicon-layout">
            <div className="admin-branding-favicon-tile">
              <img
                src={displayedFaviconURL}
                alt={`${platformName} site favicon preview`}
              />
            </div>

            <div className="admin-branding-browser-preview" aria-label="Live browser tab preview">
              <div className="admin-branding-browser-bar">
                <div className="admin-branding-browser-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="admin-branding-browser-tab">
                  <img
                    src={displayedFaviconURL}
                    alt=""
                  />
                  <span>{platformName} — Stream Music &amp; Podcasts</span>
                </div>
              </div>
              <div className="admin-branding-browser-address">
                <span>https://salemx.com.ng/</span>
                <small>
                  {selectedFavicon
                    ? `Previewing ${selectedFavicon.name}`
                    : faviconURL
                      ? "Custom favicon active"
                      : "Neutral SalemX fallback active"}
                </small>
              </div>
            </div>
          </div>

          <form
            className="admin-branding-form"
            onSubmit={handleFaviconSubmit}
          >
            <label
              className="admin-branding-upload"
              htmlFor="platform-favicon"
            >
              <span>
                {selectedFavicon
                  ? selectedFavicon.name
                  : "Choose site favicon"}
              </span>

              <small>
                ICO, PNG, SVG, or WebP · square 32×32, 64×64, or
                512×512 recommended · max 2 MB
              </small>

              <input
                id="platform-favicon"
                type="file"
                accept=".ico,.png,.svg,.webp,image/x-icon,image/vnd.microsoft.icon,image/png,image/svg+xml,image/webp"
                onChange={handleFaviconSelection}
              />
            </label>

            {faviconError && (
              <p
                className="admin-branding-feedback is-error"
                role="alert"
              >
                {faviconError}
              </p>
            )}

            {faviconMessage && (
              <p
                className="admin-branding-feedback is-success"
                role="status"
              >
                {faviconMessage}
              </p>
            )}

            <div className="admin-branding-actions">
              {selectedFavicon && (
                <button
                  type="button"
                  className="admin-branding-secondary-button"
                  disabled={isSavingFavicon}
                  onClick={() => {
                    setSelectedFavicon(null);
                    setFaviconError(null);
                    setFaviconMessage(null);
                  }}
                >
                  Cancel
                </button>
              )}

              {faviconURL && (
                <button
                  type="button"
                  className="admin-branding-secondary-button"
                  disabled={isSavingFavicon}
                  onClick={() => void handleFaviconReset()}
                >
                  Reset to default
                </button>
              )}

              <button
                type="submit"
                className="admin-button"
                disabled={
                  !selectedFavicon ||
                  isSavingFavicon
                }
              >
                {isSavingFavicon
                  ? "Uploading…"
                  : "Update favicon"}
              </button>
            </div>
          </form>
        </article>
      </div>
    </section>
  );
}
