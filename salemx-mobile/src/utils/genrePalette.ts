type GenrePalette = {
  start: string;
  end: string;
  accent: string;
  badge: string;
  icon: string;
};

const fallbackPalettes: readonly GenrePalette[] = [
  {
    start: "#818CF8",
    end: "#4338CA",
    accent: "#818CF8",
    badge: "#818CF8",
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
    start: "#818CF8",
    end: "#9D0208",
    accent: "#818CF8",
    badge: "#818CF8",
    icon: "✦",
  },
  amapiano: {
    start: "#818CF8",
    end: "#4338CA",
    accent: "#818CF8",
    badge: "#818CF8",
    icon: "♬",
  },
  blues: {
    start: "#818CF8",
    end: "#312E81",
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
    start: "#818CF8",
    end: "#4338CA",
    accent: "#818CF8",
    badge: "#818CF8",
    icon: "▰",
  },
  jazz: {
    start: "#818CF8",
    end: "#312E81",
    accent: "#818CF8",
    badge: "#818CF8",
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

function normalizeGenre(value: string) {
  return value.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
}

export function getGenrePalette(name: string): GenrePalette {
  const normalized = normalizeGenre(name);
  const exactPalette = genrePalettes[normalized];

  if (exactPalette) {
    return exactPalette;
  }

  if (normalized.includes("r&b") || normalized.includes("rnb")) {
    return {
      start: "#818CF8",
      end: "#818CF8",
      accent: "#818CF8",
      badge: "#818CF8",
      icon: "♥",
    };
  }

  let hash = 0;
  for (const character of normalized) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }

  return fallbackPalettes[hash % fallbackPalettes.length];
}
