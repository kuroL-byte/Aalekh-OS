'use client';

import React, { useState } from 'react';
import { useTheme, COLOR_THEMES_CONFIG, ThemeMode, ColorTheme } from '@/context/ThemeContext';
import { studioToast } from '@/lib/toast';
import {
  Sun,
  Moon,
  Palette,
  Check,
  X,
  Sparkles,
  Sliders,
  Eye,
  Laptop,
  CheckCircle2,
  Layers,
  RotateCcw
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

  // Temporary local state for preview before committing
  const [selectedMode, setSelectedMode] = useState<ThemeMode>(themeMode);
  const [selectedColor, setSelectedColor] = useState<ColorTheme>(colorTheme);
  const [saving, setSaving] = useState(false);

  // Sync with context on open
  React.useEffect(() => {
    if (isSettingsModalOpen) {
      setSelectedMode(themeMode);
      setSelectedColor(colorTheme);
    }
  }, [isSettingsModalOpen, themeMode, colorTheme]);

  if (!isSettingsModalOpen) return null;

  const currentThemeConfig = COLOR_THEMES_CONFIG[selectedColor];

  const handleSelectMode = (mode: ThemeMode) => {
    setSelectedMode(mode);
    previewTheme(mode, selectedColor);
  };

  const handleSelectColor = (color: ColorTheme) => {
    setSelectedColor(color);
    previewTheme(selectedMode, color);
  };

  const handleApplyAndSave = async () => {
    setSaving(true);
    try {
      await setThemeMode(selectedMode);
      await setColorTheme(selectedColor);
      studioToast.success(
        'Appearance Saved',
        `Theme set to ${selectedMode.toUpperCase()} & ${currentThemeConfig.name}.`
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
    previewTheme(themeMode, colorTheme);
    closeSettings();
  };

  const handleResetDefaults = () => {
    setSelectedMode('midnight-glass');
    setSelectedColor('classic');
    previewTheme('midnight-glass', 'classic');
  };

  return (
    <div className="fixed inset-0 z-[120] bg-[#053229]/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-[#121a18] border border-[#A78D78]/30 dark:border-[#72B0AB]/30 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Modal Header */}
        <div className="px-6 py-5 bg-[#053229] dark:bg-[#091513] text-[#E1D4C2] flex items-center justify-between border-b border-[#72B0AB]/20 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#72B0AB]/20 border border-[#72B0AB]/40 text-[#72B0AB]">
              <Palette className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-[#E1D4C2]">Theme &amp; Appearance</h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[#72B0AB]/20 text-[#BCDDDC] border border-[#72B0AB]/30 uppercase">
                  Workspace Personalization
                </span>
              </div>
              <p className="text-xs text-[#BCDDDC] font-mono mt-0.5">
                Customize studio workspace brightness, contrast &amp; accent palettes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="p-1.5 rounded-xl hover:bg-white/10 text-[#E1D4C2] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-[#053229] dark:text-[#E1D4C2]">

          {/* Section 1: Theme Mode */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider font-mono text-[#355E58] dark:text-[#72B0AB] flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5" />
                <span>1. Display Mode (Light / Dark)</span>
              </span>
              <span className="text-[11px] font-mono text-[#A78D78]">
                Active: <strong className="capitalize">{selectedMode}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Midnight Cobalt & Emerald Glass Card */}
              <button
                type="button"
                onClick={() => handleSelectMode('midnight-glass')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3.5 relative ${
                  selectedMode === 'midnight-glass'
                    ? 'bg-[#081024] border-[#38bdf8] shadow-[0_0_20px_rgba(56,189,248,0.22)] ring-2 ring-[#38bdf8] text-[#f1f5f9]'
                    : 'bg-white dark:bg-slate-900/60 hover:bg-slate-50 border-[#A78D78]/30 hover:border-[#38bdf8]/50'
                }`}
              >
                <div className="p-2.5 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-400/40 shrink-0">
                  <Moon className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-slate-900 dark:text-white">Midnight Cobalt Glass</span>
                    {selectedMode === 'midnight-glass' && (
                      <span className="px-1.5 py-0.2 rounded-md bg-[#38bdf8] text-[#040711] text-[9px] font-mono font-bold">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#355E58] dark:text-[#94a3b8] mt-1 leading-relaxed">
                    Deep midnight canvas (#040711), cobalt-emerald spotlight blur &amp; glowing cyan data surfaces.
                  </p>
                </div>
              </button>

              {/* Frosted Pearl Light Card */}
              <button
                type="button"
                onClick={() => handleSelectMode('frosted-light')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3.5 relative ${
                  selectedMode === 'frosted-light'
                    ? 'bg-[#eef2f6] border-[#053229] shadow-md ring-2 ring-[#053229] text-[#053229]'
                    : 'bg-white dark:bg-slate-900/60 hover:bg-[#FAF8F5] border-[#A78D78]/30 hover:border-[#A78D78]'
                }`}
              >
                <div className="p-2.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                  <Sun className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-slate-900 dark:text-white">Frosted Studio Pearl</span>
                    {selectedMode === 'frosted-light' && (
                      <span className="px-1.5 py-0.2 rounded-md bg-[#053229] text-[#E1D4C2] text-[9px] font-mono font-bold">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#355E58] dark:text-[#94a3b8] mt-1 leading-relaxed">
                    Warm architectural stone canvas, frosted white glass &amp; crisp tactile skeuomorphic depth.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Section 2: Studio Color Accent Themes */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider font-mono text-[#355E58] dark:text-[#72B0AB] flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5" />
                <span>2. Studio Color Accent Theme</span>
              </span>
              <span className="text-[11px] font-mono text-[#A78D78]">
                Palette: <strong>{currentThemeConfig.name}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(Object.keys(COLOR_THEMES_CONFIG) as ColorTheme[]).map((themeKey) => {
                const cfg = COLOR_THEMES_CONFIG[themeKey];
                const isSelected = selectedColor === themeKey;

                return (
                  <button
                    key={themeKey}
                    type="button"
                    onClick={() => handleSelectColor(themeKey)}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer relative flex flex-col justify-between gap-2.5 ${
                      isSelected
                        ? 'bg-[#FAF8F5] dark:bg-[#152320] border-[#053229] dark:border-[#72B0AB] ring-2 ring-[#053229] dark:ring-[#72B0AB] shadow-sm'
                        : 'bg-white dark:bg-[#121a18] border-[#A78D78]/25 hover:border-[#A78D78]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-2">
                        {/* Color Swatch Circle */}
                        <div
                          className="w-4 h-4 rounded-full border border-black/10 shadow-xs flex items-center justify-center text-white text-[9px]"
                          style={{ backgroundColor: cfg.primary }}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5" />}
                        </div>
                        <span className="font-bold text-xs text-[#053229] dark:text-[#E1D4C2]">
                          {cfg.name}
                        </span>
                      </div>

                      {/* Swatch Trio */}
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
                          className="w-3.5 h-3.5 rounded-full border border-white shadow-2xs"
                          style={{ backgroundColor: cfg.light }}
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC] leading-snug">
                      {cfg.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Live Interactive Preview Card */}
          <div className="space-y-2">
            <span className="text-[10px] font-mono uppercase font-bold text-[#A78D78] flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-[#72B0AB]" />
              <span>Real-Time Workspace Component Preview</span>
            </span>

            <div
              className={`p-4 rounded-2xl border transition-all duration-300 space-y-3 ${
                selectedMode === 'midnight-glass'
                  ? 'bg-[#040711] text-[#f1f5f9] border-[#38bdf8]/30'
                  : 'bg-[#eef2f6] text-[#053229] border-[#A78D78]/30'
              }`}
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
                    <span className="font-bold text-xs block">Studio Commission Preview</span>
                    <span className="text-[9px] font-mono text-[#A78D78] block">
                      Theme: {currentThemeConfig.name} &bull; Mode: {selectedMode.toUpperCase()}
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
                  Active Pipeline
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2 rounded-xl bg-white/70 dark:bg-black/30 border border-black/5 dark:border-white/10">
                  <span className="text-[9px] text-[#A78D78] block">Lead Architect</span>
                  <span className="font-bold text-xs">Ar. Anagh Kulkarni</span>
                </div>
                <div className="p-2 rounded-xl bg-white/70 dark:bg-black/30 border border-black/5 dark:border-white/10">
                  <span className="text-[9px] text-[#A78D78] block">Commission Status</span>
                  <span className="font-bold text-xs" style={{ color: currentThemeConfig.accent }}>
                    GFC Released &bull; 92%
                  </span>
                </div>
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
                  className="px-3 py-1 rounded-lg text-xs font-bold border transition-all"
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
        <div className="px-6 py-4 bg-[#FAF8F5] dark:bg-[#091513] border-t border-[#A78D78]/20 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-1.5 rounded-xl text-xs font-bold text-[#355E58] dark:text-[#BCDDDC] hover:text-[#053229] hover:bg-black/5 dark:hover:bg-white/5 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] dark:text-[#BCDDDC] hover:bg-white dark:hover:bg-black/20 transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleApplyAndSave}
              className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 text-[#72B0AB]" />
              <span>Apply &amp; Save Preferences</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
