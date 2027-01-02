import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ArrowLeftRight,
  Bold,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Indent,
  Italic,
  Link2,
  List,
  ListOrdered,
  Lock,
  Mic,
  Minus,
  MoreHorizontal,
  Outdent,
  Palette,
  Pin,
  Plus,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  Share2,
  SmilePlus,
  Square,
  Star,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
  Unlock,
  Volume2,
  X,
} from 'lucide-react';
import { api, isOfflineMode } from '../api';
import { sanitizeEntryHtml } from '../sanitizeHtml';
import { EDITOR_TEXT_COLORS, getFontStack, MOOD_META, t } from '../constants';
import type { Entry, Settings, Tag } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { MoodIcon } from './MoodIcon';

interface RichEntryEditorProps {
  entry: Entry;
  tags: Tag[];
  settings: Settings;
  isDeleted: boolean;
  isReadOnlyPast?: boolean;
  isEntryProtected?: boolean;
  entryIndex?: number;
  entryTotal?: number;
  slideDir?: 'next' | 'prev' | null;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  onLockEntry?: (entry: Entry) => void;
  onRelockEntry?: (entry: Entry) => void;
  onRemoveEntryLock?: (entry: Entry) => void;
  onUnlockPastEdit?: () => void;
  autoAction?: 'mood' | 'voice' | null;
  onAutoActionHandled?: () => void;
  onBack: () => void;
  onEntryUpdated: (entry: Entry) => void;
  onEntryDuplicated?: (entry: Entry) => void;
  onEntryRemoved: (id: string) => void;
  onEntryDeleted?: (entry: Entry, permanent: boolean) => void;
  onRefreshAll: () => Promise<void>;
  onOpenCreateTag: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

function formatAccentStamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 16);
  const mon = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${mon}, ${hh}:${mm}`;
}

function toDatetimeLocalValue(iso: string): string {
  const s = String(iso || '');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(0, 16);
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return new Date().toISOString().slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function plainToHtml(text: string): string {
  return String(text || '')
    .split('\n')
    .map((line) =>
      line
        ? `<div>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`
        : '<div><br></div>'
    )
    .join('');
}

export const RichEntryEditor: React.FC<RichEntryEditorProps> = ({
  entry,
  tags,
  settings,
  isDeleted,
  isReadOnlyPast = false,
  isEntryProtected = false,
  entryIndex,
  entryTotal,
  slideDir = null,
  onNavigatePrev,
  onNavigateNext,
  onLockEntry,
  onRelockEntry,
  onRemoveEntryLock,
  onUnlockPastEdit,
  autoAction,
  onAutoActionHandled,
  onBack,
  onEntryUpdated,
  onEntryDuplicated,
  onEntryRemoved,
  onEntryDeleted,
  onRefreshAll,
  onOpenCreateTag,
  onNotify,
}) => {
  const [title, setTitle] = useState(entry.title);
  const [entryDate, setEntryDate] = useState(toDatetimeLocalValue(entry.entryDate));
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'offline' | 'error'>('idle');
  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [rtlOverride, setRtlOverride] = useState<boolean>(settings.rtlText);

  const [moodOpen, setMoodOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [colorPos, setColorPos] = useState<{ top: number; left: number } | null>(null);
  const [activeColor, setActiveColor] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [morePos, setMorePos] = useState<{ top: number; left: number } | null>(null);
  const [blockType, setBlockType] = useState('P');
  const [isPinned, setIsPinned] = useState<boolean>(entry.isPinned);
  const [isFavorite, setIsFavorite] = useState<boolean>(entry.isFavorite);
  const [activeFormats, setActiveFormats] = useState<Record<string, boolean>>({});

  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [fetchingWeather, setFetchingWeather] = useState(false);
  const [deleteConfirmMode, setDeleteConfirmMode] = useState<'trash' | 'permanent' | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const editorRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingPatchRef = useRef<{
    id: string;
    patch: Partial<{ title: string; body: string; bodyHtml: string; entryDate: string }>;
  } | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const activeIdRef = useRef<string>(entry.id);
  const titleRef = useRef<string>(entry.title);
  const rootPaneRef = useRef<HTMLDivElement>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number; blocked: boolean } | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const colorBtnRef = useRef<HTMLButtonElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);

  const readOnly = isDeleted || isReadOnlyPast;
  const hasPager = typeof entryIndex === 'number' && typeof entryTotal === 'number' && entryTotal > 0;
  const backwardCount = hasPager ? Math.max(0, entryIndex as number) : 0;
  const forwardCount = hasPager ? Math.max(0, (entryTotal as number) - 1 - (entryIndex as number)) : 0;

  const cancelPendingSave = (entryId?: string) => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!entryId || pendingPatchRef.current?.id === entryId) {
      pendingPatchRef.current = null;
    }
    if (entryId) {
      try {
        localStorage.removeItem(`vj_draft_${entryId}`);
      } catch {
        // ignore storage cleanup errors
      }
    }
  };
  const maxLocalDatetime = (() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T23:59`;
  })();

  const flushPendingSave = () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingPatchRef.current;
    if (pending && !readOnly) {
      pendingPatchRef.current = null;
      const draftKey = `vj_draft_${pending.id}`;
      if (!entry.isEntryLocked && !entry.isDayLocked) {
        try {
          localStorage.setItem(draftKey, JSON.stringify({ patch: pending.patch, savedAt: Date.now() }));
        } catch {}
      }
      void api
        .updateEntry(pending.id, pending.patch)
        .then((res) => {
          try { localStorage.removeItem(draftKey); } catch {}
          onEntryUpdated(res.entry);
        })
        .catch(() => {
          // keep local draft so it retries automatically when online
        });
    }
  };

  const syncCounts = () => {
    const text = editorRef.current?.innerText || '';
    const trimmed = text.trim();
    setCharCount(text.replace(/\n/g, '').length);
    setWordCount(trimmed ? trimmed.split(/\s+/).length : 0);
  };

  useEffect(() => {
    // Flush any unsaved keystrokes for previous entry BEFORE loading the new entry!
    flushPendingSave();
    activeIdRef.current = entry.id;
    titleRef.current = entry.title;
    setTitle(entry.title);
    setEntryDate(toDatetimeLocalValue(entry.entryDate));
    setSaveState('idle');
    setBlockType('P');
    setMoodOpen(false);
    setTagOpen(false);
    setColorOpen(false);
    setMoreOpen(false);
    setDeleteConfirmMode(null);
    setDeleteBusy(false);
    setIsPinned(entry.isPinned);
    setIsFavorite(entry.isFavorite);
    savedRangeRef.current = null;
    if (editorRef.current) {
      let rawHtml = entry.bodyHtml && entry.bodyHtml.trim() ? entry.bodyHtml : plainToHtml(entry.body);
      // Restore unsynced local recovery draft if a network drop interrupted the last save
      try {
        const draftRaw = localStorage.getItem(`vj_draft_${entry.id}`);
        if (draftRaw) {
          const draft = JSON.parse(draftRaw) as { patch?: { title?: string; bodyHtml?: string; body?: string } };
          if (draft?.patch) {
            if (typeof draft.patch.title === 'string') {
              titleRef.current = draft.patch.title;
              setTitle(draft.patch.title);
            }
            if (typeof draft.patch.bodyHtml === 'string') rawHtml = draft.patch.bodyHtml;
            else if (typeof draft.patch.body === 'string') rawHtml = plainToHtml(draft.patch.body);
            pendingPatchRef.current = { id: entry.id, patch: draft.patch };
            setSaveState(navigator.onLine ? 'saving' : 'offline');
          }
        }
      } catch {
        // ignore corrupt draft
      }
      editorRef.current.innerHTML = sanitizeEntryHtml(rawHtml);
    }
    syncCounts();
  }, [entry.id]);

  // Keep local optimistic Pin & Favorite flags synced whenever parent updates the entry
  useEffect(() => {
    setIsPinned(entry.isPinned);
    setIsFavorite(entry.isFavorite);
  }, [entry.id, entry.isPinned, entry.isFavorite]);

  // Track active text selection & live formatting state inside contentEditable
  useEffect(() => {
    const syncSelectionState = () => {
      const ed = editorRef.current;
      const sel = window.getSelection();
      if (!ed || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!ed.contains(range.commonAncestorContainer)) return;
      savedRangeRef.current = range.cloneRange();
      try {
        const nextFormats = {
          bold: document.queryCommandState('bold'),
          italic: document.queryCommandState('italic'),
          underline: document.queryCommandState('underline'),
          strikeThrough: document.queryCommandState('strikeThrough'),
          insertUnorderedList: document.queryCommandState('insertUnorderedList'),
          insertOrderedList: document.queryCommandState('insertOrderedList'),
          justifyLeft: document.queryCommandState('justifyLeft'),
          justifyCenter: document.queryCommandState('justifyCenter'),
          justifyRight: document.queryCommandState('justifyRight'),
        };
        setActiveFormats((prev) => {
          for (const k of Object.keys(nextFormats) as Array<keyof typeof nextFormats>) {
            if (prev[k] !== nextFormats[k]) return nextFormats;
          }
          return prev;
        });
        const rawBlock = String(document.queryCommandValue('formatBlock') || '').toUpperCase().replace(/[<>]/g, '');
        const nextBlock = rawBlock === 'H1' || rawBlock === 'H2' || rawBlock === 'BLOCKQUOTE' ? rawBlock : 'P';
        setBlockType((prev) => (prev === nextBlock ? prev : nextBlock));
      } catch {
        // ignore unsupported queryCommandState in headless browsers
      }
    };
    document.addEventListener('selectionchange', syncSelectionState);
    return () => document.removeEventListener('selectionchange', syncSelectionState);
  }, []);

  const saveCurrentRange = () => {
    const ed = editorRef.current;
    const sel = window.getSelection();
    if (!ed || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (ed.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSavedRange = () => {
    const ed = editorRef.current;
    if (!ed) return;
    ed.focus();
    const sel = window.getSelection();
    const range = savedRangeRef.current;
    if (sel && range && ed.contains(range.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  const computePopoverPos = (btn: HTMLButtonElement | null, popWidth: number): { top: number; left: number } => {
    if (!btn) return { top: 88, left: 16 };
    const rect = btn.getBoundingClientRect();
    const clampedLeft = Math.max(12, Math.min(window.innerWidth - popWidth - 12, rect.left));
    return { top: Math.min(window.innerHeight - 160, rect.bottom + 6), left: clampedLeft };
  };

  // Retry any locally buffered draft when internet returns
  useEffect(() => {
    const syncDraft = () => {
      if (readOnly || !navigator.onLine) {
        if (!navigator.onLine && pendingPatchRef.current) setSaveState('offline');
        return;
      }
      const id = activeIdRef.current;
      let patch = pendingPatchRef.current?.id === id ? pendingPatchRef.current.patch : null;
      if (!patch) {
        try {
          const raw = localStorage.getItem(`vj_draft_${id}`);
          if (raw) patch = (JSON.parse(raw) as { patch?: typeof patch }).patch || null;
        } catch {}
      }
      if (!patch) return;
      setSaveState('saving');
      void api
        .updateEntry(id, patch)
        .then((res) => {
          pendingPatchRef.current = null;
          try { localStorage.removeItem(`vj_draft_${id}`); } catch {}
          if (activeIdRef.current === id) setSaveState('saved');
          onEntryUpdated(res.entry);
        })
        .catch(() => {
          if (activeIdRef.current === id) setSaveState(navigator.onLine ? 'error' : 'offline');
        });
    };
    const onOffline = () => {
      if (activeIdRef.current && pendingPatchRef.current) setSaveState('offline');
    };
    window.addEventListener('online', syncDraft);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', syncDraft);
      window.removeEventListener('offline', onOffline);
    };
  }, [readOnly, entry.id]);

  // Close popovers on outside click
  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (!rootPaneRef.current?.contains(e.target as Node)) {
        setMoodOpen(false);
        setTagOpen(false);
        setColorOpen(false);
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  useEffect(() => {
    setRtlOverride(settings.rtlText);
  }, [settings.rtlText]);

  useEffect(() => {
    if (!autoAction || readOnly) return;
    if (autoAction === 'mood') setMoodOpen(true);
    if (autoAction === 'voice') void startRecording();
    onAutoActionHandled?.();
  }, [autoAction]);

  useEffect(() => {
    return () => {
      flushPendingSave();
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
        mediaRecRef.current.stop();
      }
    };
  }, []);

  const scheduleAutoSave = (patch: Partial<{ title: string; body: string; bodyHtml: string; entryDate: string }>) => {
    if (readOnly) return;
    const targetId = entry.id;
    const mergedPatch = { ...(pendingPatchRef.current?.id === targetId ? pendingPatchRef.current.patch : {}), ...patch };
    pendingPatchRef.current = { id: targetId, patch: mergedPatch };
    if (!entry.isEntryLocked && !entry.isDayLocked) {
      try {
        localStorage.setItem(`vj_draft_${targetId}`, JSON.stringify({ patch: mergedPatch, savedAt: Date.now() }));
      } catch {}
    }
    if (!navigator.onLine) {
      setSaveState('offline');
      return;
    }
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      const toSave = pendingPatchRef.current;
      pendingPatchRef.current = null;
      if (!toSave) return;
      try {
        const res = await api.updateEntry(toSave.id, toSave.patch);
        try { localStorage.removeItem(`vj_draft_${toSave.id}`); } catch {}
        if (activeIdRef.current === toSave.id) setSaveState(isOfflineMode() ? 'offline' : 'saved');
        onEntryUpdated(res.entry);
      } catch (err) {
        pendingPatchRef.current = toSave;
        setSaveState(!navigator.onLine ? 'offline' : 'error');
        onNotify(
          !navigator.onLine
            ? 'Offline — saved locally. Will sync when back online.'
            : err instanceof Error
            ? err.message
            : 'Auto-save failed — saved locally',
          true
        );
      }
    }, 360);
  };

  const handleEditorInput = () => {
    syncCounts();
    const html = editorRef.current?.innerHTML || '';
    const plain = editorRef.current?.innerText || '';
    scheduleAutoSave({ title: titleRef.current, body: plain, bodyHtml: html });
  };

  const exec = (cmd: string, val?: string) => {
    if (readOnly || !editorRef.current) return;
    restoreSavedRange();
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(cmd, false, val);
    saveCurrentRange();
    handleEditorInput();
  };

  const applyTextColor = (colorVal: string) => {
    if (readOnly || !editorRef.current) return;
    restoreSavedRange();
    setActiveColor(colorVal);
    if (!colorVal) {
      // Reset text color to the theme's default ink color (browsers ignore 'inherit' in foreColor)
      const defaultColor = getComputedStyle(editorRef.current).color;
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand('foreColor', false, defaultColor);
    } else {
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand('foreColor', false, colorVal);
    }
    saveCurrentRange();
    handleEditorInput();
    setColorOpen(false);
  };

  const insertChecklistItem = () => {
    if (readOnly || !editorRef.current) return;
    restoreSavedRange();
    document.execCommand(
      'insertHTML',
      false,
      '<div class="vj-check-line"><input type="checkbox" /> <span>Task item</span></div>'
    );
    saveCurrentRange();
    handleEditorInput();
  };

  const handleInsertLink = () => {
    saveCurrentRange();
    const url = window.prompt('Enter link URL (https://...)');
    if (!url) return;
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      onNotify('Please enter a valid http(s) URL.', true);
      return;
    }
    if (readOnly || !editorRef.current) return;
    restoreSavedRange();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      const safe = trimmed.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      document.execCommand('insertHTML', false, `<a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a>`);
    } else {
      document.execCommand('createLink', false, trimmed);
    }
    saveCurrentRange();
    handleEditorInput();
  };

  const handleBlockChange = (val: string) => {
    setBlockType(val);
    if (readOnly || !editorRef.current) return;
    restoreSavedRange();
    const tagMap: Record<string, string> = {
      P: '<p>',
      H1: '<h1>',
      H2: '<h2>',
      BLOCKQUOTE: '<blockquote>',
    };
    document.execCommand('formatBlock', false, tagMap[val] || '<p>');
    saveCurrentRange();
    handleEditorInput();
  };

  const handleClearFormatting = () => {
    if (readOnly || !editorRef.current) return;
    restoreSavedRange();
    document.execCommand('removeFormat', false);
    const defaultColor = getComputedStyle(editorRef.current).color;
    document.execCommand('foreColor', false, defaultColor);
    saveCurrentRange();
    handleEditorInput();
  };

  const handleInstantPatch = async (
    patch: Partial<{ mood: number | null; weather: Entry['weather']; isPinned: boolean; isFavorite: boolean; tagIds: string[] }>,
    successMsg?: string
  ): Promise<boolean> => {
    if (readOnly) return false;
    try {
      const res = await api.updateEntry(entry.id, patch);
      onEntryUpdated(res.entry);
      if (successMsg) onNotify(successMsg);
      return true;
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', true);
      return false;
    }
  };

  const handleTogglePin = async () => {
    if (readOnly) return;
    const prev = isPinned;
    const next = !prev;
    setIsPinned(next);
    const ok = await handleInstantPatch({ isPinned: next }, next ? 'Page pinned to top' : 'Page unpinned');
    if (!ok) setIsPinned(prev);
  };

  const handleToggleFavorite = async () => {
    if (readOnly) return;
    const prev = isFavorite;
    const next = !prev;
    setIsFavorite(next);
    const ok = await handleInstantPatch(
      { isFavorite: next },
      next ? 'Added to Favorites' : 'Removed from Favorites'
    );
    if (!ok) setIsFavorite(prev);
  };

  const handleAttachLiveWeather = async () => {
    if (readOnly || fetchingWeather) return;
    setFetchingWeather(true);
    try {
      const savedCityRaw = localStorage.getItem('vj_default_city');
      let opts: { lat?: number; lon?: number; city?: string } | null = null;
      if (savedCityRaw) {
        try {
          const parsed = JSON.parse(savedCityRaw);
          if (parsed && typeof parsed.lat === 'number' && typeof parsed.lon === 'number') {
            opts = { lat: parsed.lat, lon: parsed.lon, city: parsed.name || parsed.label };
          }
        } catch {
          opts = { city: savedCityRaw };
        }
      }
      if (!opts && navigator.geolocation) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 6000 })
          );
          opts = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        } catch {
          opts = null;
        }
      }
      if (!opts) {
        onNotify('Set a default city in Settings → Data (or allow location) to fetch live weather.', true);
        return;
      }
      const res = await api.getLiveWeather(opts);
      await handleInstantPatch({ weather: res.weather });
      onNotify(`Attached live weather: ${res.weather.icon} ${res.weather.tempC}°C (${res.weather.city})`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not fetch live weather', true);
    } finally {
      setFetchingWeather(false);
    }
  };

  const handleToggleTag = (tagId: string) => {
    const has = entry.tags.some((tg) => tg.id === tagId);
    const nextIds = has ? entry.tags.filter((tg) => tg.id !== tagId).map((tg) => tg.id) : [...entry.tags.map((tg) => tg.id), tagId];
    void handleInstantPatch({ tagIds: nextIds });
  };

  const handleUploadFiles = async (files: File[]) => {
    if (!files.length || readOnly) return;
    try {
      const res = await api.uploadAttachments(entry.id, files);
      onEntryUpdated({ ...entry, attachments: [...entry.attachments, ...res.attachments] });
      onNotify('Voice note saved');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Upload failed', true);
    }
  };

  const startRecording = async () => {
    if (recording) {
      stopRecording();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onNotify('Microphone recording is not available in this browser.', true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recTimerRef.current) {
          window.clearInterval(recTimerRef.current);
          recTimerRef.current = null;
        }
        setRecording(false);
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '-');
          const file = new File([blob], `voice-note-${stamp}.webm`, { type: blob.type || 'audio/webm' });
          await handleUploadFiles([file]);
        }
      };
      rec.start();
      mediaRecRef.current = rec;
      setRecordSecs(0);
      setRecording(true);
      recTimerRef.current = window.setInterval(() => setRecordSecs((s) => s + 1), 1000);
    } catch {
      onNotify('Microphone permission denied or no mic detected.', true);
    }
  };

  const stopRecording = () => {
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop();
    }
  };

  const handleDuplicate = async () => {
    try {
      const res = await api.duplicateEntry(entry.id);
      onEntryDuplicated?.(res.entry);
      onNotify('Entry duplicated');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not duplicate entry', true);
    }
  };

  const handleExportSingle = () => {
    const plain = editorRef.current?.innerText || entry.body;
    const text = `${entry.entryDate}\n${title}\n${'='.repeat(32)}\n\n${plain}\n`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'entry').replace(/[^\w\- ]+/g, '').slice(0, 40) || 'entry'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Entry exported');
  };

  const handleRemoveAttachment = async (attId: string) => {
    try {
      await api.deleteAttachment(attId);
      onEntryUpdated({ ...entry, attachments: entry.attachments.filter((a) => a.id !== attId) });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete attachment', true);
    }
  };

  // Keyboard shortcut: Alt+Left / Alt+Right flips between entries cleanly
  useEffect(() => {
    if (!hasPager) return;
    const onKey = (e: KeyboardEvent) => {
      if (deleteConfirmMode || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === 'ArrowLeft' && backwardCount > 0 && onNavigatePrev) {
        e.preventDefault();
        flushPendingSave();
        onNavigatePrev();
      } else if (e.key === 'ArrowRight' && forwardCount > 0 && onNavigateNext) {
        e.preventDefault();
        flushPendingSave();
        onNavigateNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasPager, backwardCount, forwardCount, deleteConfirmMode, onNavigatePrev, onNavigateNext]);

  const handlePaneTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (
      !hasPager ||
      deleteConfirmMode ||
      moodOpen ||
      tagOpen ||
      colorOpen ||
      moreOpen ||
      recording ||
      e.touches.length !== 1
    ) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    // Leave outer left/right edge zone reserved for mobile edge-back / exit gesture
    if (touch.clientX <= 24 || touch.clientX >= window.innerWidth - 24) {
      swipeStartRef.current = null;
      return;
    }
    let el = e.target instanceof HTMLElement ? e.target : null;
    let blocked = false;
    while (el && el !== rootPaneRef.current) {
      const tag = el.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'AUDIO' ||
        tag === 'BUTTON' ||
        tag === 'A' ||
        el.classList.contains('rich-toolbar-scroll') ||
        el.classList.contains('rich-toolbar')
      ) {
        blocked = true;
        break;
      }
      if (el.scrollWidth > el.clientWidth + 4) {
        const ov = getComputedStyle(el).overflowX;
        if (ov === 'auto' || ov === 'scroll') {
          blocked = true;
          break;
        }
      }
      el = el.parentElement;
    }
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now(), blocked };
  };

  const handlePaneTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.blocked || e.changedTouches.length !== 1) return;
    if (Date.now() - start.time > 700) return;
    // Never hijack horizontal text selection inside contentEditable
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && String(sel).trim().length > 0) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 58 || Math.abs(dx) <= Math.abs(dy) * 1.55) return;
    if (dx < 0) {
      if (forwardCount > 0 && onNavigateNext) {
        flushPendingSave();
        onNavigateNext();
      } else {
        onNotify('Last page — no next page');
      }
    } else if (dx > 0) {
      if (backwardCount > 0 && onNavigatePrev) {
        flushPendingSave();
        onNavigatePrev();
      } else {
        onNotify('First page — no previous page');
      }
    }
  };

  const handleDeleteCurrent = async (permanent = false) => {
    setDeleteBusy(true);
    try {
      // Cancel any debounced auto-save so it cannot race with DELETE
      cancelPendingSave(entry.id);
      await api.deleteEntry(entry.id, permanent);
      setDeleteConfirmMode(null);
      onEntryRemoved(entry.id);
      if (onEntryDeleted) {
        onEntryDeleted(entry, permanent);
      } else {
        onNotify(permanent ? 'Entry permanently deleted' : 'Moved to Deleted');
      }
      await onRefreshAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed', true);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleRestoreCurrent = async () => {
    try {
      await api.restoreEntry(entry.id);
      onEntryRemoved(entry.id);
      onNotify('Entry restored');
      await onRefreshAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed', true);
    }
  };

  const audioAtts = entry.attachments.filter((a) => a.kind === 'audio' || a.mimeType.startsWith('audio/'));
  const fontStack = getFontStack(settings.fontFamily);
  const lang = settings.language;
  const deleteWarning = (() => {
    const reasons: string[] = [];
    if (entry.isPinned) reasons.push('pinned');
    if (entry.isFavorite) reasons.push('favorited');
    if (audioAtts.length > 0) reasons.push(`has ${audioAtts.length} voice note${audioAtts.length === 1 ? '' : 's'}`);
    if (isEntryProtected) reasons.push('locked');
    return reasons.length > 0 ? `Heads up: this entry is ${reasons.join(', ')}.` : null;
  })();

  return (
    <div
      className="editor-pane"
      ref={rootPaneRef}
      onTouchStart={handlePaneTouchStart}
      onTouchEnd={handlePaneTouchEnd}
    >
      {isDeleted && (
        <div className="trash-banner">
          <span>This entry is in Deleted.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={() => void handleRestoreCurrent()}>
              <RotateCcw size={14} /> Restore
            </button>
            <button type="button" className="btn btn-sm btn-danger" onClick={() => setDeleteConfirmMode('permanent')}>
              <Trash2 size={14} /> Delete forever
            </button>
          </div>
        </div>
      )}

      {isReadOnlyPast && !isDeleted && (
        <div className="trash-banner" style={{ borderColor: 'rgba(158, 67, 240, 0.35)', background: 'rgba(158, 67, 240, 0.12)' }}>
          <span>Past entry — Read-only review mode.</span>
          {onUnlockPastEdit && (
            <button type="button" className="btn btn-sm btn-primary" onClick={onUnlockPastEdit}>
              Unlock editing
            </button>
          )}
        </div>
      )}

      {/* Full Rich-Text Formatting & Voice Note Toolbar (NO Submit button!) */}
      <div className="rich-toolbar">
        <div className="rich-toolbar-scroll">
          <button type="button" className="tb-btn" onClick={onBack} title="Back">
            <ArrowLeft size={15} />
          </button>

          {!readOnly && (
            <>
              <span className={`tb-status ${saveState === 'saving' ? 'saving' : ''}`} title={saveState === 'saving' ? t(lang, 'saving') : t(lang, 'saved')}>
                <Check size={15} />
              </span>
              <span className="tb-sep" />
              <button
                type="button"
                className={`tb-btn ${recording ? 'recording' : ''}`}
                title={recording ? 'Stop voice note' : 'Record voice note'}
                onClick={() => void startRecording()}
              >
                {recording ? <Square size={13} fill="currentColor" /> : <Mic size={15} />}
              </button>
              <span className="tb-sep" />
              <button type="button" className="tb-btn" title="Undo" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('undo')}>
                <Undo2 size={15} />
              </button>
              <button type="button" className="tb-btn" title="Redo" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('redo')}>
                <Redo2 size={15} />
              </button>
              <span className="tb-sep" />
              <button type="button" className={`tb-btn ${activeFormats.bold ? 'active' : ''}`} title="Bold (Ctrl+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('bold')}>
                <Bold size={15} />
              </button>
              <button type="button" className={`tb-btn ${activeFormats.italic ? 'active' : ''}`} title="Italic (Ctrl+I)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('italic')}>
                <Italic size={15} />
              </button>
              <button type="button" className={`tb-btn ${activeFormats.underline ? 'active' : ''}`} title="Underline (Ctrl+U)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('underline')}>
                <Underline size={15} />
              </button>
              <button type="button" className={`tb-btn ${activeFormats.strikeThrough ? 'active' : ''}`} title="Strikethrough" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('strikeThrough')}>
                <Strikethrough size={15} />
              </button>
              <button
                ref={colorBtnRef}
                type="button"
                className={`tb-btn tb-color-btn ${colorOpen ? 'active' : ''}`}
                title="Text color"
                aria-label="Text color"
                aria-expanded={colorOpen}
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveCurrentRange();
                }}
                onClick={() => {
                  saveCurrentRange();
                  setColorOpen((prev) => {
                    const next = !prev;
                    if (next) setColorPos(computePopoverPos(colorBtnRef.current, 236));
                    return next;
                  });
                  setMoreOpen(false);
                  setMoodOpen(false);
                  setTagOpen(false);
                }}
              >
                <Palette size={15} />
                <span
                  className="tb-color-indicator"
                  style={{ background: activeColor || 'var(--accent)' }}
                  aria-hidden="true"
                />
              </button>
              <span className="tb-sep" />
              <button type="button" className={`tb-btn ${activeFormats.insertUnorderedList ? 'active' : ''}`} title="Bullet list" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertUnorderedList')}>
                <List size={15} />
              </button>
              <button type="button" className={`tb-btn ${activeFormats.insertOrderedList ? 'active' : ''}`} title="Numbered list" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertOrderedList')}>
                <ListOrdered size={15} />
              </button>
              <button type="button" className="tb-btn" title="Checklist" onMouseDown={(e) => e.preventDefault()} onClick={insertChecklistItem}>
                <CheckSquare size={15} />
              </button>
              <button type="button" className="tb-btn" title="Outdent" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('outdent')}>
                <Outdent size={15} />
              </button>
              <button type="button" className="tb-btn" title="Indent" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('indent')}>
                <Indent size={15} />
              </button>
              <span className="tb-sep" />
              <select
                className="tb-select"
                value={blockType}
                onMouseDown={saveCurrentRange}
                onFocus={saveCurrentRange}
                onChange={(e) => handleBlockChange(e.target.value)}
                title="Text style"
              >
                <option value="P">Body text</option>
                <option value="H1">Heading 1</option>
                <option value="H2">Heading 2</option>
                <option value="BLOCKQUOTE">Quote</option>
              </select>
              <button type="button" className={`tb-btn ${activeFormats.justifyLeft ? 'active' : ''}`} title="Align left" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyLeft')}>
                <AlignLeft size={15} />
              </button>
              <button type="button" className={`tb-btn ${activeFormats.justifyCenter ? 'active' : ''}`} title="Align center" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyCenter')}>
                <AlignCenter size={15} />
              </button>
              <button type="button" className={`tb-btn ${activeFormats.justifyRight ? 'active' : ''}`} title="Align right" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyRight')}>
                <AlignRight size={15} />
              </button>
              <span className="tb-sep" />
              <button type="button" className="tb-btn" title="Insert link" onMouseDown={(e) => { e.preventDefault(); saveCurrentRange(); }} onClick={handleInsertLink}>
                <Link2 size={15} />
              </button>
              <button type="button" className="tb-btn" title="Horizontal line" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertHorizontalRule')}>
                <Minus size={15} />
              </button>
              <button
                type="button"
                className={`tb-btn ${rtlOverride ? 'active' : ''}`}
                title="Toggle RTL direction"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setRtlOverride((v) => !v)}
              >
                <ArrowLeftRight size={15} />
              </button>
              <button type="button" className="tb-btn" title="Clear formatting" onMouseDown={(e) => e.preventDefault()} onClick={handleClearFormatting}>
                <RemoveFormatting size={15} />
              </button>
              <span className="tb-sep" />
              <button
                type="button"
                className={`tb-btn ${isPinned ? 'active pin-active' : ''}`}
                title={isPinned ? 'Unpin page' : 'Pin page to top'}
                aria-label={isPinned ? 'Unpin page' : 'Pin page to top'}
                aria-pressed={isPinned}
                onClick={() => void handleTogglePin()}
              >
                <Pin size={14} fill={isPinned ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                className={`tb-btn ${isFavorite ? 'active star-active' : ''}`}
                title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                aria-label={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                aria-pressed={isFavorite}
                onClick={() => void handleToggleFavorite()}
              >
                <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>
              <button type="button" className="tb-btn" title="Duplicate page" onClick={() => void handleDuplicate()}>
                <Copy size={14} />
              </button>
              <button type="button" className="tb-btn" title="Export page as TXT" onClick={handleExportSingle}>
                <Share2 size={14} />
              </button>
              {isEntryProtected ? (
                <>
                  {onRelockEntry && (
                    <button
                      type="button"
                      className="tb-btn active"
                      title="Re-lock this page"
                      onClick={() => {
                        flushPendingSave();
                        onRelockEntry(entry);
                      }}
                    >
                      <Lock size={14} />
                    </button>
                  )}
                  {onRemoveEntryLock && (
                    <button
                      type="button"
                      className="tb-btn"
                      title="Remove lock from this page"
                      onClick={() => onRemoveEntryLock(entry)}
                    >
                      <Unlock size={14} />
                    </button>
                  )}
                </>
              ) : (
                onLockEntry && (
                  <button
                    type="button"
                    className="tb-btn"
                    title="Lock this page"
                    onClick={() => {
                      flushPendingSave();
                      onLockEntry(entry);
                    }}
                  >
                    <Lock size={14} />
                  </button>
                )
              )}
              <button
                type="button"
                className="tb-btn danger tb-delete-btn"
                title="Move to Deleted"
                aria-label="Move page to Deleted"
                onClick={() => setDeleteConfirmMode('trash')}
              >
                <Trash2 size={14} />
              </button>
              <button
                ref={moreBtnRef}
                type="button"
                className={`tb-btn ${moreOpen ? 'active' : ''}`}
                title="More options"
                aria-label="More options"
                aria-expanded={moreOpen}
                onClick={() => {
                  setMoreOpen((prev) => {
                    const next = !prev;
                    if (next) setMorePos(computePopoverPos(moreBtnRef.current, 230));
                    return next;
                  });
                  setColorOpen(false);
                  setMoodOpen(false);
                  setTagOpen(false);
                }}
              >
                <MoreHorizontal size={15} />
              </button>
            </>
          )}
        </div>

        {/* Rendered outside .rich-toolbar-scroll so popovers NEVER clip on mobile or narrow desktop */}
        {colorOpen && !readOnly && (
          <div
            className="tb-popover color-row tb-popover-fixed"
            style={colorPos ? { top: colorPos.top, left: colorPos.left } : undefined}
          >
            {EDITOR_TEXT_COLORS.map((c) => (
              <button
                key={c.label}
                type="button"
                className={`color-dot-btn ${activeColor === c.value ? 'selected' : ''}`}
                style={{ background: c.value || 'var(--text-primary)' }}
                title={c.label}
                aria-label={`Color ${c.label}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => applyTextColor(c.value)}
              />
            ))}
          </div>
        )}

        {moreOpen && !readOnly && (
          <div
            className="tb-popover more-menu tb-popover-fixed"
            style={morePos ? { top: morePos.top, left: morePos.left } : undefined}
          >
            <label className="setting-row-desc" style={{ padding: '4px 8px 2px' }}>Page date &amp; time</label>
            <input
              type="datetime-local"
              className="editor-date-input"
              style={{ width: '100%' }}
              max={maxLocalDatetime}
              value={entryDate}
              onChange={(e) => {
                const next = e.target.value;
                if (!next) return;
                const todayKey = maxLocalDatetime.slice(0, 10);
                if (next.slice(0, 10) > todayKey) {
                  onNotify('Future dates cannot be selected until that day arrives.', true);
                  return;
                }
                setEntryDate(next);
                scheduleAutoSave({ entryDate: `${next}:00` });
              }}
            />
            <button type="button" className="tag-popover-item" onClick={() => { window.print(); setMoreOpen(false); }}>
              Print / Save as PDF
            </button>
          </div>
        )}
      </div>

      {/* Page Forward / Backward Pagination & Swipe Bar */}
      {hasPager && (
        <div className="entry-pager-bar" aria-label="Page navigation">
          <button
            type="button"
            className="entry-pager-btn"
            disabled={backwardCount <= 0}
            title={backwardCount > 0 ? `Previous page (${backwardCount} before) — Alt+Left` : 'First page'}
            onClick={() => {
              flushPendingSave();
              onNavigatePrev?.();
            }}
          >
            <ChevronLeft size={15} />
            <span>Prev</span>
            <span className="entry-pager-count">{backwardCount}</span>
          </button>
          <span className="entry-pager-pos" aria-live="polite" title="Current position in list">
            {(entryIndex as number) + 1} / {entryTotal}
          </span>
          <button
            type="button"
            className="entry-pager-btn"
            disabled={forwardCount <= 0}
            title={forwardCount > 0 ? `Next page (${forwardCount} remaining) — Alt+Right` : 'Last page'}
            onClick={() => {
              flushPendingSave();
              onNavigateNext?.();
            }}
          >
            <span className="entry-pager-count">{forwardCount}</span>
            <span>Next</span>
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {/* Live Voice Recording Indicator */}
      {recording && (
        <div className="voice-rec-bar">
          <span className="rec-pulse" />
          <span>Recording voice note… {String(Math.floor(recordSecs / 60)).padStart(2, '0')}:{String(recordSecs % 60).padStart(2, '0')}</span>
          <button type="button" className="btn btn-sm btn-danger" onClick={stopRecording}>
            <Square size={12} fill="currentColor" /> Stop &amp; Save
          </button>
        </div>
      )}

      {/* Main Entry Canvas */}
      <div className="editor-scroll">
        <div
          key={entry.id}
          className={`editor-inner ${slideDir === 'next' ? 'entry-slide-next' : slideDir === 'prev' ? 'entry-slide-prev' : ''}`}
          dir={rtlOverride ? 'rtl' : 'ltr'}
        >
          <div className="editor-accent-stamp">{formatAccentStamp(entry.entryDate)}</div>

          {/* Mood icon directly beside Title (matches screenshot!) */}
          <div className="editor-title-row">
            {settings.trackMood && (
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="mood-trigger-btn"
                  disabled={readOnly}
                  title="Pick mood"
                  onClick={() => {
                    setMoodOpen((v) => !v);
                    setTagOpen(false);
                    setColorOpen(false);
                    setMoreOpen(false);
                  }}
                >
                  {entry.mood ? (
                    <MoodIcon mood={entry.mood} styleIndex={settings.moodStyle} size={28} />
                  ) : (
                    <SmilePlus size={24} />
                  )}
                </button>
                {moodOpen && (
                  <div className="mood-popover">
                    {[1, 2, 3, 4, 5].map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`mood-pick-btn ${entry.mood === m ? 'selected' : ''}`}
                        onClick={() => {
                          const nextMood = entry.mood === m ? null : m;
                          void handleInstantPatch(
                            { mood: nextMood },
                            nextMood ? `Mood set to ${MOOD_META[nextMood].label}` : 'Mood cleared'
                          );
                          setMoodOpen(false);
                        }}
                      >
                        <MoodIcon mood={m} styleIndex={settings.moodStyle} size={28} />
                        <span>{MOOD_META[m].label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <textarea
              rows={1}
              className="editor-title-input"
              placeholder="Page title"
              readOnly={readOnly}
              spellCheck={settings.checkSpelling}
              style={{
                fontFamily: fontStack,
                fontSize: `${Math.max(19, settings.fontSize + 5)}px`,
              }}
              value={title}
              ref={(el) => {
                if (el) {
                  el.style.height = 'auto';
                  el.style.height = `${el.scrollHeight}px`;
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  editorRef.current?.focus();
                }
              }}
              onChange={(e) => {
                const next = e.target.value.replace(/\r?\n/g, ' ');
                e.currentTarget.style.height = 'auto';
                e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                titleRef.current = next;
                setTitle(next);
                scheduleAutoSave({
                  title: next,
                  body: editorRef.current?.innerText || '',
                  bodyHtml: editorRef.current?.innerHTML || '',
                });
              }}
            />
          </div>

          {/* Tag Pill Dropdown directly beneath title */}
          {settings.showTags && (
            <div className="editor-tags-bar">
              {entry.tags.map((tg) => (
                <button
                  key={tg.id}
                  type="button"
                  className="tag-chip"
                  style={{ background: tg.color }}
                  disabled={readOnly}
                  onClick={() => handleToggleTag(tg.id)}
                  title="Remove tag"
                >
                  {tg.name} {!readOnly && <X size={11} />}
                </button>
              ))}
              {!readOnly && (
                <>
                  <button
                    type="button"
                    className="tag-dropdown-pill"
                    onClick={() => {
                      setTagOpen((v) => !v);
                      setMoodOpen(false);
                      setColorOpen(false);
                      setMoreOpen(false);
                    }}
                  >
                    Add tag <ChevronDown size={13} />
                  </button>
                  {tagOpen && (
                    <div className="tag-popover">
                      {tags.map((tg) => {
                        const active = entry.tags.some((tItem) => tItem.id === tg.id);
                        return (
                          <button key={tg.id} type="button" className="tag-popover-item" onClick={() => handleToggleTag(tg.id)}>
                            <span className="nav-tag-dot" style={{ background: tg.color }} />
                            <span style={{ flex: 1 }}>{tg.name}</span>
                            {active && <Check size={14} style={{ color: 'var(--accent)' }} />}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className="tag-popover-item"
                        style={{ color: 'var(--accent)' }}
                        onClick={() => {
                          setTagOpen(false);
                          onOpenCreateTag();
                        }}
                      >
                        <Plus size={14} /> Create new tag
                      </button>
                    </div>
                  )}
                </>
              )}
              {entry.weather ? (
                <button
                  type="button"
                  className="weather-chip"
                  disabled={readOnly}
                  title="Click to remove weather snapshot"
                  onClick={() => void handleInstantPatch({ weather: null })}
                >
                  <span>{entry.weather.icon}</span>
                  <span>{entry.weather.tempC}°C</span>
                  <span>{entry.weather.label}</span>
                  {entry.weather.city && <span className="weather-chip-city">• {entry.weather.city}</span>}
                  {!readOnly && <X size={11} />}
                </button>
              ) : (
                !readOnly && (
                  <button
                    type="button"
                    className="tag-dropdown-pill"
                    disabled={fetchingWeather}
                    onClick={() => void handleAttachLiveWeather()}
                    title="Attach live real-world weather from Open-Meteo"
                  >
                    {fetchingWeather ? 'Fetching…' : '☁ Weather'}
                  </button>
                )
              )}
            </div>
          )}

          {/* Voice Note Audio Players */}
          {audioAtts.length > 0 && (
            <div className="voice-notes-list">
              {audioAtts.map((aud) => (
                <div key={aud.id} className="voice-note-card">
                  <Volume2 size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <span className="voice-note-name">{aud.originalName}</span>
                  <audio controls src={aud.url} preload="metadata" />
                  {!readOnly && (
                    <button
                      type="button"
                      className="icon-btn danger"
                      style={{ width: 28, height: 28 }}
                      onClick={() => void handleRemoveAttachment(aud.id)}
                      title="Delete voice note"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Rich-Text ContentEditable Body */}
          <div
            ref={editorRef}
            className="rich-body-editor"
            contentEditable={!readOnly}
            suppressContentEditableWarning
            spellCheck={settings.checkSpelling}
            data-placeholder="Write your thoughts… (rich formatting & auto-save built in)"
            style={{
              fontFamily: fontStack,
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineSpacing,
            }}
            onInput={handleEditorInput}
            onClick={(ev) => {
              const target = ev.target as HTMLElement;
              if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
                const cb = target as HTMLInputElement;
                if (cb.checked) cb.setAttribute('checked', 'checked');
                else cb.removeAttribute('checked');
                handleEditorInput();
              }
            }}
          />

          <div className="editor-footer-meta">
            <span>{wordCount} words</span>
            <span>{charCount} characters</span>
            <span
              className={`save-status-pill save-${saveState}`}
              role="status"
              aria-live="polite"
            >
              <span className="save-status-dot" aria-hidden="true" />
              {saveState === 'saving'
                ? t(lang, 'saving')
                : saveState === 'offline'
                ? 'Offline — saved locally'
                : saveState === 'error'
                ? 'Saved locally (retrying)'
                : isOfflineMode()
                ? 'Saved locally'
                : 'Saved'}
            </span>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={deleteConfirmMode !== null}
        title={deleteConfirmMode === 'permanent' ? 'Delete page permanently?' : 'Move page to Deleted?'}
        message={
          deleteConfirmMode === 'permanent'
            ? `${title.trim() ? `"${title.trim()}"` : 'This page'} and its voice notes will be permanently removed. This cannot be undone.`
            : `${title.trim() ? `"${title.trim()}"` : 'This page'} will be moved to Deleted. You can restore it anytime from Deleted.`
        }
        warning={deleteWarning}
        confirmLabel={deleteConfirmMode === 'permanent' ? 'Delete forever' : 'Move to Deleted'}
        cancelLabel="Cancel"
        danger
        busy={deleteBusy}
        onCancel={() => {
          if (!deleteBusy) setDeleteConfirmMode(null);
        }}
        onConfirm={() => {
          if (deleteConfirmMode) void handleDeleteCurrent(deleteConfirmMode === 'permanent');
        }}
      />
    </div>
  );
};
