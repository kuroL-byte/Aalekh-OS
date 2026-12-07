'use client';

import React, { useRef, useState } from 'react';
import {
  useTheme,
  COLOR_THEMES_CONFIG,
  ThemeMode,
  ColorTheme,
} from '@/context/ThemeContext';
import { studioToast } from '@/lib/toast';
import {
  Sun,
  Moon,
  Palette,
  Check,
  X,
  Eye,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';

export default function ThemeSettingsModal() {
  const {
    themeMode,
    colorTheme,
    setThemeMode,
    setColorTheme,
    previewTheme,
    isSettingsModalOpen,
    closeSettings,
  } = useTheme();

  const [selectedMode, setSelectedMode] = useState<ThemeMode>(themeMode);
  const [selectedColor, setSelectedColor] = useState<ColorTheme>(colorTheme);
  const [saving, setSaving] = useState(false);

  const initialModeRef = useRef<ThemeMode>(themeMode);
  const initialColorRef = useRef<ColorTheme>(colorTheme);
  const wasOpenRef = useRef(false);

  React.useEffect(() => {
    if (isSettingsModalOpen && !wasOpenRef.current) {
      initialModeRef.current = themeMode;
      initialColorRef.current = colorTheme;
      const t = window.setTimeout(() => {
        setSelectedMode(themeMode);
        setSelectedColor(colorTheme);
      }, 0);
      wasOpenRef.current = true;
      return () => window.clearTimeout(t);
    }
    if (!isSettingsModalOpen) {
      wasOpenRef.current = false;
    }
    return undefined;
  }, [isSettingsModalOpen, themeMode, colorTheme]);

  if (!isSettingsModalOpen) return null;

  const currentThemeConfig = COLOR_THEMES_CONFIG[selectedColor] || COLOR_THEMES_CONFIG.emerald;

  const handleSelectMode = (mode: ThemeMode) => {
    setSelectedMode(mode);
    previewTheme(mode, selectedColor);
    void setThemeMode(mode);
  };

  const handleSelectColor = (color: ColorTheme) => {
    setSelectedColor(color);
    previewTheme(selectedMode, color);
    void setColorTheme(color);
  };

  const handleApplyAndSave = async () => {
    setSaving(true);
    try {
      await setThemeMode(selectedMode);
      await setColorTheme(selectedColor);
      studioToast.success(
        'Display & Accent Saved',
        `Background & accent set to ${currentThemeConfig.name} (${selectedMode === 'midnight-glass' ? 'Dark' : 'Light'}).`
      );
      closeSettings();
    } catch {
      studioToast.error('Save Notice', 'Applied locally to browser.');
      closeSettings();
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    const prevMode = initialModeRef.current;
    const prevColor = initialColorRef.current;
    previewTheme(prevMode, prevColor);
    void setThemeMode(prevMode);
    void setColorTheme(prevColor);
    closeSettings();
  };

  const handleResetDefaults = () => {
    setSelectedMode('frosted-light');
    setSelectedColor('emerald');
    previewTheme('frosted-light', 'emerald');
    void setThemeMode('frosted-light');
    void setColorTheme('emerald');
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/35 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white/95 dark:bg-[#0B1726]/95 border border-slate-200/80 dark:border-slate-700/60 rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">

        {/* Modal Header */}
        <div
          className="px-6 py-5 text-white flex items-center justify-between border-b border-white/15 shrink-0 transition-colors duration-200"
          style={{ backgroundColor: currentThemeConfig.primary }}
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-white/15 border border-white/25 text-white">
              <Palette className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">Display &amp; Accent</h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-white/15 text-white/90 border border-white/25 uppercase">
                  Workspace Theme
                </span>
              </div>
              <p className="text-xs text-white/80 font-mono mt-0.5">
                Pick display mode and click a color theme to apply it to the workspace background
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeSettings}
            className="p-1.5 rounded-xl hover:bg-white/15 text-white transition-colors cursor-pointer"
            aria-label="Close theme settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-[#0F2742] dark:text-[#EBF4FC]">

          {/* Section 1: Theme Mode */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider font-mono text-[#476582] dark:text-[#9AB5D0] flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5" />
                <span>1. Display Mode (Light / Dark)</span>
              </span>
              <span className="text-[11px] font-mono text-[#476582] dark:text-[#9AB5D0]">
                Active: <strong>{selectedMode === 'midnight-glass' ? 'Dark Glass' : 'Light Glass'}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Midnight Dark Glass Card */}
              <button
                type="button"
                onClick={() => handleSelectMode('midnight-glass')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3.5 relative ${
                  selectedMode === 'midnight-glass'
                    ? 'bg-[#081024] border-[#38bdf8] shadow-[0_0_20px_rgba(56,189,248,0.22)] ring-2 ring-[#38bdf8] text-[#f1f5f9]'
                    : 'bg-white dark:bg-slate-900/60 hover:bg-slate-50 border-slate-200 dark:border-slate-700 hover:border-[#38bdf8]/50'
                }`}
              >
                <div className="p-2.5 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-400/40 shrink-0">
                  <Moon className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-bold text-xs ${
                        selectedMode === 'midnight-glass'
                          ? 'text-white'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      Midnight Glass
                    </span>
                    {selectedMode === 'midnight-glass' && (
                      <span className="px-1.5 py-0.2 rounded-md bg-[#38bdf8] text-[#040711] text-[9px] font-mono font-bold">
                        Active
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[11px] mt-1 leading-relaxed ${
                      selectedMode === 'midnight-glass'
                        ? 'text-slate-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Deep midnight glass canvas with high-contrast ambient lighting.
                  </p>
                </div>
              </button>

              {/* Frosted Pearl Light Card */}
              <button
                type="button"
                onClick={() => handleSelectMode('frosted-light')}
                style={
                  selectedMode === 'frosted-light'
                    ? {
                        borderColor: currentThemeConfig.primary,
                        boxShadow: `0 0 0 2px ${currentThemeConfig.primary}`,
                      }
                    : undefined
                }
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3.5 relative ${
                  selectedMode === 'frosted-light'
                    ? 'bg-slate-50 text-slate-900 shadow-md'
                    : 'bg-white dark:bg-slate-900/60 hover:bg-slate-50 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="p-2.5 rounded-xl bg-sky-100 text-sky-800 border border-sky-200 shrink-0">
                  <Sun className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-slate-900 dark:text-white">
                      Frosted Studio Light
                    </span>
                    {selectedMode === 'frosted-light' && (
                      <span
                        className="px-1.5 py-0.2 rounded-md text-white text-[9px] font-mono font-bold"
                        style={{ backgroundColor: currentThemeConfig.primary }}
                      >
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    Airy frosted glass surfaces tuned for bright studio work.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Section 2: Background & Accent Color Themes (4 Curated Options) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider font-mono text-[#476582] dark:text-[#9AB5D0] flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5" />
                <span>2. Background &amp; Accent Color Theme</span>
              </span>
              <span className="text-[11px] font-mono text-[#476582] dark:text-[#9AB5D0]">
                Active: <strong>{currentThemeConfig.name}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(Object.keys(COLOR_THEMES_CONFIG) as ColorTheme[]).map((themeKey) => {
                const cfg = COLOR_THEMES_CONFIG[themeKey];
                const isSelected = selectedColor === themeKey;
                const previewBg = selectedMode === 'midnight-glass' ? cfg.bgDark : cfg.bgLight;

                return (
                  <button
                    key={themeKey}
                    type="button"
                    onClick={() => handleSelectColor(themeKey)}
                    style={
                      isSelected
                        ? {
                            borderColor: cfg.primary,
                            boxShadow: `0 0 0 2px ${cfg.primary}`,
                            backgroundColor:
                              selectedMode === 'midnight-glass' ? cfg.bgDark : cfg.bgLight,
                          }
                        : undefined
                    }
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer relative flex flex-col justify-between gap-2.5 ${
                      isSelected
                        ? 'shadow-sm'
                        : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-2">
                        <div
                          className="w-4 h-4 rounded-full border border-black/10 shadow-xs flex items-center justify-center text-white text-[9px]"
                          style={{ backgroundColor: cfg.primary }}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5" />}
                        </div>
                        <span className="font-bold text-xs text-[#0F2742] dark:text-[#EBF4FC]">
                          {cfg.name}
                        </span>
                      </div>

                      {/* Background + Primary + Accent Swatch Trio */}
                      <div className="flex items-center -space-x-1.5">
                        <div
                          className="w-3.5 h-3.5 rounded-full border border-white shadow-2xs"
                          style={{ backgroundColor: cfg.primary }}
                        />
                        <div
                          className="w-3.5 h-3.5 rounded-full border border-white shadow-2xs"
                          style={{ backgroundColor: cfg.accent }}
                        />
                        <div
                          className="w-3.5 h-3.5 rounded-full border border-slate-300 shadow-2xs"
                          style={{ backgroundColor: previewBg }}
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-[#476582] dark:text-[#9AB5D0] leading-snug">
                      {cfg.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Live Interactive Preview Card */}
          <div className="space-y-2">
            <span className="text-[10px] font-mono uppercase font-bold text-[#476582] dark:text-[#9AB5D0] flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" style={{ color: currentThemeConfig.accent }} />
              <span>Real-Time Background &amp; Card Preview</span>
            </span>

            <div
              className="p-4 rounded-2xl border transition-all duration-300 space-y-3"
              style={{
                backgroundColor:
                  selectedMode === 'midnight-glass'
                    ? currentThemeConfig.bgDark
                    : currentThemeConfig.bgLight,
                color: selectedMode === 'midnight-glass' ? '#EBF4FC' : '#0F2742',
                borderColor: currentThemeConfig.border,
              }}
            >
              <div className="flex items-center justify-between pb-2 border-b border-black/10 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <div
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-white font-black text-xs shadow-xs"
                    style={{ backgroundColor: currentThemeConfig.primary }}
                  >
                    A
                  </div>
                  <div>
                    <span className="font-bold text-xs block">Studio Workspace Background</span>
                    <span className="text-[9px] font-mono opacity-75 block">
                      Theme: {currentThemeConfig.name} &bull;{' '}
                      {selectedMode === 'midnight-glass' ? 'Dark' : 'Light'}
                    </span>
                  </div>
                </div>

                <span
                  className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold"
                  style={{
                    backgroundColor: currentThemeConfig.light,
                    color: currentThemeConfig.primary,
                  }}
                >
                  Active Theme
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  className="px-3 py-1 rounded-lg text-xs font-bold text-white transition-all shadow-xs"
                  style={{ backgroundColor: currentThemeConfig.primary }}
                >
                  Primary Action
                </button>
                <button
                  type="button"
                  className="px-3 py-1 rounded-lg text-xs font-bold border transition-all bg-white/60 dark:bg-black/25"
                  style={{
                    borderColor: currentThemeConfig.accent,
                    color: currentThemeConfig.accent,
                  }}
                >
                  Accent Action
                </button>
              </div>
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-1.5 rounded-xl text-xs font-bold text-[#476582] dark:text-[#9AB5D0] hover:text-[#0F2742] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Emerald Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-[#476582] dark:text-[#9AB5D0] hover:bg-white dark:hover:bg-black/20 transition-all cursor-pointer"
            >
              Revert
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleApplyAndSave}
              style={{ backgroundColor: currentThemeConfig.primary }}
              className="px-5 py-2 hover:opacity-90 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 text-white/90" />
              <span>Done &amp; Save</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
