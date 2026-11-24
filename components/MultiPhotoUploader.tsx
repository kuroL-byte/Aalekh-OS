'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SupabaseClient } from '@supabase/supabase-js';
import { Camera, ImagePlus, UploadCloud, X } from 'lucide-react';
import { compressImage } from '@/lib/compressImage';

interface MultiPhotoUploaderProps {
  files: File[];
  onChange: (nextFiles: File[]) => void;
  disabled?: boolean;
  label?: string;
  helperText?: string;
  theme?: 'light' | 'dark';
  maxFiles?: number;
}

/**
 * Concurrently uploads multiple selected image files via Promise.all to the public `site-logs` bucket
 * and returns their public URLs for storage in `photo_urls` (`TEXT[]`).
 */
export async function uploadMultipleSitePhotos(
  supabase: SupabaseClient,
  projectId: string,
  files: File[],
  folder = 'dsr'
): Promise<string[]> {
  if (!files || files.length === 0) return [];
  const batchStamp = Date.now();

  const uploadedUrls = await Promise.all(
    files.map(async (rawFile, index) => {
      const file = await compressImage(rawFile);
      const sanitized = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const filePath = `${folder}/${projectId}/${batchStamp}_${index}_${sanitized}`;
      const { error: uploadErr } = await supabase.storage.from('site-logs').upload(filePath, file, {
        cacheControl: '3600',
        upsert: true,
      });
      if (uploadErr) {
        throw new Error(`Photo "${file.name}" upload failed: ${uploadErr.message}`);
      }
      const { data: pubData } = supabase.storage.from('site-logs').getPublicUrl(filePath);
      return pubData.publicUrl;
    })
  );

  return uploadedUrls.filter(Boolean);
}

export default function MultiPhotoUploader({
  files,
  onChange,
  disabled = false,
  label = 'Site Progress Photos',
  helperText = 'Drag & drop or select multiple photos at once (uploaded concurrently)',
  theme = 'light',
  maxFiles = 20,
}: MultiPhotoUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const previews = useMemo(() => {
    return files.map((file) => ({
      key: `${file.name}-${file.size}-${file.lastModified}`,
      file,
      url: URL.createObjectURL(file),
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
    }));
  }, [files]);

  useEffect(() => {
    return () => {
      previews.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, [previews]);

  const appendFiles = (incoming: FileList | File[] | null) => {
    if (!incoming || disabled) return;
    const imageFiles = Array.from(incoming).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const merged = [...files];
    imageFiles.forEach((f) => {
      const dup = merged.some(
        (existing) =>
          existing.name === f.name && existing.size === f.size && existing.lastModified === f.lastModified
      );
      if (!dup && merged.length < maxFiles) {
        merged.push(f);
      }
    });
    onChange(merged);
  };

  const removeAt = (idx: number) => {
    onChange(files.filter((_, i) => i !== idx));
  };

  const isDark = theme === 'dark';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label
          className={`text-[10px] font-mono uppercase font-bold tracking-wider flex items-center gap-1.5 ${
            isDark ? 'text-slate-300' : 'text-[#355E58]'
          }`}
        >
          <Camera className="w-3.5 h-3.5 text-[#72B0AB]" />
          <span>{label}</span>
        </label>
        {files.length > 0 && (
          <span
            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
              isDark
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'bg-[#053229]/10 text-[#053229]'
            }`}
          >
            {files.length} photo{files.length === 1 ? '' : 's'} queued
          </span>
        )}
      </div>

      {/* Drag & Drop + Multi-File Input */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          appendFiles(e.dataTransfer.files);
        }}
        onClick={() => !disabled && inputRef.current?.click()}
        className={`relative rounded-2xl border-2 border-dashed p-4 text-center transition-all cursor-pointer ${
          disabled ? 'opacity-50 cursor-not-allowed' : ''
        } ${
          isDragging
            ? isDark
              ? 'border-amber-400 bg-amber-500/10'
              : 'border-[#053229] bg-[#053229]/5'
            : isDark
            ? 'border-slate-700 bg-slate-950/70 hover:border-amber-500/60'
            : 'border-[#A78D78]/40 bg-[#FAF8F5] hover:border-[#053229]/50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          disabled={disabled}
          onChange={(e) => {
            appendFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <div className="flex flex-col items-center gap-1.5">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              isDark ? 'bg-amber-500/15 text-amber-400' : 'bg-[#053229] text-[#E1D4C2]'
            }`}
          >
            {isDragging ? <ImagePlus className="w-4 h-4" /> : <UploadCloud className="w-4 h-4" />}
          </div>
          <p className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-[#053229]'}`}>
            {isDragging ? 'Drop photos to attach' : 'Click to choose photos or drag & drop multiple images'}
          </p>
          <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-[#355E58]'}`}>{helperText}</p>
        </div>
      </div>

      {/* Client-Side Thumbnail Preview Grid with Remove (`X`) Button */}
      {previews.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 pt-1">
          {previews.map((item, idx) => (
            <div
              key={item.key}
              className={`group relative aspect-square rounded-xl overflow-hidden border ${
                isDark ? 'border-slate-700 bg-slate-950' : 'border-[#A78D78]/30 bg-white'
              }`}
            >
              <img
                src={item.url}
                alt={item.file.name}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeAt(idx);
                }}
                aria-label={`Remove ${item.file.name}`}
                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600/95 hover:bg-rose-700 text-white flex items-center justify-center shadow-md transition-transform hover:scale-105 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-2 py-1 text-[9px] font-mono text-white truncate">
                {item.sizeKb} KB · {item.file.name}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

