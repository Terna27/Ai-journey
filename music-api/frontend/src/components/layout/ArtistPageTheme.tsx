import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export default function ArtistPageTheme({
  children,
}: {
  children: ReactNode;
}) {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("salemx-artist-page-theme") === "dark"
        ? "dark"
        : "light";
    } catch {
      return "light";
    }
  });

  const containerRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const main = containerRef.current?.closest("main");
    if (!main) return;

    const previous = main.getAttribute("data-artist-theme");
    main.setAttribute("data-artist-theme", theme);

    try {
      localStorage.setItem("salemx-artist-page-theme", theme);
    } catch {
      // Switching still works when browser storage is unavailable.
    }

    return () => {
      if (previous === null) main.removeAttribute("data-artist-theme");
      else main.setAttribute("data-artist-theme", previous);
    };
  }, [theme]);

  const label = theme === "light"
    ? "Switch to dark mode"
    : "Switch to light mode";

  return (
    <div ref={containerRef} className="artist-themed-page">
      <div className="artist-theme-toolbar">
        <button
          type="button"
          className="artist-theme-toggle"
          aria-label={label}
          title={label}
          onClick={() => setTheme(
            (current) => current === "light" ? "dark" : "light"
          )}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {theme === "light" ? (
              <path d="M20.9 13.1A9 9 0 0 1 10.9 3.1a9 9 0 1 0 10 10Z" />
            ) : (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </>
            )}
          </svg>
        </button>
      </div>
      {children}
    </div>
  );
}
