'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  EditorContent,
  Extension,
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  useEditor,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList } from '@tiptap/extension-task-list';
import { TaskItem } from '@tiptap/extension-task-item';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { Image } from '@tiptap/extension-image';
import { Mention } from '@tiptap/extension-mention';
import { Placeholder } from '@tiptap/extension-placeholder';
import Suggestion, { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion';
import {
  AtSign,
  Bold,
  Check,
  CheckSquare,
  ChevronDown,
  FileText,
  Heading2,
  ImagePlus,
  Italic,
  List,
  Loader2,
  Maximize2,
  Mic,
  Palette,
  Sparkles,
  Square,
  Table as TableIcon,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { studioToast } from '@/lib/toast';
import {
  NOTE_COLORS,
  NOTE_COLOR_CONFIG,
  type NoteColorKey,
  type StudioStaffOption,
  type TipTapNode,
} from '@/lib/notes/types';

interface NoteTipTapEditorProps {
  noteId: string;
  initialContent: TipTapNode;
  staff: StudioStaffOption[];
  noteColor?: NoteColorKey;
  onChangeColor?: (color: NoteColorKey) => void;
  onContentChange: (doc: TipTapNode) => void;
  onContentCommit?: (doc: TipTapNode) => void;
  onUploadFile: (file: File, kind: 'photo' | 'voice' | 'file') => Promise<string | null>;
  onGetAuthHeaders?: (withJson?: boolean) => Promise<Record<string, string>>;
  onGetHtml?: (getter: () => string) => void;
}

interface SlashCommandItem {
  id: 'checklist' | 'table' | 'photo' | 'voice' | 'mention';
  label: string;
  description: string;
  shortcut: string;
}

interface StudioBridgeStorage {
  staff: StudioStaffOption[];
  onPhoto: () => void;
  onVoice: () => void;
  onContentChange: (doc: TipTapNode) => void;
  onContentCommit?: (doc: TipTapNode) => void;
  onGetAuthHeaders?: (withJson?: boolean) => Promise<Record<string, string>>;
  onPreviewImage?: (src: string, alt: string) => void;
}

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0?: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function formatDurationMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getBridge(ed: Editor): StudioBridgeStorage {
  const storageObj = ed.storage as unknown as Record<string, StudioBridgeStorage | undefined>;
  if (!storageObj.studioBridge) {
    storageObj.studioBridge = {
      staff: [],
      onPhoto: () => {},
      onVoice: () => {},
      onContentChange: () => {},
    };
  }
  return storageObj.studioBridge;
}

const SLASH_ITEMS: SlashCommandItem[] = [
  {
    id: 'checklist',
    label: 'Checklist',
    description: 'Action items synced with Context Panel & Tasks',
    shortcut: '/checklist',
  },
  {
    id: 'table',
    label: 'Table',
    description: 'Insert 3x3 resizable BOQ / schedule table',
    shortcut: '/table',
  },
  {
    id: 'photo',
    label: 'Photo',
    description: 'Compress & upload site image with inline preview',
    shortcut: '/photo',
  },
  {
    id: 'voice',
    label: 'Voice Memo + Transcribe',
    description: 'Record audio note with live speech transcription',
    shortcut: '/voice',
  },
  {
    id: 'mention',
    label: 'Mention Staff',
    description: 'Tag studio teammate with @',
    shortcut: '/mention',
  },
];

// Built-in TipTap storage bridge connecting reactive React callbacks cleanly outside render
const StudioBridgeExtension = Extension.create({
  name: 'studioBridge',
  addStorage(): StudioBridgeStorage {
    return {
      staff: [],
      onPhoto: () => {},
      onVoice: () => {},
      onContentChange: () => {},
    };
  },
});

// React NodeView for uploaded Photo previews inside the note
function ImageAttachmentNodeView({ node, deleteNode, selected, editor }: NodeViewProps) {
  const src = String(node.attrs.src || '');
  const alt = String(node.attrs.alt || 'Uploaded photo');
  const [loadedSrc, setLoadedSrc] = useState<string>('');
  const [errorSrc, setErrorSrc] = useState<string>('');

  const status: 'loading' | 'loaded' | 'error' = !src
    ? 'error'
    : errorSrc === src
    ? 'error'
    : loadedSrc === src
    ? 'loaded'
    : 'loading';

  const handleOpenPreview = () => {
    if (!src) return;
    getBridge(editor).onPreviewImage?.(src, alt);
  };

  return (
    <NodeViewWrapper
      as="figure"
      className={`my-3 rounded-[10px] border overflow-hidden bg-[#F2F7FC] dark:bg-[#0B1726] transition-all select-none ${
        selected
          ? 'border-[#3B82C4] ring-2 ring-[#3B82C4]/30'
          : 'border-[#D8E4F0] dark:border-[#1E3A5F]'
      }`}
      contentEditable={false}
    >
      <div className="relative flex items-center justify-center bg-black/5 dark:bg-black/25 min-h-[120px] max-h-[420px]">
        {status === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs font-mono text-[#476582]">
            <Loader2 className="w-4 h-4 animate-spin text-[#3B82C4]" />
            <span>Loading photo preview...</span>
          </div>
        )}

        {status === 'error' ? (
          <div className="py-8 px-4 text-center space-y-1.5">
            <ImagePlus className="w-6 h-6 mx-auto text-[#476582] opacity-70" />
            <div className="text-xs font-medium text-[#0F2742] dark:text-[#E6EFEC]">{alt}</div>
            <div className="text-[11px] text-[#D64545]">
              Preview unavailable — try re-uploading this image.
            </div>
          </div>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={src}
            alt={alt}
            onLoad={() => setLoadedSrc(src)}
            onError={() => setErrorSrc(src)}
            onClick={handleOpenPreview}
            className={`max-h-[420px] w-auto max-w-full object-contain cursor-zoom-in transition-opacity ${
              status === 'loaded' ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
      </div>

      <figcaption className="px-3 py-1.5 border-t border-[#D8E4F0] dark:border-[#1E3A5F] bg-white/80 dark:bg-[#102236]/90 flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate font-medium text-[#476582]">{alt}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {src && (
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleOpenPreview}
              className="px-2 py-0.5 rounded-[5px] border border-[#D8E4F0] dark:border-[#1E3A5F] hover:border-[#3B82C4] text-[#1E4E79] dark:text-[#60A5FA] font-medium flex items-center gap-1 cursor-pointer"
              title="Open full-size preview"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => deleteNode()}
            className="p-1 rounded-[5px] text-[#476582] hover:text-[#D64545] cursor-pointer"
            title="Remove photo"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </figcaption>
    </NodeViewWrapper>
  );
}

const StudioImageExtension = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageAttachmentNodeView);
  },
});

// React NodeView for Voice Memos with reliable audio playback + transcription
function AudioAttachmentNodeView({
  node,
  updateAttributes,
  deleteNode,
  editor,
  getPos,
  selected,
}: NodeViewProps) {
  const src = String(node.attrs.src || '');
  const title = String(node.attrs.title || 'Voice Memo');
  const transcript = String(node.attrs.transcript || '');
  const durationSeconds = Number(node.attrs.durationSeconds || 0);

  const [errorAudioSrc, setErrorAudioSrc] = useState<string>('');
  const [transcribing, setTranscribing] = useState(false);
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [draftTranscript, setDraftTranscript] = useState(transcript);
  const [transcribeNotice, setTranscribeNotice] = useState<string | null>(null);

  const audioError = Boolean(src) && errorAudioSrc === src;

  const commitDocSoon = () => {
    const bridge = getBridge(editor);
    window.setTimeout(() => {
      if (!editor.isDestroyed) {
        bridge.onContentCommit?.(editor.getJSON() as TipTapNode);
      }
    }, 30);
  };

  const handleSaveTranscript = () => {
    const cleaned = draftTranscript.trim();
    updateAttributes({ transcript: cleaned });
    setEditingTranscript(false);
    setTranscribeNotice(null);
    commitDocSoon();
  };

  const handleInsertIntoNote = () => {
    const textToInsert = (transcript || draftTranscript).trim();
    if (!textToInsert) return;
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    const insertAt = typeof pos === 'number' ? pos + node.nodeSize : editor.state.doc.content.size;
    editor
      .chain()
      .focus()
      .insertContentAt(insertAt, {
        type: 'paragraph',
        content: [{ type: 'text', text: textToInsert }],
      })
      .run();
    commitDocSoon();
    studioToast.success('Inserted', 'Added transcript text to the note.');
  };

  const handleRequestTranscribe = async () => {
    if (!src) return;
    setTranscribing(true);
    setTranscribeNotice(null);
    try {
      const getAuth = getBridge(editor).onGetAuthHeaders;
      const headers = getAuth ? await getAuth(true) : { 'Content-Type': 'application/json' };
      const res = await fetch('/api/notes/transcribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ audioUrl: src }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        transcript?: string;
        code?: string;
        error?: string;
      };
      if (json.success && json.transcript) {
        updateAttributes({ transcript: json.transcript });
        setDraftTranscript(json.transcript);
        commitDocSoon();
        studioToast.success('Transcribed', 'Voice memo transcript saved.');
        return;
      }
      if (json.code === 'NO_SERVER_TRANSCRIBER') {
        setTranscribeNotice(
          'Offline file transcription needs OPENAI_API_KEY or GEMINI_API_KEY on server. Use "Voice + Transcribe" when recording, or type/edit below:'
        );
        setDraftTranscript(transcript);
        setEditingTranscript(true);
        return;
      }
      setTranscribeNotice(json.error || 'Could not transcribe voice memo.');
    } catch (err: unknown) {
      setTranscribeNotice(err instanceof Error ? err.message : 'Transcription request failed.');
    } finally {
      setTranscribing(false);
    }
  };

  return (
    <NodeViewWrapper
      as="div"
      data-audio-attachment="true"
      contentEditable={false}
      onMouseDown={(e: React.MouseEvent) => e.stopPropagation()}
      className={`my-3 p-3 rounded-[10px] border bg-[#F2F7FC] dark:bg-[#0B1726] flex flex-col gap-2.5 select-none ${
        selected
          ? 'border-[#3B82C4] ring-2 ring-[#3B82C4]/30'
          : 'border-[#D8E4F0] dark:border-[#1E3A5F]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-full bg-[#3B82C4]/15 text-[#1E4E79] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <Volume2 className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-mono font-semibold text-[#1E4E79] dark:text-[#60A5FA] truncate">
            {title}
          </span>
          {durationSeconds > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#102236] border border-[#D8E4F0] dark:border-[#1E3A5F] font-mono text-[10px] text-[#476582]">
              {formatDurationMMSS(durationSeconds)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={transcribing}
            onClick={() => void handleRequestTranscribe()}
            className="px-2 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] hover:border-[#3B82C4] text-[11px] font-semibold text-[#1E4E79] dark:text-[#60A5FA] flex items-center gap-1 cursor-pointer disabled:opacity-50"
            title="Transcribe voice memo"
          >
            {transcribing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Sparkles className="w-3 h-3 text-[#3B82C4]" />
            )}
            <span>{transcript ? 'Re-transcribe' : 'Transcribe'}</span>
          </button>

          {!editingTranscript && (
            <button
              type="button"
              onClick={() => {
                setDraftTranscript(transcript);
                setEditingTranscript(true);
              }}
              className="px-2 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] hover:border-[#3B82C4] text-[11px] font-medium text-[#476582] hover:text-[#0F2742] dark:hover:text-[#E6EFEC] cursor-pointer"
            >
              {transcript ? 'Edit Text' : '+ Add Transcript'}
            </button>
          )}

          <button
            type="button"
            onClick={() => deleteNode()}
            className="p-1 rounded-[6px] text-[#476582] hover:text-[#D64545] cursor-pointer"
            title="Remove voice memo"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {src ? (
        <audio
          controls
          preload="metadata"
          src={src}
          onError={() => setErrorAudioSrc(src)}
          onLoadedMetadata={() => {
            if (errorAudioSrc === src) setErrorAudioSrc('');
          }}
          className="w-full h-9"
        />
      ) : (
        <div className="text-[11px] text-[#D64545]">Audio URL missing.</div>
      )}

      {audioError && (
        <div className="text-[11px] text-[#D64545] bg-[#D64545]/10 px-2.5 py-1.5 rounded-[6px]">
          Unable to load this recording right now. Refresh the note or re-record if the upload didn&apos;t finish.
        </div>
      )}

      {transcribeNotice && (
        <div className="text-[11px] text-[#1E4E79] dark:text-[#BAE6FD] bg-[#3B82C4]/10 border border-[#3B82C4]/25 px-2.5 py-1.5 rounded-[6px]">
          {transcribeNotice}
        </div>
      )}

      {editingTranscript ? (
        <div className="space-y-1.5 pt-1">
          <textarea
            rows={3}
            value={draftTranscript}
            onChange={(e) => setDraftTranscript(e.target.value)}
            placeholder="Type or paste voice memo transcript..."
            className="w-full px-2.5 py-1.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] text-xs text-[#0F2742] dark:text-[#E6EFEC] focus:outline-none focus:border-[#3B82C4]"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDraftTranscript(transcript);
                setEditingTranscript(false);
                setTranscribeNotice(null);
              }}
              className="px-2.5 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] text-[11px] text-[#476582] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveTranscript}
              className="px-2.5 py-1 rounded-[6px] bg-[#3B82C4] text-white text-[11px] font-semibold cursor-pointer"
            >
              Save Transcript
            </button>
          </div>
        </div>
      ) : transcript ? (
        <div className="rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#3B82C4] font-semibold">
              Transcript
            </span>
            <button
              type="button"
              onClick={handleInsertIntoNote}
              className="text-[11px] font-semibold text-[#1E4E79] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              Insert into note text
            </button>
          </div>
          <p className="text-xs text-[#0F2742] dark:text-[#E6EFEC] whitespace-pre-wrap leading-relaxed">
            {transcript}
          </p>
        </div>
      ) : null}
    </NodeViewWrapper>
  );
}

// Custom TipTap block node rendering an interactive Voice Memo player + transcript card
const AudioAttachmentExtension = Node.create({
  name: 'audioAttachment',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      src: { default: '' },
      title: { default: 'Voice Memo' },
      transcript: { default: '' },
      durationSeconds: { default: 0 },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-audio-attachment]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-audio-attachment': 'true',
        class:
          'my-2 p-2.5 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] flex flex-col gap-1.5',
      }),
      [
        'div',
        { class: 'text-[11px] font-mono font-semibold text-[#1E4E79] dark:text-[#60A5FA]' },
        String(HTMLAttributes.title || 'Voice Memo'),
      ],
      ['audio', { controls: 'true', src: String(HTMLAttributes.src || ''), class: 'w-full h-9' }],
      ...(HTMLAttributes.transcript
        ? [['p', { class: 'text-xs' }, String(HTMLAttributes.transcript)]]
        : []),
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(AudioAttachmentNodeView);
  },
});

export default function NoteTipTapEditor({
  noteId,
  initialContent,
  staff,
  noteColor = 'default',
  onChangeColor,
  onContentChange,
  onContentCommit,
  onUploadFile,
  onGetAuthHeaders,
  onGetHtml,
}: NoteTipTapEditorProps) {
  const { isDarkMode } = useTheme();
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [colorMenuPos, setColorMenuPos] = useState<{ top: number; left: number } | null>(null);
  const colorButtonRef = useRef<HTMLButtonElement | null>(null);
  const colorMenuRef = useRef<HTMLDivElement | null>(null);

  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [voiceMenuPos, setVoiceMenuPos] = useState<{ top: number; left: number } | null>(null);
  const voiceButtonRef = useRef<HTMLButtonElement | null>(null);
  const voiceMenuRef = useRef<HTMLDivElement | null>(null);

  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    if (!colorMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as globalThis.Node;
      if (
        colorMenuRef.current?.contains(target) ||
        colorButtonRef.current?.contains(target)
      ) {
        return;
      }
      setColorMenuOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setColorMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [colorMenuOpen]);

  useEffect(() => {
    if (!voiceMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as globalThis.Node;
      if (
        voiceMenuRef.current?.contains(target) ||
        voiceButtonRef.current?.contains(target)
      ) {
        return;
      }
      setVoiceMenuOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVoiceMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [voiceMenuOpen]);

  const activeColorCfg = NOTE_COLOR_CONFIG[noteColor] || NOTE_COLOR_CONFIG.default;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Voice recording & live transcription state
  const [isRecording, setIsRecording] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [transcribeEnabled, setTranscribeEnabled] = useState(true);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const cancelRecordingRef = useRef(false);
  const finalTranscriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const recordingSecondsRef = useRef(0);
  const activeEditorRef = useRef<Editor | null>(null);

  // Slash Menu popup state
  const [slashState, setSlashState] = useState<{
    open: boolean;
    query: string;
    rect: DOMRect | null;
    selectedIndex: number;
    command: ((item: SlashCommandItem) => void) | null;
  }>({ open: false, query: '', rect: null, selectedIndex: 0, command: null });

  // Mention Menu popup state
  const [mentionState, setMentionState] = useState<{
    open: boolean;
    items: StudioStaffOption[];
    rect: DOMRect | null;
    selectedIndex: number;
    command: ((attrs: { id: string; label: string }) => void) | null;
  }>({ open: false, items: [], rect: null, selectedIndex: 0, command: null });

  const filteredSlashItems = useMemo(() => {
    const q = slashState.query.trim().toLowerCase();
    if (!q) return SLASH_ITEMS;
    return SLASH_ITEMS.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.id.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q)
    );
  }, [slashState.query]);

  const stopSpeechRecognition = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null;
        speechRecRef.current.stop();
      } catch {
        // ignore already stopped
      }
      speechRecRef.current = null;
    }
  }, []);

  const startSpeechRecognition = useCallback((dictateOnly = false) => {
    const SpeechRecCtor = getSpeechRecognitionCtor();
    if (!SpeechRecCtor) {
      if (dictateOnly) {
        studioToast.error(
          'Live Transcription Unsupported',
          'Your browser does not support Web Speech recognition. Use Chrome or Edge for live speech-to-text.'
        );
      }
      return false;
    }

    stopSpeechRecognition();
    try {
      const rec = new SpeechRecCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-IN';
      rec.onresult = (ev) => {
        let addedFinal = '';
        let nextInterim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const result = ev.results[i];
          const text = String(result?.[0]?.transcript || '');
          if (!text) continue;
          if (result.isFinal) {
            addedFinal += `${text} `;
          } else {
            nextInterim += text;
          }
        }
        if (addedFinal) {
          finalTranscriptRef.current = `${finalTranscriptRef.current} ${addedFinal}`.replace(
            /\s+/g,
            ' '
          ).trim();
          setFinalTranscript(finalTranscriptRef.current);
        }
        interimTranscriptRef.current = nextInterim.trim();
        setInterimTranscript(interimTranscriptRef.current);
      };
      rec.onerror = () => {
        // Non-fatal; audio recording continues cleanly even if speech recognition pauses
      };
      rec.onend = () => {
        // Auto-restart while recording/dictating if still active
        if (speechRecRef.current === rec) {
          try {
            rec.start();
          } catch {
            speechRecRef.current = null;
          }
        }
      };
      speechRecRef.current = rec;
      rec.start();
      return true;
    } catch {
      return false;
    }
  }, [stopSpeechRecognition]);

  const startVoiceRecording = useCallback(
    async (withTranscription: boolean) => {
      if (isRecording || isDictating) return;
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        studioToast.error(
          'Microphone Unavailable',
          'Browser microphone recording requires HTTPS or localhost permission.'
        );
        return;
      }

      cancelRecordingRef.current = false;
      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      recordingSecondsRef.current = 0;
      setFinalTranscript('');
      setInterimTranscript('');
      setTranscribeEnabled(withTranscription);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        recordedChunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          stopSpeechRecognition();
          const finalType = recorder.mimeType || 'audio/webm';
          const ext = finalType.includes('mp4') ? 'm4a' : 'webm';
          const blob = new Blob(recordedChunksRef.current, { type: finalType });
          const capturedSeconds = recordingSecondsRef.current;
          const capturedTranscript = [
            finalTranscriptRef.current,
            interimTranscriptRef.current,
          ]
            .filter(Boolean)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();

          mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
          if (recordingTimerRef.current) {
            window.clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = null;
          }
          setIsRecording(false);
          setRecordingSeconds(0);

          if (cancelRecordingRef.current) {
            cancelRecordingRef.current = false;
            return;
          }

          if (blob.size > 0) {
            setUploadingMedia(true);
            try {
              const file = new File([blob], `voice-memo-${Date.now()}.${ext}`, {
                type: finalType,
              });
              const url = await onUploadFile(file, 'voice');
              if (url && activeEditorRef.current && !activeEditorRef.current.isDestroyed) {
                const ed = activeEditorRef.current;
                ed.chain()
                  .focus()
                  .insertContent([
                    {
                      type: 'audioAttachment',
                      attrs: {
                        src: url,
                        title: `Voice Memo · ${new Date().toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`,
                        transcript: capturedTranscript,
                        durationSeconds: capturedSeconds,
                      },
                    },
                    { type: 'paragraph' },
                  ])
                  .run();
                getBridge(ed).onContentCommit?.(ed.getJSON() as TipTapNode);
                studioToast.success(
                  'Voice Memo Saved',
                  capturedTranscript
                    ? 'Audio recording and transcript saved to note.'
                    : 'Audio recording saved to note.'
                );
              }
            } finally {
              setUploadingMedia(false);
            }
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start(500);
        setIsRecording(true);
        setRecordingSeconds(0);
        recordingTimerRef.current = window.setInterval(() => {
          recordingSecondsRef.current += 1;
          setRecordingSeconds(recordingSecondsRef.current);
        }, 1000);

        if (withTranscription) {
          startSpeechRecognition(false);
        }
      } catch (err: unknown) {
        setIsRecording(false);
        studioToast.error(
          'Microphone Access Denied',
          err instanceof Error ? err.message : 'Please allow microphone access in your browser.'
        );
      }
    },
    [isRecording, isDictating, onUploadFile, startSpeechRecognition, stopSpeechRecognition]
  );

  const stopVoiceRecording = (cancel = false) => {
    cancelRecordingRef.current = cancel;
    stopSpeechRecognition();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else if (cancel) {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const startDictationOnly = useCallback(() => {
    if (isRecording || isDictating) return;
    finalTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    setFinalTranscript('');
    setInterimTranscript('');
    const started = startSpeechRecognition(true);
    if (started) {
      setIsDictating(true);
    }
  }, [isRecording, isDictating, startSpeechRecognition]);

  const stopDictationOnly = (insertText: boolean) => {
    stopSpeechRecognition();
    const captured = [finalTranscriptRef.current, interimTranscriptRef.current]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    setIsDictating(false);
    setFinalTranscript('');
    setInterimTranscript('');

    if (insertText && captured && activeEditorRef.current && !activeEditorRef.current.isDestroyed) {
      const ed = activeEditorRef.current;
      ed.chain().focus().insertContent(captured).run();
      getBridge(ed).onContentCommit?.(ed.getJSON() as TipTapNode);
    }
  };

  useEffect(() => {
    return () => {
      stopSpeechRecognition();
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
    };
  }, [stopSpeechRecognition]);

  const slashExtension = useMemo(
    () =>
      Extension.create({
        name: 'slashCommands',
        addProseMirrorPlugins() {
          return [
            Suggestion<SlashCommandItem>({
              editor: this.editor,
              char: '/',
              startOfLine: false,
              items: ({ query }: { query: string }) => {
                const q = query.trim().toLowerCase();
                if (!q) return SLASH_ITEMS;
                return SLASH_ITEMS.filter(
                  (i) =>
                    i.label.toLowerCase().includes(q) ||
                    i.id.toLowerCase().includes(q)
                );
              },
              command: ({ editor: ed, range, props: item }) => {
                ed.chain().focus().deleteRange(range).run();
                if (item.id === 'checklist') {
                  ed.chain().focus().toggleTaskList().run();
                } else if (item.id === 'table') {
                  ed.chain()
                    .focus()
                    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                    .run();
                } else if (item.id === 'photo') {
                  getBridge(ed).onPhoto();
                } else if (item.id === 'voice') {
                  getBridge(ed).onVoice();
                } else if (item.id === 'mention') {
                  ed.chain().focus().insertContent('@').run();
                }
              },
              render: () => ({
                onStart: (props: SuggestionProps<SlashCommandItem>) => {
                  setSlashState({
                    open: true,
                    query: props.query || '',
                    rect: props.clientRect ? props.clientRect() : null,
                    selectedIndex: 0,
                    command: (item) => props.command(item),
                  });
                },
                onUpdate: (props: SuggestionProps<SlashCommandItem>) => {
                  setSlashState((prev) => ({
                    ...prev,
                    open: true,
                    query: props.query || '',
                    rect: props.clientRect ? props.clientRect() : null,
                    command: (item) => props.command(item),
                  }));
                },
                onKeyDown: (props: SuggestionKeyDownProps) => {
                  if (props.event.key === 'Escape') {
                    setSlashState((prev) => ({ ...prev, open: false }));
                    return true;
                  }
                  if (props.event.key === 'ArrowDown') {
                    setSlashState((prev) => ({
                      ...prev,
                      selectedIndex: (prev.selectedIndex + 1) % SLASH_ITEMS.length,
                    }));
                    return true;
                  }
                  if (props.event.key === 'ArrowUp') {
                    setSlashState((prev) => ({
                      ...prev,
                      selectedIndex:
                        (prev.selectedIndex - 1 + SLASH_ITEMS.length) % SLASH_ITEMS.length,
                    }));
                    return true;
                  }
                  return false;
                },
                onExit: () => {
                  setSlashState((prev) => ({ ...prev, open: false }));
                },
              }),
            }),
          ];
        },
      }),
    []
  );

  const mentionExtension = useMemo(
    () =>
      Mention.configure({
        HTMLAttributes: {
          class:
            'px-1.5 py-0.5 rounded-[6px] bg-[#3B82C4]/15 text-[#1E4E79] dark:text-[#60A5FA] font-semibold text-xs',
        },
        suggestion: {
          items: ({ query, editor: ed }: { query: string; editor: Editor }) => {
            const q = query.trim().toLowerCase();
            return getBridge(ed).staff
              .filter(
                (s) =>
                  !q ||
                  s.full_name.toLowerCase().includes(q) ||
                  s.department.toLowerCase().includes(q)
              )
              .slice(0, 8);
          },
          render: () => ({
            onStart: (props: SuggestionProps<StudioStaffOption>) => {
              setMentionState({
                open: true,
                items: props.items,
                rect: props.clientRect ? props.clientRect() : null,
                selectedIndex: 0,
                command: (attrs) => props.command(attrs),
              });
            },
            onUpdate: (props: SuggestionProps<StudioStaffOption>) => {
              setMentionState((prev) => ({
                ...prev,
                open: true,
                items: props.items,
                rect: props.clientRect ? props.clientRect() : null,
                command: (attrs) => props.command(attrs),
              }));
            },
            onKeyDown: (props: SuggestionKeyDownProps) => {
              if (props.event.key === 'Escape') {
                setMentionState((prev) => ({ ...prev, open: false }));
                return true;
              }
              return false;
            },
            onExit: () => {
              setMentionState((prev) => ({ ...prev, open: false }));
            },
          }),
        },
      }),
    []
  );

  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions: [
        StudioBridgeExtension,
        StarterKit,
        TaskList,
        TaskItem.configure({ nested: true }),
        Table.configure({ resizable: true }),
        TableRow,
        TableHeader,
        TableCell,
        StudioImageExtension.configure({
          HTMLAttributes: {
            class:
              'rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] max-w-full my-2',
          },
        }),
        AudioAttachmentExtension,
        mentionExtension,
        slashExtension,
        Placeholder.configure({
          placeholder:
            "Type '/' for /checklist, /table, /photo, /voice or '@' to mention staff...",
        }),
      ],
      content: initialContent,
      editorProps: {
        attributes: {
          class:
            'tiptap-studio-prose focus:outline-none min-h-[340px] px-4 sm:px-6 py-4 text-sm text-[#0F2742] dark:text-[#E6EFEC]',
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (ed.isDestroyed) return;
        getBridge(ed).onContentChange(ed.getJSON() as TipTapNode);
      },
    },
    [noteId]
  );

  // Sync incoming hydrated content (e.g. mobile quick capture photo/voice upload) if editor is still blank
  useEffect(() => {
    if (!editor || editor.isDestroyed || editor.isFocused) return;
    const incomingNodes = initialContent?.content || [];
    const hasMedia = incomingNodes.some(
      (n) => n.type === 'image' || n.type === 'audioAttachment'
    );
    if (hasMedia && editor.isEmpty) {
      editor.commands.setContent(initialContent, { emitUpdate: false });
    }
  }, [editor, initialContent]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    activeEditorRef.current = editor;
    const bridge = getBridge(editor);
    bridge.staff = staff;
    bridge.onContentChange = onContentChange;
    bridge.onContentCommit = onContentCommit;
    bridge.onGetAuthHeaders = onGetAuthHeaders;
    bridge.onPreviewImage = (src, alt) => setLightboxImage({ src, alt });
    bridge.onPhoto = () => fileInputRef.current?.click();
    bridge.onVoice = () => {
      void startVoiceRecording(true);
    };
    if (onGetHtml) {
      onGetHtml(() => editor.getHTML());
    }
  }, [
    editor,
    staff,
    onContentChange,
    onContentCommit,
    onGetAuthHeaders,
    startVoiceRecording,
    onGetHtml,
  ]);

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0 || !editor || editor.isDestroyed) return;
    setUploadingMedia(true);
    try {
      let insertedAny = false;
      for (const file of files) {
        const url = await onUploadFile(file, 'photo');
        if (url && !editor.isDestroyed) {
          editor
            .chain()
            .focus()
            .insertContent([
              { type: 'image', attrs: { src: url, alt: file.name } },
              { type: 'paragraph' },
            ])
            .run();
          insertedAny = true;
        }
      }
      if (insertedAny && !editor.isDestroyed) {
        getBridge(editor).onContentCommit?.(editor.getJSON() as TipTapNode);
        studioToast.success(
          files.length > 1 ? 'Photos Added' : 'Photo Added',
          'Uploaded and inserted preview into your note.'
        );
      }
    } finally {
      setUploadingMedia(false);
    }
  };

  if (!editor) {
    return (
      <div className="p-6 text-xs font-mono text-[#476582]">
        Initializing editor...
      </div>
    );
  }

  const liveTranscriptPreview = [finalTranscript, interimTranscript]
    .filter(Boolean)
    .join(' ')
    .trim();

  return (
    <div className="flex flex-col flex-1 min-h-0 relative">
      {/* Compact Keyboard-First Toolbar */}
      <div className="px-3 sm:px-5 py-1.5 border-b border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] flex items-center gap-1 overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`min-h-[38px] min-w-[38px] md:min-h-[30px] md:min-w-[30px] p-1.5 rounded-[6px] border cursor-pointer flex items-center justify-center ${
            editor.isActive('bold')
              ? 'bg-[#3B82C4] text-white border-[#3B82C4]'
              : 'border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236] hover:text-[#0F2742] dark:hover:text-[#E6EFEC]'
          }`}
          title="Bold"
        >
          <Bold className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`min-h-[38px] min-w-[38px] md:min-h-[30px] md:min-w-[30px] p-1.5 rounded-[6px] border cursor-pointer flex items-center justify-center ${
            editor.isActive('italic')
              ? 'bg-[#3B82C4] text-white border-[#3B82C4]'
              : 'border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236] hover:text-[#0F2742] dark:hover:text-[#E6EFEC]'
          }`}
          title="Italic"
        >
          <Italic className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={`min-h-[38px] min-w-[38px] md:min-h-[30px] md:min-w-[30px] p-1.5 rounded-[6px] border cursor-pointer flex items-center justify-center ${
            editor.isActive('heading', { level: 2 })
              ? 'bg-[#3B82C4] text-white border-[#3B82C4]'
              : 'border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236]'
          }`}
          title="Section Heading"
        >
          <Heading2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={`min-h-[38px] min-w-[38px] md:min-h-[30px] md:min-w-[30px] p-1.5 rounded-[6px] border cursor-pointer flex items-center justify-center ${
            editor.isActive('bulletList')
              ? 'bg-[#3B82C4] text-white border-[#3B82C4]'
              : 'border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236]'
          }`}
          title="Bullet List"
        >
          <List className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          className={`min-h-[38px] md:min-h-[30px] px-2 py-1 rounded-[6px] border text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 ${
            editor.isActive('taskList')
              ? 'bg-[#3B82C4] text-white border-[#3B82C4]'
              : 'border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236]'
          }`}
          title="/checklist"
        >
          <CheckSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Checklist</span>
        </button>

        <button
          type="button"
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
          className="min-h-[38px] md:min-h-[30px] px-2 py-1 rounded-[6px] border border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236] text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
          title="/table"
        >
          <TableIcon className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Table</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploadingMedia}
          className="min-h-[38px] md:min-h-[30px] px-2 py-1 rounded-[6px] border border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236] text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
          title="/photo"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Photo</span>
        </button>

        {/* Voice Note Dropdown (Audio Only, Voice + Transcribe, Dictate to Text) */}
        <div className="relative shrink-0">
          <button
            ref={voiceButtonRef}
            type="button"
            disabled={uploadingMedia}
            onClick={() => {
              if (isRecording) {
                stopVoiceRecording(false);
                return;
              }
              if (isDictating) {
                stopDictationOnly(true);
                return;
              }
              if (!voiceMenuOpen && voiceButtonRef.current) {
                const rect = voiceButtonRef.current.getBoundingClientRect();
                const boxWidth = 256;
                const clampedLeft =
                  typeof window !== 'undefined'
                    ? Math.min(window.innerWidth - boxWidth - 12, Math.max(12, rect.left))
                    : rect.left;
                const clampedTop =
                  typeof window !== 'undefined'
                    ? Math.min(window.innerHeight - 190, rect.bottom + 6)
                    : rect.bottom + 6;
                setVoiceMenuPos({ top: clampedTop, left: clampedLeft });
              }
              setVoiceMenuOpen((prev) => !prev);
            }}
            className={`min-h-[38px] md:min-h-[30px] px-2 py-1 rounded-[6px] border text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 ${
              isRecording || isDictating
                ? 'bg-[#D64545] text-white border-[#D64545]'
                : 'border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236]'
            }`}
            title="Voice Memo & Transcription Options"
          >
            {isRecording || isDictating ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Mic className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {isRecording
                ? `Stop (${recordingSeconds}s)`
                : isDictating
                ? 'Stop Dictation'
                : 'Voice'}
            </span>
            {!isRecording && !isDictating && <ChevronDown className="w-3 h-3 opacity-70" />}
          </button>

          {voiceMenuOpen &&
            voiceMenuPos &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={voiceMenuRef}
                style={{
                  position: 'fixed',
                  top: `${voiceMenuPos.top}px`,
                  left: `${voiceMenuPos.left}px`,
                }}
                className="z-[9995] w-[256px] rounded-2xl border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#0B1726] shadow-2xl p-1.5 space-y-1"
              >
                <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#476582]">
                  Voice &amp; Transcription
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setVoiceMenuOpen(false);
                    void startVoiceRecording(true);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-[#F2F7FC] dark:hover:bg-[#102236] flex items-start gap-2.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-[#3B82C4] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F2742] dark:text-[#E6EFEC]">
                      Voice Memo + Transcribe
                    </div>
                    <div className="text-[10px] text-[#476582]">
                      Save playable audio and live text transcript
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVoiceMenuOpen(false);
                    void startVoiceRecording(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-[#F2F7FC] dark:hover:bg-[#102236] flex items-start gap-2.5 cursor-pointer"
                >
                  <Mic className="w-4 h-4 text-[#1E4E79] dark:text-[#60A5FA] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F2742] dark:text-[#E6EFEC]">
                      Voice Memo Only
                    </div>
                    <div className="text-[10px] text-[#476582]">
                      Record and attach audio playback card
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVoiceMenuOpen(false);
                    startDictationOnly();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-[#F2F7FC] dark:hover:bg-[#102236] flex items-start gap-2.5 cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#C8A15A] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F2742] dark:text-[#E6EFEC]">
                      Dictate to Note Text
                    </div>
                    <div className="text-[10px] text-[#476582]">
                      Transcribe voice directly as typed text
                    </div>
                  </div>
                </button>
              </div>,
              document.body
            )}
        </div>

        <button
          type="button"
          onClick={() => editor.chain().focus().insertContent('@').run()}
          className="min-h-[38px] md:min-h-[30px] px-2 py-1 rounded-[6px] border border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236] text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
          title="@mention"
        >
          <AtSign className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Mention</span>
        </button>

        {onChangeColor && (
          <div className="relative shrink-0">
            <button
              ref={colorButtonRef}
              type="button"
              onClick={() => {
                if (!colorMenuOpen && colorButtonRef.current) {
                  const rect = colorButtonRef.current.getBoundingClientRect();
                  const boxWidth = 216;
                  const clampedLeft =
                    typeof window !== 'undefined'
                      ? Math.min(window.innerWidth - boxWidth - 12, Math.max(12, rect.left))
                      : rect.left;
                  const clampedTop =
                    typeof window !== 'undefined'
                      ? Math.min(window.innerHeight - 160, rect.bottom + 6)
                      : rect.bottom + 6;
                  setColorMenuPos({ top: clampedTop, left: clampedLeft });
                }
                setColorMenuOpen((prev) => !prev);
              }}
              className={`min-h-[38px] md:min-h-[30px] px-2 py-1 rounded-[6px] border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0 ${
                noteColor !== 'default'
                  ? 'border-[#3B82C4]/50 bg-[#3B82C4]/10 text-[#1E4E79] dark:text-[#BAE6FD]'
                  : 'border-transparent text-[#476582] hover:bg-white dark:hover:bg-[#102236]'
              }`}
              title="Note Background Color"
            >
              <Palette className="w-3.5 h-3.5 text-[#3B82C4]" />
              <span className="hidden sm:inline">Color</span>
              <span
                className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/25"
                style={{ backgroundColor: activeColorCfg.swatch }}
              />
            </button>

            {colorMenuOpen &&
              colorMenuPos &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={colorMenuRef}
                  style={{
                    position: 'fixed',
                    top: `${colorMenuPos.top}px`,
                    left: `${colorMenuPos.left}px`,
                  }}
                  className="z-[9995] w-[216px] rounded-2xl border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#0B1726] shadow-2xl p-3 animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#476582] mb-2 px-0.5">
                    Note Color
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {NOTE_COLORS.map((colorKey) => {
                      const cfg = NOTE_COLOR_CONFIG[colorKey];
                      const selected = noteColor === colorKey;
                      return (
                        <button
                          key={colorKey}
                          type="button"
                          onClick={() => {
                            onChangeColor(colorKey);
                            setColorMenuOpen(false);
                          }}
                          title={cfg.label}
                          aria-label={cfg.label}
                          className={`w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer transition-transform hover:scale-105 ${
                            selected
                              ? 'ring-2 ring-[#3B82C4] border-[#3B82C4]'
                              : 'border-black/15 dark:border-white/20'
                          }`}
                          style={{
                            backgroundColor: isDarkMode ? cfg.darkBg : cfg.swatch,
                          }}
                        >
                          {selected && (
                            <Check className="w-4 h-4 text-[#1E4E79] dark:text-white" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>,
                document.body
              )}
          </div>
        )}

        {uploadingMedia && (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-mono text-[#3B82C4] shrink-0">
            <Loader2 className="w-3 h-3 animate-spin" />
            Uploading...
          </span>
        )}
      </div>

      {/* Live Voice Recording / Dictation Strip */}
      {(isRecording || isDictating) && (
        <div className="px-4 sm:px-6 py-2.5 border-b border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#EDF6FD] dark:bg-[#102236] flex flex-col gap-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#D64545] animate-pulse" />
              <span className="text-xs font-semibold text-[#0F2742] dark:text-[#E6EFEC]">
                {isRecording
                  ? `Recording Voice Memo · ${formatDurationMMSS(recordingSeconds)}`
                  : 'Live Speech Dictation'}
              </span>

              {isRecording && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !transcribeEnabled;
                    setTranscribeEnabled(next);
                    if (next) {
                      startSpeechRecognition(false);
                    } else {
                      stopSpeechRecognition();
                    }
                  }}
                  className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                    transcribeEnabled
                      ? 'border-[#3B82C4] bg-[#3B82C4]/15 text-[#1E4E79] dark:text-[#BAE6FD]'
                      : 'border-[#D8E4F0] dark:border-[#1E3A5F] text-[#476582]'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Transcription: {transcribeEnabled ? 'ON' : 'OFF'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  isRecording ? stopVoiceRecording(true) : stopDictationOnly(false)
                }
                className="px-2.5 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#0B1726] text-[11px] font-medium text-[#476582] hover:text-[#D64545] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  isRecording ? stopVoiceRecording(false) : stopDictationOnly(true)
                }
                className="px-3 py-1 rounded-[6px] bg-[#3B82C4] hover:bg-[#2E6DA4] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>{isRecording ? 'Save Voice Note' : 'Insert Text'}</span>
              </button>
            </div>
          </div>

          {(transcribeEnabled || isDictating) && (
            <div className="rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white/90 dark:bg-[#0B1726] px-3 py-1.5 text-xs text-[#0F2742] dark:text-[#E6EFEC] min-h-[28px]">
              {liveTranscriptPreview ? (
                <span>{liveTranscriptPreview}</span>
              ) : (
                <span className="text-[#476582] italic">
                  {getSpeechRecognitionCtor()
                    ? 'Listening for speech... words will appear here live.'
                    : 'Live speech recognition is unavailable in this browser; audio will still be recorded.'}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handlePhotoSelected}
        className="hidden"
      />

      {/* Editor Surface */}
      <div
        className="flex-1 overflow-y-auto transition-colors duration-200"
        style={{
          backgroundColor: isDarkMode ? activeColorCfg.darkBg : activeColorCfg.lightBg,
        }}
      >
        <EditorContent editor={editor} />
      </div>

      {/* Full-Size Photo Preview Lightbox */}
      {lightboxImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-4"
          >
            <div className="w-full max-w-4xl flex items-center justify-between text-white mb-3">
              <span className="text-xs font-mono truncate">{lightboxImage.alt}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImage.src}
              alt={lightboxImage.alt}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[82vh] max-w-full rounded-xl border border-white/15 object-contain shadow-2xl"
            />
          </div>,
          document.body
        )}

      {/* Slash Command Floating Menu */}
      {slashState.open && filteredSlashItems.length > 0 && slashState.rect && (
        <div
          style={{
            position: 'fixed',
            top: Math.min(window.innerHeight - 240, slashState.rect.bottom + 6),
            left: Math.min(window.innerWidth - 280, Math.max(12, slashState.rect.left)),
          }}
          className="z-[110] w-64 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] p-1 space-y-0.5"
        >
          <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#476582]">
            Slash Commands
          </div>
          {filteredSlashItems.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                slashState.command?.(item);
              }}
              className={`w-full px-2.5 py-1.5 rounded-[6px] text-left flex items-center justify-between gap-2 text-xs cursor-pointer ${
                idx === slashState.selectedIndex % filteredSlashItems.length
                  ? 'bg-[#3B82C4] text-white'
                  : 'text-[#0F2742] dark:text-[#E6EFEC] hover:bg-[#F2F7FC] dark:hover:bg-[#0B1726]'
              }`}
            >
              <div className="min-w-0">
                <div className="font-semibold truncate">{item.label}</div>
                <div className="text-[10px] opacity-70 truncate">{item.description}</div>
              </div>
              <span className="font-mono text-[10px] opacity-75 shrink-0">{item.shortcut}</span>
            </button>
          ))}
        </div>
      )}

      {/* @Mention Staff Popup */}
      {mentionState.open && mentionState.items.length > 0 && mentionState.rect && (
        <div
          style={{
            position: 'fixed',
            top: Math.min(window.innerHeight - 240, mentionState.rect.bottom + 6),
            left: Math.min(window.innerWidth - 260, Math.max(12, mentionState.rect.left)),
          }}
          className="z-[110] w-60 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] p-1 space-y-0.5"
        >
          <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#476582]">
            Mention Studio Staff
          </div>
          {mentionState.items.map((person) => (
            <button
              key={person.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                mentionState.command?.({ id: person.id, label: person.full_name });
              }}
              className="w-full px-2.5 py-1.5 rounded-[6px] text-left text-xs text-[#0F2742] dark:text-[#E6EFEC] hover:bg-[#3B82C4] hover:text-white flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="font-medium truncate">@{person.full_name}</span>
              <span className="font-mono text-[10px] opacity-70 uppercase shrink-0">
                {person.department || 'Staff'}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
