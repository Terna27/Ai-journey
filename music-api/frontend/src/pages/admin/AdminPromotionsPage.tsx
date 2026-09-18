import {
  useCallback,
  useEffect,
  useState,
} from "react";

import type {
  FormEvent,
} from "react";

import AdminNav from "../../components/admin/AdminNav";
import { useAuth } from "../../context/AuthContext";

import {
  createAdminHomePromotionWithMedia,
  deleteAdminHomePromotion,
  getAdminHomePromotions,
  setAdminHomePromotionActive,
} from "../../lib/api";

import type {
  HomePromotion,
  HomePromotionContentType,
  HomePromotionPlacement,
} from "../../types/adminPromotion";

type FormState = {
  placement: HomePromotionPlacement;
  contentType: HomePromotionContentType;
  title: string;
  subtitle: string;
  targetType: string;
  targetID: string;
  targetURL: string;
  ctaLabel: string;
  startsAt: string;
  endsAt: string;
  priority: string;
  isActive: boolean;
};

const initialForm: FormState = {
  placement: "HOME_AFTER_NEW_MUSIC",
  contentType: "MUSIC_AD",
  title: "",
  subtitle: "",
  targetType: "NONE",
  targetID: "",
  targetURL: "",
  ctaLabel: "",
  startsAt: "",
  endsAt: "",
  priority: "0",
  isActive: false,
};

function toRFC3339(
  value: string,
): string | null {
  if (!value.trim()) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

function AdminPromotionsPage() {
  const {
    token,
    isSuperAdmin,
  } = useAuth();

  const [
    promotions,
    setPromotions,
  ] = useState<HomePromotion[]>([]);

  const [
    form,
    setForm,
  ] = useState<FormState>(
    initialForm,
  );

  const [
    video,
    setVideo,
  ] = useState<File | null>(
    null,
  );

  const [
    poster,
    setPoster,
  ] = useState<File | null>(
    null,
  );

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    saving,
    setSaving,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState("");

  const [
    success,
    setSuccess,
  ] = useState("");

  const loadPromotions =
    useCallback(async () => {
      if (!token) {
        return;
      }

      setLoading(true);
      setError("");

      try {
        const result =
          await getAdminHomePromotions(
            token,
          );

        setPromotions(
          result.promotions ?? [],
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load promotions.",
        );
      } finally {
        setLoading(false);
      }
    }, [token]);

  useEffect(() => {
    void loadPromotions();
  }, [loadPromotions]);

  if (!isSuperAdmin) {
    return null;
  }

  async function handleSubmit(
    event: FormEvent,
  ) {
    event.preventDefault();

    if (!token) {
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const data =
        new FormData();

      data.append(
        "placement",
        form.placement,
      );

      data.append(
        "content_type",
        form.contentType,
      );

      data.append(
        "title",
        form.title.trim(),
      );

      if (form.subtitle.trim()) {
        data.append(
          "subtitle",
          form.subtitle.trim(),
        );
      }

      if (
        form.targetType &&
        form.targetType !== "NONE"
      ) {
        data.append(
          "target_type",
          form.targetType,
        );
      }

      if (form.targetID.trim()) {
        data.append(
          "target_id",
          form.targetID.trim(),
        );
      }

      if (form.targetURL.trim()) {
        data.append(
          "target_url",
          form.targetURL.trim(),
        );
      }

      if (form.ctaLabel.trim()) {
        data.append(
          "cta_label",
          form.ctaLabel.trim(),
        );
      }

      const startsAt =
        toRFC3339(form.startsAt);

      const endsAt =
        toRFC3339(form.endsAt);

      if (startsAt) {
        data.append(
          "starts_at",
          startsAt,
        );
      }

      if (endsAt) {
        data.append(
          "ends_at",
          endsAt,
        );
      }

      data.append(
        "priority",
        form.priority || "0",
      );

      data.append(
        "is_active",
        String(form.isActive),
      );

      if (video) {
        data.append(
          "video",
          video,
        );
      }

      if (poster) {
        data.append(
          "poster",
          poster,
        );
      }

      await createAdminHomePromotionWithMedia(
        token,
        data,
      );

      setForm(initialForm);
      setVideo(null);
      setPoster(null);

      setSuccess(
        "Promotion created successfully.",
      );

      await loadPromotions();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to create promotion.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function togglePromotion(
    promotion: HomePromotion,
  ) {
    if (!token) {
      return;
    }

    setError("");
    setSuccess("");

    try {
      await setAdminHomePromotionActive(
        token,
        promotion.id,
        !promotion.is_active,
      );

      await loadPromotions();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update promotion.",
      );
    }
  }

  async function removePromotion(
    promotion: HomePromotion,
  ) {
    if (!token) {
      return;
    }

    const confirmed =
      window.confirm(
        `Delete "${promotion.title}"?`,
      );

    if (!confirmed) {
      return;
    }

    setError("");
    setSuccess("");

    try {
      await deleteAdminHomePromotion(
        token,
        promotion.id,
      );

      await loadPromotions();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to delete promotion.",
      );
    }
  }

  return (
    <div className="admin-promotions-page">
      <div className="admin-page-header">
        <div>
          <p className="admin-eyebrow">
            Super Admin
          </p>

          <h1>
            Home Promotions
          </h1>

          <p>
            Manage video adverts and podcast
            promotions shown on the Salem-X
            Home experience.
          </p>
        </div>
      </div>

      <AdminNav />

      {error ? (
        <div className="admin-promotion-alert error">
          {error}
        </div>
      ) : null}

      {success ? (
        <div className="admin-promotion-alert success">
          {success}
        </div>
      ) : null}

      <div className="admin-promotions-layout">
        <section className="admin-promotion-panel">
          <h2>
            Create promotion
          </h2>

          <form
            onSubmit={handleSubmit}
            className="admin-promotion-form"
          >
            <label>
              Placement

              <select
                value={form.placement}
                onChange={event => {
                  setForm(current => ({
                    ...current,
                    placement:
                      event.target.value as
                        HomePromotionPlacement,
                  }));
                }}
              >
                <option value="HOME_AFTER_NEW_MUSIC">
                  After New Music
                </option>

                <option value="HOME_AFTER_NEW_RELEASES">
                  After New Releases
                </option>
              </select>
            </label>

            <label>
              Promotion type

              <select
                value={form.contentType}
                onChange={event => {
                  setForm(current => ({
                    ...current,
                    contentType:
                      event.target.value as
                        HomePromotionContentType,
                  }));
                }}
              >
                <option value="MUSIC_AD">
                  Music advert
                </option>

                <option value="PLATFORM_AD">
                  Platform advert
                </option>

                <option value="PODCAST_AD">
                  Podcast advert
                </option>

                <option value="UPCOMING_PODCAST">
                  Upcoming podcast
                </option>

                <option value="PODCAST">
                  Existing podcast
                </option>

                <option value="LIVE_PODCAST">
                  Live podcast
                </option>
              </select>
            </label>

            <label>
              Title

              <input
                required
                value={form.title}
                onChange={event => {
                  setForm(current => ({
                    ...current,
                    title:
                      event.target.value,
                  }));
                }}
              />
            </label>

            <label>
              Subtitle

              <textarea
                rows={3}
                value={form.subtitle}
                onChange={event => {
                  setForm(current => ({
                    ...current,
                    subtitle:
                      event.target.value,
                  }));
                }}
              />
            </label>

            <div className="admin-promotion-field-grid">
              <label>
                Video

                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={event => {
                    setVideo(
                      event.target.files?.[0] ??
                        null,
                    );
                  }}
                />
              </label>

              <label>
                Poster

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={event => {
                    setPoster(
                      event.target.files?.[0] ??
                        null,
                    );
                  }}
                />
              </label>
            </div>

            <div className="admin-promotion-field-grid">
              <label>
                Target type

                <select
                  value={form.targetType}
                  onChange={event => {
                    setForm(current => ({
                      ...current,
                      targetType:
                        event.target.value,
                    }));
                  }}
                >
                  <option value="NONE">
                    None
                  </option>

                  <option value="ARTIST">
                    Artist
                  </option>

                  <option value="RELEASE">
                    Release
                  </option>

                  <option value="PODCAST">
                    Podcast
                  </option>

                  <option value="PODCAST_EPISODE">
                    Podcast episode
                  </option>

                  <option value="EXTERNAL">
                    External URL
                  </option>
                </select>
              </label>

              <label>
                Target ID

                <input
                  type="number"
                  min="1"
                  value={form.targetID}
                  onChange={event => {
                    setForm(current => ({
                      ...current,
                      targetID:
                        event.target.value,
                    }));
                  }}
                />
              </label>
            </div>

            <label>
              External target URL

              <input
                type="url"
                value={form.targetURL}
                onChange={event => {
                  setForm(current => ({
                    ...current,
                    targetURL:
                      event.target.value,
                  }));
                }}
              />
            </label>

            <label>
              CTA label

              <input
                placeholder="Listen now"
                value={form.ctaLabel}
                onChange={event => {
                  setForm(current => ({
                    ...current,
                    ctaLabel:
                      event.target.value,
                  }));
                }}
              />
            </label>

            <div className="admin-promotion-field-grid">
              <label>
                Starts at

                <input
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={event => {
                    setForm(current => ({
                      ...current,
                      startsAt:
                        event.target.value,
                    }));
                  }}
                />
              </label>

              <label>
                Ends at

                <input
                  type="datetime-local"
                  value={form.endsAt}
                  onChange={event => {
                    setForm(current => ({
                      ...current,
                      endsAt:
                        event.target.value,
                    }));
                  }}
                />
              </label>
            </div>

            <div className="admin-promotion-field-grid">
              <label>
                Priority

                <input
                  type="number"
                  value={form.priority}
                  onChange={event => {
                    setForm(current => ({
                      ...current,
                      priority:
                        event.target.value,
                    }));
                  }}
                />
              </label>

              <label className="admin-promotion-checkbox">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={event => {
                    setForm(current => ({
                      ...current,
                      isActive:
                        event.target.checked,
                    }));
                  }}
                />

                Publish immediately
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="admin-primary-button"
            >
              {saving
                ? "Uploading..."
                : "Create promotion"}
            </button>
          </form>
        </section>

        <section className="admin-promotion-panel">
          <div className="admin-promotion-list-header">
            <div>
              <h2>
                Existing promotions
              </h2>

              <p>
                Active and scheduled Home
                placements.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                void loadPromotions();
              }}
              className="admin-secondary-button"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <p>
              Loading promotions...
            </p>
          ) : promotions.length === 0 ? (
            <div className="admin-promotion-empty">
              No promotions have been created yet.
            </div>
          ) : (
            <div className="admin-promotion-list">
              {promotions.map(
                promotion => (
                  <article
                    key={promotion.id}
                    className="admin-promotion-card"
                  >
                    {promotion.video_url ? (
                      <video
                        src={
                          promotion.video_url
                        }
                        poster={
                          promotion.poster_url ??
                          undefined
                        }
                        muted
                        playsInline
                        controls
                      />
                    ) : promotion.poster_url ? (
                      <img
                        src={
                          promotion.poster_url
                        }
                        alt=""
                      />
                    ) : null}

                    <div className="admin-promotion-card-body">
                      <div className="admin-promotion-card-heading">
                        <div>
                          <span>
                            {
                              promotion.content_type
                            }
                          </span>

                          <h3>
                            {
                              promotion.title
                            }
                          </h3>
                        </div>

                        <span
                          className={
                            promotion.is_active
                              ? "admin-promotion-status active"
                              : "admin-promotion-status"
                          }
                        >
                          {promotion.is_active
                            ? "Active"
                            : "Inactive"}
                        </span>
                      </div>

                      {promotion.subtitle ? (
                        <p>
                          {
                            promotion.subtitle
                          }
                        </p>
                      ) : null}

                      <dl className="admin-promotion-meta">
                        <div>
                          <dt>
                            Placement
                          </dt>
                          <dd>
                            {
                              promotion.placement
                            }
                          </dd>
                        </div>

                        <div>
                          <dt>
                            Priority
                          </dt>
                          <dd>
                            {
                              promotion.priority
                            }
                          </dd>
                        </div>

                        <div>
                          <dt>
                            Target
                          </dt>
                          <dd>
                            {promotion.target_type ??
                              "NONE"}
                            {promotion.target_id
                              ? ` #${promotion.target_id}`
                              : ""}
                          </dd>
                        </div>
                      </dl>

                      <div className="admin-promotion-actions">
                        <button
                          type="button"
                          onClick={() => {
                            void togglePromotion(
                              promotion,
                            );
                          }}
                          className="admin-secondary-button"
                        >
                          {promotion.is_active
                            ? "Deactivate"
                            : "Activate"}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            void removePromotion(
                              promotion,
                            );
                          }}
                          className="admin-danger-button"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ),
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default AdminPromotionsPage;
