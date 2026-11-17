'use client';

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';

interface PhotoLightboxModalProps {
  photos: string[];
  initialIndex?: number;
  title?: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function PhotoLightboxModal({
  photos,
  initialIndex = 0,
  title = 'Site Visual Evidence',
  isOpen,
  onClose,
}: PhotoLightboxModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  useEffect(() => {
    setCurrentIndex(Math.max(0, Math.min(initialIndex, Math.max(0, photos.length - 1))));
  }, [initialIndex, photos.length, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && photos.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % photos.length);
      }
      if (e.key === 'ArrowLeft' && photos.length > 1) {
        setCurrentIndex((prev) => (prev - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, photos.length, onClose]);

  if (!isOpen || photos.length === 0) return null;

  const currentUrl = photos[currentIndex] || photos[0];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-sm flex flex-col justify-between p-4 sm:p-6 animate-in fade-in duration-150"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between text-white max-w-6xl w-full mx-auto"
      >
        <div>
          <h3 className="text-sm font-bold">{title}</h3>
          <p className="text-[11px] font-mono text-zinc-400">
            Photo {currentIndex + 1} of {photos.length}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={currentUrl}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Original</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gallery"
            className="p-2 rounded-xl bg-white/10 hover:bg-rose-600 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Stage */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex-1 flex items-center justify-center max-w-6xl w-full mx-auto my-4 min-h-0"
      >
        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => setCurrentIndex((prev) => (prev - 1 + photos.length) % photos.length)}
            aria-label="Previous photo"
            className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/20 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <img
          src={currentUrl}
          alt={`${title} #${currentIndex + 1}`}
          className="max-h-[72vh] max-w-full object-contain rounded-2xl border border-white/15 shadow-2xl"
        />

        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => setCurrentIndex((prev) => (prev + 1) % photos.length)}
            aria-label="Next photo"
            className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/20 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Thumbnail Strip */}
      {photos.length > 1 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center justify-center gap-2 overflow-x-auto pb-1 max-w-4xl mx-auto w-full"
        >
          {photos.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              onClick={() => setCurrentIndex(idx)}
              className={`w-14 h-14 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                idx === currentIndex
                  ? 'border-[#72B0AB] scale-105 shadow-lg'
                  : 'border-white/20 opacity-60 hover:opacity-100'
              }`}
            >
              <img src={url} alt={`Thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

