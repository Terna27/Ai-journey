import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { getAdvertiserMe } from '../lib/adsApi';
import type { Advertiser } from '../types/ads';
import { APIError } from '../lib/api';

type AdvertiserContextValue = {
  advertiser: Advertiser | null;
  isLoadingAdvertiser: boolean;
  advertiserError: string | null;
  hasAdvertiserAccount: boolean;
  refreshAdvertiser: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
};

const AdvertiserContext = createContext<AdvertiserContextValue | undefined>(undefined);

export function AdvertiserProvider({ children }: { children: ReactNode }) {
  const { token, isAuthenticated } = useAuth();

  const [advertiser, setAdvertiser] = useState<Advertiser | null>(null);
  const [isLoadingAdvertiser, setIsLoadingAdvertiser] = useState<boolean>(true);
  const [advertiserError, setAdvertiserError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('salemx-advertiser-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem('salemx-advertiser-theme', next);
      } catch {
        // Storage disabled fallback
      }
      return next;
    });
  }, []);

  const loadAdvertiser = useCallback(async () => {
    if (!token || !isAuthenticated) {
      setAdvertiser(null);
      setIsLoadingAdvertiser(false);
      setAdvertiserError(null);
      return;
    }

    setIsLoadingAdvertiser(true);
    setAdvertiserError(null);

    try {
      const data = await getAdvertiserMe(token);
      setAdvertiser(data);
    } catch (err) {
      if (err instanceof APIError && (err.status === 404 || err.code === 'ADVERTISER_NOT_FOUND')) {
        // Not registered as advertiser yet
        setAdvertiser(null);
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to load advertiser profile';
        setAdvertiserError(msg);
      }
    } finally {
      setIsLoadingAdvertiser(false);
    }
  }, [token, isAuthenticated]);

  useEffect(() => {
    loadAdvertiser();
  }, [loadAdvertiser]);

  const value: AdvertiserContextValue = {
    advertiser,
    isLoadingAdvertiser,
    advertiserError,
    hasAdvertiserAccount: Boolean(advertiser),
    refreshAdvertiser: loadAdvertiser,
    theme,
    toggleTheme,
  };

  return (
    <AdvertiserContext.Provider value={value}>
      {children}
    </AdvertiserContext.Provider>
  );
}

export function useAdvertiser() {
  const context = useContext(AdvertiserContext);
  if (!context) {
    throw new Error('useAdvertiser must be used within an AdvertiserProvider');
  }
  return context;
}
