'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';

export type ThemeMode = 'light' | 'dark';
export type GlassThemeId = 'light-glass' | 'dark-glass';
export type ColorTheme = 'classic' | 'emerald' | 'bronze' | 'slate';

interface ThemeContextType {
  themeMode: ThemeMode;
  glassTheme: GlassThemeId;
  colorTheme: ColorTheme;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  toggleThemeMode: () => Promise<void>;
  setColorTheme: (theme: ColorTheme) => Promise<void>;
  previewTheme: (mode: ThemeMode, color: ColorTheme) => void;
  isSettingsModalOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  isAboutModalOpen: boolean;
  openAbout: () => void;
  closeAbout: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  themeMode: 'light',
  glassTheme: 'light-glass',
  colorTheme: 'classic',
  setThemeMode: async () => {},
  toggleThemeMode: async () => {},
  setColorTheme: async () => {},
  previewTheme: () => {},
  isSettingsModalOpen: false,
  openSettings: () => {},
  closeSettings: () => {},
  isAboutModalOpen: false,
  openAbout: () => {},
  closeAbout: () => {},
});

export const COLOR_THEMES_CONFIG: Record<
  ColorTheme,
  {
    name: string;
    description: string;
    primary: string;
    accent: string;
    light: string;
    border: string;
    badge: string;
  }
> = {
  classic: {
    name: 'Archemist Classic',
    description: 'Heritage deep pine, architectural teal, and warm sand.',
    primary: '#053229',
    accent: '#72B0AB',
    light: '#E1D4C2',
    border: 'rgba(167, 141, 120, 0.35)',
    badge: 'bg-[#053229] text-[#E1D4C2]',
  },
  emerald: {
    name: 'Emerald Studio',
    description: 'Vibrant botanical forest green and fresh mint accents.',
    primary: '#064e3b',
    accent: '#10b981',
    light: '#d1fae5',
    border: 'rgba(16, 185, 129, 0.35)',
    badge: 'bg-[#064e3b] text-[#d1fae5]',
  },
  bronze: {
    name: 'Warm Bronze',
    description: 'Artisan rich bronze, atelier amber, and clay tan.',
    primary: '#451a03',
    accent: '#d97706',
    light: '#fef3c7',
    border: 'rgba(217, 119, 6, 0.35)',
    badge: 'bg-[#451a03] text-[#fef3c7]',
  },
  slate: {
    name: 'Charcoal Slate',
    description: 'Modern carbon slate, steel zinc, and technical monochrome.',
    primary: '#0f172a',
    accent: '#64748b',
    light: '#f1f5f9',
    border: 'rgba(100, 116, 139, 0.35)',
    badge: 'bg-[#0f172a] text-[#f1f5f9]',
  },
};

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  const supabase = createClient();

  const [themeMode, setThemeModeState] = useState<ThemeMode>('light');
  const [colorTheme, setColorThemeState] = useState<ColorTheme>('classic');
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);

  // Apply attributes to DOM immediately with smooth 350ms architectural glass transition
  const applyThemeToDom = useCallback((mode: ThemeMode, color: ColorTheme) => {
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    root.setAttribute('data-theme', mode);
    root.setAttribute('data-glass-theme', mode === 'dark' ? 'dark-glass' : 'light-glass');
    root.setAttribute('data-accent', color);

    if (mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, []);

  // 1. Initial Load from LocalStorage
  useEffect(() => {
    try {
      const savedMode = (localStorage.getItem('archemist_theme_mode') as ThemeMode) || 'light';
      const savedColor = (localStorage.getItem('archemist_color_theme') as ColorTheme) || 'classic';

      const validMode: ThemeMode = ['light', 'dark'].includes(savedMode) ? savedMode : 'light';
      const validColor: ColorTheme = ['classic', 'emerald', 'bronze', 'slate'].includes(savedColor)
        ? savedColor
        : 'classic';

      setThemeModeState(validMode);
      setColorThemeState(validColor);
      applyThemeToDom(validMode, validColor);
    } catch {
      // LocalStorage unavailable
    }
  }, [applyThemeToDom]);

  // 2. Load User Profile Preferences on Auth
  useEffect(() => {
    const currentUserId = user?.id;
    if (!currentUserId) return;

    async function loadUserTheme() {
      try {
        const { data } = await supabase
          .from('user_profiles')
          .select('theme_mode, color_theme')
          .eq('id', currentUserId)
          .maybeSingle();

        if (data) {
          const remoteMode = (data.theme_mode as ThemeMode) || null;
          const remoteColor = (data.color_theme as ColorTheme) || null;

          const finalMode = remoteMode || themeMode;
          const finalColor = remoteColor || colorTheme;

          if (remoteMode && remoteMode !== themeMode) {
            setThemeModeState(remoteMode);
            localStorage.setItem('archemist_theme_mode', remoteMode);
          }
          if (remoteColor && remoteColor !== colorTheme) {
            setColorThemeState(remoteColor);
            localStorage.setItem('archemist_color_theme', remoteColor);
          }

          applyThemeToDom(finalMode, finalColor);
        }
      } catch (e) {
        console.warn('Theme preferences load notice:', e);
      }
    }

    loadUserTheme();
  }, [user?.id, supabase, applyThemeToDom]);

  // Set Theme Mode Handler (`dark` => dark-glass, `light` => light-glass)
  const setThemeMode = async (mode: ThemeMode) => {
    setThemeModeState(mode);
    applyThemeToDom(mode, colorTheme);

    try {
      localStorage.setItem('archemist_theme_mode', mode);
    } catch {}

    const currentUserId = user?.id;
    if (currentUserId) {
      try {
        await supabase
          .from('user_profiles')
          .update({ theme_mode: mode })
          .eq('id', currentUserId);
      } catch {}

      try {
        await supabase.auth.updateUser({
          data: { theme_mode: mode },
        });
      } catch {}
    }
  };

  // 1-click Header Switcher between Dark Obsidian Emerald Glass and Frosted Studio Pearl Glass
  const toggleThemeMode = async () => {
    const next: ThemeMode = themeMode === 'dark' ? 'light' : 'dark';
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
        await supabase
          .from('user_profiles')
          .update({ color_theme: theme })
          .eq('id', currentUserId);
      } catch {}

      try {
        await supabase.auth.updateUser({
          data: { color_theme: theme },
        });
      } catch {}
    }
  };

  const openSettings = () => setIsSettingsModalOpen(true);
  const closeSettings = () => setIsSettingsModalOpen(false);

  const openAbout = () => setIsAboutModalOpen(true);
  const closeAbout = () => setIsAboutModalOpen(false);

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        glassTheme: themeMode === 'dark' ? 'dark-glass' : 'light-glass',
        colorTheme,
        setThemeMode,
        toggleThemeMode,
        setColorTheme,
        previewTheme: applyThemeToDom,
        isSettingsModalOpen,
        openSettings,
        closeSettings,
        isAboutModalOpen,
        openAbout,
        closeAbout,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
