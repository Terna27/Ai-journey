import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  getPlatformSettings,
  type PublicPlatformSettings,
} from "../lib/api";
import { applyDocumentFavicon } from "../lib/favicon";

const FALLBACK_PLATFORM_NAME = "Salem-X";

type PlatformSettingsContextValue = {
  platformName: string;
  logoURL: string | null;
  faviconURL: string | null;
  isLoadingPlatformSettings: boolean;
  refreshPlatformSettings: () => Promise<void>;
};

const PlatformSettingsContext =
  createContext<PlatformSettingsContextValue | null>(null);

function normalizePlatformSettings(
  settings: PublicPlatformSettings,
): PublicPlatformSettings {
  const platformName = settings.platform_name.trim();

  return {
    platform_name:
      platformName.length > 0
        ? platformName
        : FALLBACK_PLATFORM_NAME,
    logo_url:
      settings.logo_url?.trim() || null,
    favicon_url:
      settings.favicon_url?.trim() || null,
  };
}

export function PlatformSettingsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [platformName, setPlatformName] =
    useState(FALLBACK_PLATFORM_NAME);

  const [logoURL, setLogoURL] =
    useState<string | null>(null);

  const [faviconURL, setFaviconURL] =
    useState<string | null>(null);

  const [
    isLoadingPlatformSettings,
    setIsLoadingPlatformSettings,
  ] = useState(true);

  const refreshPlatformSettings =
    useCallback(async () => {
      try {
        const settings =
          normalizePlatformSettings(
            await getPlatformSettings(),
          );

        setPlatformName(settings.platform_name);
        setLogoURL(settings.logo_url);
        setFaviconURL(settings.favicon_url);
      } catch (error) {
        // Branding is non-critical application configuration.
        // Keep the last known/fallback identity if the public
        // settings endpoint is temporarily unavailable.
        console.error(
          "Failed to load platform settings",
          error,
        );
      } finally {
        setIsLoadingPlatformSettings(false);
      }
    }, []);

  useEffect(() => {
    void refreshPlatformSettings();
  }, [refreshPlatformSettings]);

  useEffect(() => {
    applyDocumentFavicon(faviconURL);
  }, [faviconURL]);

  const value = useMemo(
    () => ({
      platformName,
      logoURL,
      faviconURL,
      isLoadingPlatformSettings,
      refreshPlatformSettings,
    }),
    [
      platformName,
      logoURL,
      faviconURL,
      isLoadingPlatformSettings,
      refreshPlatformSettings,
    ],
  );

  return (
    <PlatformSettingsContext.Provider value={value}>
      {children}
    </PlatformSettingsContext.Provider>
  );
}

export function usePlatformSettings() {
  const context = useContext(PlatformSettingsContext);

  if (!context) {
    throw new Error(
      "usePlatformSettings must be used within PlatformSettingsProvider",
    );
  }

  return context;
}
