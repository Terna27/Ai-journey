import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import {
  getPlatformSettings,
} from '../api/platformSettings'

import type {
  PlatformSettings,
} from '../types/platformSettings'

const fallbackSettings: PlatformSettings = {
  platform_name: 'Salem-X Music',
  logo_url: null,
}

type PlatformSettingsContextValue = {
  settings: PlatformSettings
  loading: boolean
  refresh: () => Promise<void>
}

const PlatformSettingsContext =
  createContext<
    PlatformSettingsContextValue | undefined
  >(undefined)

export function PlatformSettingsProvider({
  children,
}: PropsWithChildren) {
  const [
    settings,
    setSettings,
  ] = useState<PlatformSettings>(
    fallbackSettings,
  )

  const [
    loading,
    setLoading,
  ] = useState(true)

  const refresh =
    useCallback(async () => {
      try {
        const nextSettings =
          await getPlatformSettings()

        const platformName =
          nextSettings.platform_name
            ?.trim()

        setSettings({
          platform_name:
            platformName ||
            fallbackSettings.platform_name,

          logo_url:
            nextSettings.logo_url ||
            null,
        })
      } catch {
        // Branding must never prevent the
        // application from rendering.
        //
        // Keep the last known in-memory
        // settings, or the local fallback
        // during initial startup.
      } finally {
        setLoading(false)
      }
    }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo(
    () => ({
      settings,
      loading,
      refresh,
    }),
    [
      settings,
      loading,
      refresh,
    ],
  )

  return (
    <PlatformSettingsContext.Provider
      value={value}
    >
      {children}
    </PlatformSettingsContext.Provider>
  )
}

export function usePlatformSettings() {
  const context =
    useContext(
      PlatformSettingsContext,
    )

  if (!context) {
    throw new Error(
      'usePlatformSettings must be used inside PlatformSettingsProvider',
    )
  }

  return context
}
