export const FALLBACK_FAVICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%230B0B0D'/%3E%3Ctext x='50%25' y='54%25' dominant-baseline='middle' text-anchor='middle' font-family='system-ui,-apple-system,sans-serif' font-size='36' font-weight='800' fill='%23FF5E3A'%3ES%3C/text%3E%3C/svg%3E";

/** Normalizes and validates a custom favicon URL before applying it to document head. */
export function normalizeFaviconUrl(raw: string | null | undefined): string | null {
  const value = raw?.trim() ?? "";
  if (!value) {
    return null;
  }
  if (
    value.startsWith("https://") ||
    value.startsWith("http://") ||
    (value.startsWith("/") && !value.startsWith("//"))
  ) {
    return value;
  }
  return null;
}

function detectFaviconMimeType(href: string): string | null {
  if (href.startsWith("data:image/svg+xml")) {
    return "image/svg+xml";
  }
  const cleanPath = href.split("?")[0].split("#")[0].toLowerCase();
  if (cleanPath.endsWith(".svg")) return "image/svg+xml";
  if (cleanPath.endsWith(".png")) return "image/png";
  if (cleanPath.endsWith(".ico")) return "image/x-icon";
  if (cleanPath.endsWith(".webp")) return "image/webp";
  return null;
}

function upsertFaviconLink(
  rel: "icon" | "apple-touch-icon",
  href: string,
  mimeType: string | null,
): void {
  const selector =
    rel === "icon"
      ? 'link[rel="icon"], link[rel="shortcut icon"]'
      : 'link[rel="apple-touch-icon"]';
  const matches = Array.from(document.head.querySelectorAll(selector));
  let element = matches[0] as HTMLLinkElement | undefined;

  if (!element) {
    element = document.createElement("link");
    element.setAttribute("rel", rel);
    document.head.appendChild(element);
  } else if (element.getAttribute("rel") !== rel) {
    element.setAttribute("rel", rel);
  }

  for (let i = 1; i < matches.length; i += 1) {
    matches[i].remove();
  }

  if (element.getAttribute("href") !== href) {
    element.setAttribute("href", href);
  }

  if (rel === "icon") {
    if (mimeType) {
      if (element.getAttribute("type") !== mimeType) {
        element.setAttribute("type", mimeType);
      }
    } else {
      element.removeAttribute("type");
    }
  }
}

/** Updates `<link rel="icon">` and `<link rel="apple-touch-icon">` in `document.head`. */
export function applyDocumentFavicon(faviconUrl: string | null | undefined): void {
  const activeHref = normalizeFaviconUrl(faviconUrl) ?? FALLBACK_FAVICON_URL;
  const mimeType = detectFaviconMimeType(activeHref);

  upsertFaviconLink("icon", activeHref, mimeType);
  upsertFaviconLink("apple-touch-icon", activeHref, null);
}
