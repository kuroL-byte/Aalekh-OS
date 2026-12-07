'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, FileText, Loader2, Mic, Plus, Square, X } from 'lucide-react';

interface QuickSiteNoteFabProps {
  onQuickCameraCapture: (file: File) => Promise<void>;
  onQuickVoiceCapture: (file: File, transcript?: string) => Promise<void>;
  onQuickTextSubmit: (title: string, text: string) => Promise<void>;
}

interface FabSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } }> }) => void) | null;
  start: () => void;
  stop: () => void;
}

export default function QuickSiteNoteFab({
  onQuickCameraCapture,
  onQuickVoiceCapture,
  onQuickTextSubmit,
}: QuickSiteNoteFabProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [textSheetOpen, setTextSheetOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBody, setQuickBody] = useState('');
  const [busy, setBusy] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const speechRef = useRef<FabSpeechRecognition | null>(null);
  const transcriptRef = useRef<string>('');

  useEffect(() => {
    return () => {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const handleCameraChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMenuOpen(false);
    setBusy(true);
    try {
      await onQuickCameraCapture(file);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVoice = async () => {
    if (isRecording) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      transcriptRef.current = '';
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        try {
          speechRef.current?.stop();
        } catch {
          // ignore
        }
        speechRef.current = null;
        const finalType = recorder.mimeType || 'audio/webm';
        const ext = finalType.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(chunksRef.current, { type: finalType });
        const capturedTranscript = transcriptRef.current.trim();
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setIsRecording(false);
        setSeconds(0);
        setMenuOpen(false);

        if (blob.size > 0) {
          setBusy(true);
          try {
            const file = new File([blob], `site-voice-${Date.now()}.${ext}`, {
              type: finalType,
            });
            await onQuickVoiceCapture(file, capturedTranscript);
          } finally {
            setBusy(false);
          }
        }
      };

      const win = window as unknown as {
        SpeechRecognition?: new () => FabSpeechRecognition;
        webkitSpeechRecognition?: new () => FabSpeechRecognition;
      };
      const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechCtor) {
        try {
          const rec = new SpeechCtor();
          rec.continuous = true;
          rec.interimResults = false;
          rec.lang = navigator.language || 'en-IN';
          rec.onresult = (ev) => {
            for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
              const t = ev.results[i]?.[0]?.transcript;
              if (t && ev.results[i].isFinal) {
                transcriptRef.current = `${transcriptRef.current} ${t}`.trim();
              }
            }
          };
          speechRef.current = rec;
          rec.start();
        } catch {
          // speech fallback optional
        }
      }

      recorderRef.current = recorder;
      recorder.start(500);
      setIsRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setIsRecording(false);
    }
  };

  const handleSubmitQuickText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() && !quickBody.trim()) return;
    setBusy(true);
    try {
      await onQuickTextSubmit(
        quickTitle.trim() || 'Quick Site Note',
        quickBody.trim()
      );
      setQuickTitle('');
      setQuickBody('');
      setTextSheetOpen(false);
      setMenuOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="md:hidden">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleCameraChange}
        className="hidden"
      />

      {/* Action Menu Pill Stack */}
      {menuOpen && (
        <div className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            disabled={busy}
            className="min-h-[44px] px-4 py-2 rounded-[8px] border border-[#D8E4F0] bg-[#FFFFFF] dark:bg-[#102236] dark:border-[#1E3A5F] text-[#0F2742] dark:text-[#E6EFEC] text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4 text-[#E0A030]" />
            <span>Camera</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleVoice()}
            disabled={busy}
            className={`min-h-[44px] px-4 py-2 rounded-[8px] border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
              isRecording
                ? 'bg-[#D64545] border-[#D64545] text-white'
                : 'border-[#D8E4F0] bg-[#FFFFFF] dark:bg-[#102236] dark:border-[#1E3A5F] text-[#0F2742] dark:text-[#E6EFEC]'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop Voice ({seconds}s)</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 text-[#3B82C4]" />
                <span>Voice</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTextSheetOpen(true)}
            disabled={busy}
            className="min-h-[44px] px-4 py-2 rounded-[8px] border border-[#D8E4F0] bg-[#FFFFFF] dark:bg-[#102236] dark:border-[#1E3A5F] text-[#0F2742] dark:text-[#E6EFEC] text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#3B82C4]" />
            <span>Text</span>
          </button>
        </div>
      )}

      {/* Floating + Quick Site Note Button */}
      <button
        type="button"
        onClick={() => setMenuOpen((p) => !p)}
        disabled={busy}
        className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 min-h-[48px] px-4 py-2.5 rounded-full bg-[#3B82C4] hover:bg-[#2E6DA4] text-white border border-[#3B82C4]/50 font-semibold text-xs flex items-center gap-2 cursor-pointer"
        aria-label="Quick Site Note"
      >
        {busy ? (
          <Loader2 className="w-4 h-4 animate-spin text-[#3B82C4]" />
        ) : menuOpen ? (
          <X className="w-4 h-4" />
        ) : (
          <Plus className="w-4 h-4 text-[#BAE6FD]" />
        )}
        <span>Quick Site Note</span>
      </button>

      {/* Quick Text Note Bottom Sheet */}
      {textSheetOpen && (
        <div
          onClick={() => setTextSheetOpen(false)}
          className="fixed inset-0 z-50 bg-black/45 flex items-end"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitQuickText}
            className="w-full rounded-t-[16px] border-t border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#0F2742] dark:text-[#E6EFEC]">
                Quick Site Note
              </span>
              <button
                type="button"
                onClick={() => setTextSheetOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#476582]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Site title (e.g., Floor 2 Slab Check)"
              className="w-full px-3 py-2 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] text-base"
            />
            <textarea
              rows={4}
              value={quickBody}
              onChange={(e) => setQuickBody(e.target.value)}
              placeholder="Write site observations..."
              className="w-full px-3 py-2 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] text-base"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-[8px] bg-[#3B82C4] text-white font-semibold text-sm"
            >
              {busy ? 'Saving...' : 'Create Site Note'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
