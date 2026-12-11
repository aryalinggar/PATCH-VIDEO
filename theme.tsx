import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ThemePreference } from '../types/video';

const THEME_STORAGE_KEY = 'patch_video_theme';
const REDUCE_MOTION_STORAGE_KEY = 'patch_video_reduce_motion';

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  setPreference: (pref: ThemePreference) => void;
  reduceMotion: boolean;
  osReduceMotion: boolean;
  setReduceMotion: (val: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readSavedPreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore storage errors
  }
  return 'system';
}

function readSavedReduceMotion(): boolean {
  try {
    return localStorage.getItem(REDUCE_MOTION_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function getSystemReduceMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readSavedPreference);
  const [systemDark, setSystemDark] = useState<boolean>(getSystemDark);
  const [osReduceMotion, setOsReduceMotion] = useState<boolean>(getSystemReduceMotion);
  const [userReduceMotion, setUserReduceMotion] = useState<boolean>(readSavedReduceMotion);

  const resolvedTheme: 'light' | 'dark' =
    preference === 'dark' ? 'dark' : preference === 'light' ? 'light' : systemDark ? 'dark' : 'light';

  const reduceMotion = userReduceMotion || osReduceMotion;

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setOsReduceMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolvedTheme === 'dark' ? '#090E1A' : '#F4F7FB');
    }
  }, [resolvedTheme]);

  useEffect(() => {
    const root = document.documentElement;
    if (userReduceMotion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }
  }, [userReduceMotion]);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setReduceMotion = useCallback((val: boolean) => {
    setUserReduceMotion(val);
    try {
      localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, String(val));
    } catch {
      // ignore storage errors
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        setPreference,
        reduceMotion,
        osReduceMotion,
        setReduceMotion,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useThemePreference(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useThemePreference must be used inside ThemeProvider');
  }
  return ctx;
}
