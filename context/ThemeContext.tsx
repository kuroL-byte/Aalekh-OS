'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';

export type ThemeMode = 'midnight-glass' | 'frosted-light';
export type ColorTheme = 'emerald' | 'classic' | 'lavender' | 'slate';

export function normalizeColorTheme(input?: string | null): ColorTheme {
  if (input === 'classic' || input === 'lavender' || input === 'slate' || input === 'emerald') {
    return input;
  }
  // Default (and former 'bronze' / Warm Sand) resolves to Emerald Studio ('emerald')
  return 'emerald';
}

interface ThemeContextType {
  themeMode: ThemeMode;
  isDarkMode: boolean;
  colorTheme: ColorTheme;
  setThemeMode: (mode: ThemeMode | 'light' | 'dark') => Promise<void>;
  toggleThemeMode: () => Promise<void>;
  setColorTheme: (theme: ColorTheme) => Promise<void>;
  previewTheme: (mode: ThemeMode | 'light' | 'dark', color: ColorTheme) => void;
  isSettingsModalOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
}

function normalizeThemeMode(input?: string | null): ThemeMode {
  if (input === 'midnight-glass' || input === 'dark') return 'midnight-glass';
  return 'frosted-light';
}

const ThemeContext = createContext<ThemeContextType>({
  themeMode: 'frosted-light',
  isDarkMode: false,
  colorTheme: 'emerald',
  setThemeMode: async () => {},
  toggleThemeMode: async () => {},
  setColorTheme: async () => {},
  previewTheme: () => {},
  isSettingsModalOpen: false,
  openSettings: () => {},
  closeSettings: () => {},
});

export const COLOR_THEMES_CONFIG: Record<
  ColorTheme,
  {
    name: string;
    description: string;
    primary: string;
    accent: string;
    light: string;
    bgLight: string;
    bgDark: string;
    border: string;
    badge: string;
  }
> = {
  emerald: {
    name: 'Emerald Studio',
    description: 'Signature emerald glass canvas (#E8F0ED) with deep forest pine sidebar & brass highlights.',
    primary: '#053229',
    accent: '#1FA37A',
    light: '#D1FAE5',
    bgLight: '#E8F0ED',
    bgDark: '#07120F',
    border: 'rgba(31, 163, 122, 0.35)',
    badge: 'bg-[#053229] text-[#D1FAE5]',
  },
  classic: {
    name: 'Powder Blue',
    description: 'Airy powder-blue glass background with crisp #3B82C4 azure accents.',
    primary: '#3B82C4',
    accent: '#2E6DA4',
    light: '#DCEBF9',
    bgLight: '#EBF3FB',
    bgDark: '#07111C',
    border: 'rgba(59, 130, 196, 0.35)',
    badge: 'bg-[#3B82C4] text-white',
  },
  lavender: {
    name: 'Soft Lavender',
    description: 'Refined twilight lilac glass background with soft violet-iris accents.',
    primary: '#6D48C5',
    accent: '#8B5CF6',
    light: '#EDE9FE',
    bgLight: '#F1EEFA',
    bgDark: '#0E0B1A',
    border: 'rgba(139, 92, 246, 0.35)',
    badge: 'bg-[#6D48C5] text-[#EDE9FE]',
  },
  slate: {
    name: 'Mist Slate',
    description: 'Modern cool silver-mist background with crisp architectural slate accents.',
    primary: '#334155',
    accent: '#64748B',
    light: '#E2E8F0',
    bgLight: '#EDF1F6',
    bgDark: '#0A0E14',
    border: 'rgba(100, 116, 139, 0.35)',
    badge: 'bg-[#334155] text-[#F1F5F9]',
  },
};

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  const supabase = createClient();

  // Default Light: Frosted Studio Pearl ('frosted-light') + Default Color: Emerald Studio ('emerald')
  const [themeMode, setThemeModeState] = useState<ThemeMode>('frosted-light');
  const [colorTheme, setColorThemeState] = useState<ColorTheme>('emerald');
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  const applyThemeToDom = useCallback((rawMode: ThemeMode | 'light' | 'dark', color: ColorTheme) => {
    if (typeof document === 'undefined') return;

    const mode = normalizeThemeMode(rawMode);
    const root = document.documentElement;
    root.setAttribute('data-theme', mode);
    root.setAttribute('data-accent', color);

    if (mode === 'midnight-glass') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, []);

  const themeModeRef = React.useRef<ThemeMode>(themeMode);
  const colorThemeRef = React.useRef<ColorTheme>(colorTheme);
  useEffect(() => {
    themeModeRef.current = themeMode;
    colorThemeRef.current = colorTheme;
  }, [themeMode, colorTheme]);

  // 1. Initial Load from LocalStorage (defaults to 'frosted-light' & 'classic' Powder Blue)
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const savedModeRaw = localStorage.getItem('archemist_theme_mode');
        const savedColorRaw = localStorage.getItem('archemist_color_theme');

        const validMode: ThemeMode = savedModeRaw ? normalizeThemeMode(savedModeRaw) : 'frosted-light';
        const validColor: ColorTheme = normalizeColorTheme(savedColorRaw);

        if (savedColorRaw && savedColorRaw !== validColor) {
          localStorage.setItem('archemist_color_theme', validColor);
        }

        setThemeModeState(validMode);
        setColorThemeState(validColor);
        applyThemeToDom(validMode, validColor);
      } catch {
        applyThemeToDom('frosted-light', 'emerald');
      }
    });
    return () => {
      active = false;
    };
  }, [applyThemeToDom]);

  // 2. Load User Auth Metadata Preferences on Auth (user_profiles has no theme_mode column in production)
  useEffect(() => {
    const currentUserId = user?.id;
    if (!currentUserId) return;

    async function loadUserTheme() {
      try {
        const { data } = await supabase.auth.getUser();
        const meta = (data?.user?.user_metadata || {}) as Record<string, unknown>;
        const remoteMode = typeof meta.theme_mode === 'string' ? normalizeThemeMode(meta.theme_mode) : null;
        const remoteColorRaw = typeof meta.color_theme === 'string' ? meta.color_theme : null;
        const remoteColor = remoteColorRaw ? normalizeColorTheme(remoteColorRaw) : null;

        if (remoteMode || remoteColor) {
          const finalMode = remoteMode || themeModeRef.current;
          const finalColor = remoteColor || colorThemeRef.current;

          if (remoteMode && remoteMode !== themeModeRef.current) {
            setThemeModeState(remoteMode);
            localStorage.setItem('archemist_theme_mode', remoteMode);
          }
          if (remoteColor && remoteColor !== colorThemeRef.current) {
            setColorThemeState(remoteColor);
            localStorage.setItem('archemist_color_theme', remoteColor);
          }

          if (remoteColorRaw === 'bronze') {
            try {
              await supabase.auth.updateUser({ data: { color_theme: 'emerald' } });
            } catch {}
          }

          applyThemeToDom(finalMode, finalColor);
        }
      } catch (e) {
        console.warn('Theme preferences load notice:', e);
      }
    }

    loadUserTheme();
  }, [user?.id, supabase, applyThemeToDom]);

  // Set Theme Mode Handler
  const setThemeMode = async (rawMode: ThemeMode | 'light' | 'dark') => {
    const mode = normalizeThemeMode(rawMode);
    setThemeModeState(mode);
    applyThemeToDom(mode, colorTheme);

    try {
      localStorage.setItem('archemist_theme_mode', mode);
    } catch {}

    const currentUserId = user?.id;
    if (currentUserId) {
      try {
        await supabase.auth.updateUser({
          data: { theme_mode: mode },
        });
      } catch {}
    }
  };

  // Toggle between 'midnight-glass' (Dark) and 'frosted-light' (Light)
  const toggleThemeMode = async () => {
    const next: ThemeMode = themeMode === 'midnight-glass' ? 'frosted-light' : 'midnight-glass';
    await setThemeMode(next);
  };

  // Set Color Theme Handler
  const setColorTheme = async (theme: ColorTheme) => {
    setColorThemeState(theme);
    applyThemeToDom(themeMode, theme);

    try {
      localStorage.setItem('archemist_color_theme', theme);
    } catch {}

    const currentUserId = user?.id;
    if (currentUserId) {
      try {
        await supabase.auth.updateUser({
          data: { color_theme: theme },
        });
      } catch {}
    }
  };

  const openSettings = () => setIsSettingsModalOpen(true);
  const closeSettings = () => setIsSettingsModalOpen(false);

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        isDarkMode: themeMode === 'midnight-glass',
        colorTheme,
        setThemeMode,
        toggleThemeMode,
        setColorTheme,
        previewTheme: applyThemeToDom,
        isSettingsModalOpen,
        openSettings,
        closeSettings,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
