export const SITE_ORIGIN = "https://salemx.com.ng";
export const SITE_NAME = "SalemX";

export type RouteSeoMetadata = {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType?: string;
};

type RouteSeoEntry = {
  title: string;
  description: string;
};

const DEFAULT_ROUTE_SEO: RouteSeoEntry = {
  title: "SalemX — Stream Music, Podcasts & Live Audio Online",
  description:
    "Stream trending music, curated albums, podcasts, and live audio rooms on SalemX. Discover rising artists and enjoy seamless listening on web and Android.",
};

export const PUBLIC_ROUTE_SEO: Record<string, RouteSeoEntry> = {
  "/": DEFAULT_ROUTE_SEO,
  "/discover": {
    title: "Discover New Music, Top Artists & Releases | SalemX",
    description:
      "Explore fresh tracks, featured artists, new releases, and curated music highlights on SalemX. Find emerging talent and your next favorite song every day.",
  },
  "/podcasts": {
    title: "Listen to Podcasts & Live Audio Broadcasts | SalemX",
    description:
      "Browse published podcasts, live audio broadcasts, and upcoming creator shows on SalemX. Tune in to real-time conversations and follow your favorite hosts.",
  },
  "/moods": {
    title: "Browse Curated Music by Mood, Vibe & Genre | SalemX",
    description:
      "Find the right soundtrack for every moment by browsing music moods and vibes on SalemX. Explore curated playlists and tracks matched to how you feel.",
  },
  "/search": {
    title: "Search All Songs, Artists, Albums & Tracks | SalemX",
    description:
      "Search the entire SalemX catalog for tracks, artists, albums, and releases. Filter by relevance, newest, or popularity to jump straight to what you love.",
  },
  "/advertise": {
    title: "Advertise Your Brand to Music Fans & Creators | SalemX",
    description:
      "Promote your brand on SalemX to active music listeners and reel viewers. Launch targeted audio, home feed, and video campaigns with real-time analytics.",
  },
  "/advertise/pricing": {
    title: "Advertising Plans, Packages & Pricing | SalemX Ads",
    description:
      "Compare SalemX Ads pricing packages and campaign placements for brands and creators. Choose a transparent NGN plan to reach listeners across web and mobile.",
  },
};

/** Normalizes a route pathname to lowercase without trailing slashes (except root `/`). */
export function normalizeSeoPathname(pathname: string): string {
  const trimmed = pathname.trim().toLowerCase();
  if (!trimmed || trimmed === "/") {
    return "/";
  }
  const withoutTrailing = trimmed.replace(/\/+$/, "");
  return withoutTrailing.startsWith("/") ? withoutTrailing : `/${withoutTrailing}`;
}

/** Resolves unique title, description, canonical URL, and Open Graph metadata for a route path. */
export function resolveRouteSeo(pathname: string): RouteSeoMetadata {
  const normalizedPath = normalizeSeoPathname(pathname);
  const entry = PUBLIC_ROUTE_SEO[normalizedPath] ?? DEFAULT_ROUTE_SEO;
  const canonicalPath = normalizedPath === "/" ? "/" : normalizedPath;

  return {
    title: entry.title,
    description: entry.description,
    canonicalUrl: `${SITE_ORIGIN}${canonicalPath}`,
    ogType: "website",
  };
}

function upsertHeadElement<K extends keyof HTMLElementTagNameMap>(
  selector: string,
  tagName: K,
  attributes: Record<string, string>,
): void {
  const matches = Array.from(document.head.querySelectorAll(selector));
  let element = matches[0] as HTMLElementTagNameMap[K] | undefined;

  if (!element) {
    element = document.createElement(tagName);
    document.head.appendChild(element);
  }

  // Remove any duplicate head tags so route transitions never accumulate extras.
  for (let i = 1; i < matches.length; i += 1) {
    matches[i].remove();
  }

  for (const [key, value] of Object.entries(attributes)) {
    if (element.getAttribute(key) !== value) {
      element.setAttribute(key, value);
    }
  }
}

/** Applies SEO title, meta description, canonical link, and Open Graph tags to `document.head`. */
export function applyDocumentSeo(seo: RouteSeoMetadata): void {
  if (document.title !== seo.title) {
    document.title = seo.title;
  }

  upsertHeadElement('meta[name="description"]', "meta", {
    name: "description",
    content: seo.description,
  });

  upsertHeadElement('link[rel="canonical"]', "link", {
    rel: "canonical",
    href: seo.canonicalUrl,
  });

  upsertHeadElement('meta[property="og:type"]', "meta", {
    property: "og:type",
    content: seo.ogType ?? "website",
  });

  upsertHeadElement('meta[property="og:site_name"]', "meta", {
    property: "og:site_name",
    content: SITE_NAME,
  });

  upsertHeadElement('meta[property="og:title"]', "meta", {
    property: "og:title",
    content: seo.title,
  });

  upsertHeadElement('meta[property="og:description"]', "meta", {
    property: "og:description",
    content: seo.description,
  });

  upsertHeadElement('meta[property="og:url"]', "meta", {
    property: "og:url",
    content: seo.canonicalUrl,
  });
}
