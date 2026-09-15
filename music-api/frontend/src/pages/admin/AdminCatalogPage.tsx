import { useEffect, useMemo, useState } from "react";

import type { FormEvent } from "react";

import { Navigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";

import {
  createAdminCatalogRelease,
  getAdminCatalogArtists,
} from "../../lib/api";

import type {
  AdminCatalogArtist,
  AdminCatalogRelease,
} from "../../types/adminCatalog";

import type { ReleaseType } from "../../types/release";

function AdminCatalogPage() {
  const { token, isSuperAdmin, isLoadingIdentity } = useAuth();

  const [artistSearch, setArtistSearch] = useState("");

  const [artists, setArtists] = useState<AdminCatalogArtist[]>([]);

  const [selectedArtist, setSelectedArtist] =
    useState<AdminCatalogArtist | null>(null);

  const [isLoadingArtists, setIsLoadingArtists] = useState(false);

  const [title, setTitle] = useState("");

  const [releaseType, setReleaseType] = useState<ReleaseType>("SINGLE");

  const [description, setDescription] = useState("");

  const [releaseDate, setReleaseDate] = useState("");

  const [createdRelease, setCreatedRelease] =
    useState<AdminCatalogRelease | null>(null);

  const [error, setError] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);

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
      let normalizedReleaseDate: string | null = null;

      if (releaseDate) {
        normalizedReleaseDate = new Date(releaseDate).toISOString();
      }

      const release = await createAdminCatalogRelease(token, {
        artist_id: selectedArtist.id,
        title: title.trim(),
        release_type: releaseType,
        description: description.trim(),
        release_date: normalizedReleaseDate,
      });

      setCreatedRelease(release);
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
                      setCreatedRelease(null);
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

        <form className="admin-catalog-panel" onSubmit={handleCreateRelease}>
          <div className="admin-catalog-heading">
            <span className="upload-step">2</span>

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
                type="datetime-local"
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
        <section className="admin-catalog-created">
          <div>
            <p className="eyebrow">RELEASE CREATED</p>

            <h3>{createdRelease.title}</h3>

            <p>
              The release container is ready. Next we will upload professional
              artwork and audio masters.
            </p>
          </div>

          <div className="admin-catalog-created-meta">
            <span>Release #{createdRelease.id}</span>

            <strong>{createdRelease.catalog_status || "DRAFT"}</strong>

            <span>{createdRelease.release_type}</span>
          </div>
        </section>
      )}
    </div>
  );
}

export default AdminCatalogPage;
