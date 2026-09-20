import {
  Link,
  Navigate,
} from "react-router-dom";

import { useAuth } from "../context/AuthContext";

type LibraryIconName =
  | "heart"
  | "playlist"
  | "history"
  | "podcast"
  | "arrow";

function LibraryIcon({
  name,
}: {
  name: LibraryIconName;
}) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (name === "heart") {
    return (
      <svg {...common}>
        <path d="M20.8 4.6a5.4 5.4 0 0 0-7.6 0L12 5.8l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 21l8.8-8.8a5.4 5.4 0 0 0 0-7.6Z" />
      </svg>
    );
  }

  if (name === "playlist") {
    return (
      <svg {...common}>
        <path d="M4 6h10M4 11h10M4 16h7" />
        <path d="M18 10v8" />
        <path d="M15 15h6" />
      </svg>
    );
  }

  if (name === "history") {
    return (
      <svg {...common}>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }

  if (name === "podcast") {
    return (
      <svg {...common}>
        <circle cx="12" cy="11" r="2" />
        <path d="M8.5 14.5a5 5 0 1 1 7 0" />
        <path d="M5.5 17.5a9 9 0 1 1 13 0" />
        <path d="M10.5 16h3L14.5 22h-5l1-6Z" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

const libraryItems = [
  {
    to: "/liked",
    icon: "heart" as const,
    title: "Liked Songs",
    description:
      "Music you've saved for easy listening.",
  },
  {
    to: "/playlists",
    icon: "playlist" as const,
    title: "Playlists",
    description:
      "Your personal collections and playlists.",
  },
  {
    to: "/recently-played",
    icon: "history" as const,
    title: "Recently Played",
    description:
      "Pick up from music you've played recently.",
  },
  {
    to: "/podcast-history",
    icon: "podcast" as const,
    title: "Podcast History",
    description:
      "Return to podcast episodes you've listened to.",
  },
];

function LibraryPage() {
  const {
    isAuthenticated,
    isLoadingIdentity,
  } = useAuth();

  if (isLoadingIdentity) {
    return (
      <section className="library-page">
        <div className="library-page-header">
          <span className="library-eyebrow">
            Your collection
          </span>

          <h1>Library</h1>
        </div>

        <div className="library-loading">
          Loading your library…
        </div>
      </section>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
      />
    );
  }

  return (
    <section className="library-page">
      <header className="library-page-header">
        <span className="library-eyebrow">
          Your collection
        </span>

        <h1>Library</h1>

        <p>
          Everything you've saved and listened to,
          organized in one place.
        </p>
      </header>

      <div className="library-grid">
        {libraryItems.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="library-card"
          >
            <span className="library-card-icon">
              <LibraryIcon name={item.icon} />
            </span>

            <span className="library-card-copy">
              <strong>{item.title}</strong>

              <span>{item.description}</span>
            </span>

            <span className="library-card-arrow">
              <LibraryIcon name="arrow" />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default LibraryPage;
