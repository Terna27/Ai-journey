import type { CSSProperties } from "react";
import { Link } from "react-router-dom";

import type { DiscoveryGenre } from "../../types/discovery";

type GenrePalette = {
  start: string;
  end: string;
  accent: string;
  badge: string;
  icon: string;
};

const fallbackPalettes: readonly GenrePalette[] = [
  {
    start: "#5B21B6",
    end: "#312E81",
    accent: "#C4B5FD",
    badge: "#7C3AED",
    icon: "♫",
  },
  {
    start: "#0F766E",
    end: "#134E4A",
    accent: "#5EEAD4",
    badge: "#0D9488",
    icon: "♪",
  },
  {
    start: "#BE123C",
    end: "#7F1D1D",
    accent: "#FDA4AF",
    badge: "#E11D48",
    icon: "◆",
  },
  {
    start: "#B45309",
    end: "#78350F",
    accent: "#FCD34D",
    badge: "#D97706",
    icon: "✦",
  },
] as const;

const genrePalettes: Record<string, GenrePalette> = {
  afrobeats: {
    start: "#E85D04",
    end: "#9D0208",
    accent: "#FFD166",
    badge: "#FF9F1C",
    icon: "✦",
  },
  amapiano: {
    start: "#6D28D9",
    end: "#312E81",
    accent: "#C4B5FD",
    badge: "#8B5CF6",
    icon: "♬",
  },
  blues: {
    start: "#1D4ED8",
    end: "#172554",
    accent: "#93C5FD",
    badge: "#2563EB",
    icon: "♪",
  },
  classical: {
    start: "#7C2D12",
    end: "#431407",
    accent: "#FED7AA",
    badge: "#C2410C",
    icon: "𝄞",
  },
  country: {
    start: "#A16207",
    end: "#713F12",
    accent: "#FDE68A",
    badge: "#CA8A04",
    icon: "★",
  },
  dancehall: {
    start: "#15803D",
    end: "#14532D",
    accent: "#FDE047",
    badge: "#22C55E",
    icon: "⚡",
  },
  electronic: {
    start: "#0E7490",
    end: "#164E63",
    accent: "#67E8F9",
    badge: "#0891B2",
    icon: "◈",
  },
  folk: {
    start: "#92400E",
    end: "#451A03",
    accent: "#FBBF24",
    badge: "#B45309",
    icon: "◇",
  },
  gospel: {
    start: "#BE185D",
    end: "#831843",
    accent: "#FBCFE8",
    badge: "#DB2777",
    icon: "✧",
  },
  highlife: {
    start: "#047857",
    end: "#064E3B",
    accent: "#6EE7B7",
    badge: "#059669",
    icon: "☀",
  },
  "hip hop": {
    start: "#7E22CE",
    end: "#3B0764",
    accent: "#E879F9",
    badge: "#A855F7",
    icon: "▰",
  },
  jazz: {
    start: "#4338CA",
    end: "#1E1B4B",
    accent: "#A5B4FC",
    badge: "#4F46E5",
    icon: "♩",
  },
  pop: {
    start: "#DB2777",
    end: "#9D174D",
    accent: "#F9A8D4",
    badge: "#EC4899",
    icon: "★",
  },
  rap: {
    start: "#334155",
    end: "#0F172A",
    accent: "#94A3B8",
    badge: "#475569",
    icon: "▰",
  },
  reggae: {
    start: "#15803D",
    end: "#854D0E",
    accent: "#FACC15",
    badge: "#16A34A",
    icon: "☀",
  },
  rock: {
    start: "#B91C1C",
    end: "#450A0A",
    accent: "#FCA5A5",
    badge: "#DC2626",
    icon: "⚡",
  },
  soul: {
    start: "#C2410C",
    end: "#7C2D12",
    accent: "#FDBA74",
    badge: "#EA580C",
    icon: "♥",
  },
};

type GenreCardCSS = CSSProperties & {
  "--genre-start": string;
  "--genre-end": string;
  "--genre-accent": string;
  "--genre-badge": string;
};

function normalizeGenre(value: string) {
  return value.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
}

function getGenrePalette(name: string): GenrePalette {
  const normalized = normalizeGenre(name);
  const exactPalette = genrePalettes[normalized];

  if (exactPalette) {
    return exactPalette;
  }

  if (normalized.includes("r&b") || normalized.includes("rnb")) {
    return {
      start: "#9333EA",
      end: "#581C87",
      accent: "#D8B4FE",
      badge: "#A855F7",
      icon: "♥",
    };
  }

  let hash = 0;
  for (const character of normalized) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }

  return fallbackPalettes[hash % fallbackPalettes.length];
}

export function HomeGenreCard({ genre }: { genre: DiscoveryGenre }) {
  const palette = getGenrePalette(genre.name);
  const cardStyle: GenreCardCSS = {
    "--genre-start": palette.start,
    "--genre-end": palette.end,
    "--genre-accent": palette.accent,
    "--genre-badge": palette.badge,
  };

  return (
    <Link
      to={`/search?q=${encodeURIComponent(genre.name)}&type=track&genre=${encodeURIComponent(genre.name)}`}
      className="home-genre-card"
      style={cardStyle}
      aria-label={`Browse ${genre.name}`}
    >
      <span className="home-genre-card-corner" aria-hidden="true" />

      <span className="home-genre-card-icon" aria-hidden="true">
        {palette.icon}
      </span>

      <span className="home-genre-card-copy">
        <strong>{genre.name}</strong>
        <small>
          {genre.track_count} {genre.track_count === 1 ? "track" : "tracks"}
        </small>
      </span>
    </Link>
  );
}
