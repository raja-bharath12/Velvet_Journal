import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FileText, Flame, Globe, History, Lock, Mic, Pin, Plus, RotateCcw, Star, Trash2, Unlock, X } from 'lucide-react';
import { api } from '../api';
import { t } from '../constants';
import type { Entry, HistoricalEvent, Settings, Tag } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { MoodIcon } from './MoodIcon';
import { RichEntryEditor } from './RichEntryEditor';

interface EntriesViewProps {
  mode: 'feed' | 'favorites' | 'tag' | 'deleted';
  headerTitle: string;
  entries: Entry[];
  onThisDay: Entry[];
  tags: Tag[];
  settings: Settings;
  lockedEntryIds: string[];
  unlockedEntryIds: string[];
  pastEditLockEnabled?: boolean;
  pastEditUnlocked?: boolean;
  onUnlockPastEdit?: () => void;
  selectedEntryId: string | null;
  currentStreak?: number;
  onSelectEntry: (id: string | null) => void;
  onCreateEntry: (opts?: { initialDate?: string; title?: string; body?: string; bodyHtml?: string }) => Promise<void>;
  onEntryUpdated: (entry: Entry) => void;
  onEntryDuplicated: (entry: Entry) => void;
  onEntryRemoved: (id: string) => void;
  onEntryDeleted: (entry: Entry, permanent: boolean) => void;
  onRefreshAll: () => Promise<void>;
  onOpenCreateTag: () => void;
  onLockEntry: (entry: Entry) => void;
  onUnlockEntry: (entry: Entry) => void;
  onRelockEntry: (entry: Entry) => void;
  onRemoveEntryLock: (entry: Entry) => void;
  onForgotEntryLock: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
  filterDateLabel?: string | null;
  onClearFilterDate?: () => void;
}

function formatCardDate(iso: string, settings: Settings): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' };
  if (settings.showDayOfWeek) opts.weekday = 'short';
  const datePart = dt.toLocaleDateString(undefined, opts);
  if (settings.showTimeOnCard) {
    return `${datePart} • ${dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  }
  return datePart;
}

const ENTRY_TEMPLATES: Array<{ id: string; label: string; title: string; bodyHtml: string }> = [
  {
    id: 'morning',
    label: 'Morning check-in',
    title: 'Morning check-in',
    bodyHtml:
      '<div><b>How I feel waking up:</b> </div><div><br></div><div><b>Top 3 priorities today:</b></div><div class="vj-check-line"><input type="checkbox"> <span>Priority 1</span></div><div class="vj-check-line"><input type="checkbox"> <span>Priority 2</span></div><div class="vj-check-line"><input type="checkbox"> <span>Priority 3</span></div><div><br></div><div><b>One thing I am looking forward to:</b> </div>',
  },
  {
    id: 'gratitude',
    label: '3 Gratitudes',
    title: '3 Things I Am Grateful For',
    bodyHtml:
      '<ol><li></li><li></li><li></li></ol><div><br></div><div><b>Why today matters:</b> </div>',
  },
  {
    id: 'evening',
    label: 'Evening reflection',
    title: 'End-of-day reflection',
    bodyHtml:
      '<div><b>Best moment today:</b> </div><div><br></div><div><b>One lesson learned:</b> </div><div><br></div><div><b>Tomorrow I will focus on:</b> </div>',
  },
];

export const EntriesView: React.FC<EntriesViewProps> = ({
  mode,
  headerTitle,
  entries,
  onThisDay,
  tags,
  settings,
  lockedEntryIds,
  unlockedEntryIds,
  pastEditLockEnabled = false,
  pastEditUnlocked = false,
  onUnlockPastEdit,
  selectedEntryId,
  currentStreak = 0,
  onSelectEntry,
  onCreateEntry,
  onEntryUpdated,
  onEntryDuplicated,
  onEntryRemoved,
  onEntryDeleted,
  onRefreshAll,
  onOpenCreateTag,
  onLockEntry,
  onUnlockEntry,
  onRelockEntry,
  onRemoveEntryLock,
  onForgotEntryLock,
  onNotify,
  filterDateLabel,
  onClearFilterDate,
}) => {
  const visibleEntries =
    mode === 'deleted'
      ? entries.filter((e) => Boolean(e.deletedAt))
      : entries.filter((e) => !e.deletedAt);
  const selectedIndex = visibleEntries.findIndex((e) => e.id === selectedEntryId);
  const selected = selectedIndex >= 0 ? visibleEntries[selectedIndex] : null;
  const lockedSet = new Set(lockedEntryIds || []);
  const unlockedSet = new Set(unlockedEntryIds || []);
  const [historyEvents, setHistoryEvents] = useState<HistoricalEvent[]>([]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [historyErr, setHistoryErr] = useState(false);
  const [hideHistory, setHideHistory] = useState(false);
  const [slideDir, setSlideDir] = useState<'next' | 'prev' | null>(null);
  const [emptyTrashConfirmOpen, setEmptyTrashConfirmOpen] = useState(false);
  const [emptyTrashBusy, setEmptyTrashBusy] = useState(false);
  const [selectedDeletedIds, setSelectedDeletedIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleteConfirmIds, setBulkDeleteConfirmIds] = useState<string[] | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const lockedSwipeRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lang = settings.language;

  const isEntryLockedCheck = (e: Entry) =>
    Boolean(e.isEntryLocked || e.isDayLocked || (lockedSet.has(e.id) && !unlockedSet.has(e.id)));

  const selectableDeletedIds = mode === 'deleted' ? visibleEntries.map((e) => e.id) : [];
  const lockedDeletedCount =
    mode === 'deleted' ? visibleEntries.filter((e) => isEntryLockedCheck(e)).length : 0;
  const selectedLockedCount =
    mode === 'deleted'
      ? visibleEntries.filter((e) => selectedDeletedIds.has(e.id) && isEntryLockedCheck(e)).length
      : 0;
  const bulkConfirmLockedCount =
    bulkDeleteConfirmIds && mode === 'deleted'
      ? visibleEntries.filter((e) => bulkDeleteConfirmIds.includes(e.id) && isEntryLockedCheck(e)).length
      : 0;
  const allSelectableChecked =
    selectableDeletedIds.length > 0 && selectableDeletedIds.every((id) => selectedDeletedIds.has(id));
  const someSelectableChecked =
    selectableDeletedIds.some((id) => selectedDeletedIds.has(id)) && !allSelectableChecked;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelectableChecked;
    }
  }, [someSelectableChecked]);

  // Prune any selected IDs that are no longer in the deleted list (e.g. after restore/delete)
  useEffect(() => {
    if (mode !== 'deleted') {
      if (selectedDeletedIds.size > 0) setSelectedDeletedIds(new Set());
      return;
    }
    const valid = new Set(visibleEntries.map((e) => e.id));
    setSelectedDeletedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [mode, entries, lockedEntryIds, unlockedEntryIds]);

  const toggleSelectDeleted = (id: string) => {
    setSelectedDeletedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllDeleted = () => {
    if (allSelectableChecked) {
      setSelectedDeletedIds(new Set());
    } else {
      setSelectedDeletedIds(new Set(selectableDeletedIds));
    }
  };

  const handleBulkRestore = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await api.bulkRestoreEntries(ids);
      setSelectedDeletedIds(new Set());
      await onRefreshAll();
      const notes: string[] = [];
      if (res.skippedLocked > 0) notes.push(`${res.skippedLocked} locked skipped`);
      if ((res.skippedPastLocked || 0) > 0) notes.push(`${res.skippedPastLocked} past-date protected skipped`);
      onNotify(
        `Restored ${res.restoredCount} ${res.restoredCount === 1 ? 'page' : 'pages'}${
          notes.length > 0 ? ` (${notes.join(', ')})` : ''
        }`,
        res.restoredCount === 0 && notes.length > 0
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not restore pages', true);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    const ids = bulkDeleteConfirmIds;
    if (!ids || ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await api.bulkDeleteEntries(ids);
      setBulkDeleteConfirmIds(null);
      setSelectedDeletedIds(new Set());
      onSelectEntry(null);
      await onRefreshAll();
      const notes: string[] = [];
      if (res.skippedLocked > 0) notes.push(`${res.skippedLocked} locked skipped`);
      if ((res.skippedPastLocked || 0) > 0) notes.push(`${res.skippedPastLocked} past-date protected skipped`);
      onNotify(
        `Permanently deleted ${res.deletedCount} ${res.deletedCount === 1 ? 'page' : 'pages'}${
          notes.length > 0 ? ` (${notes.join(', ')})` : ''
        }`,
        res.deletedCount === 0 && notes.length > 0
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete pages', true);
    } finally {
      setBulkBusy(false);
    }
  };

  const backwardCount = selectedIndex >= 0 ? selectedIndex : 0;
  const forwardCount = selectedIndex >= 0 ? Math.max(0, visibleEntries.length - 1 - selectedIndex) : 0;

  const navigateByDelta = (delta: -1 | 1) => {
    if (selectedIndex < 0) return;
    const nextIdx = selectedIndex + delta;
    if (nextIdx < 0 || nextIdx >= visibleEntries.length) {
      onNotify(delta < 0 ? 'First page — no previous page' : 'Last page — no next page');
      return;
    }
    setSlideDir(delta > 0 ? 'next' : 'prev');
    onSelectEntry(visibleEntries[nextIdx].id);
  };

  useEffect(() => {
    if (mode !== 'feed') return;
    api
      .getWorldHistory()
      .then((res) => {
        setHistoryEvents(res.events || []);
        setHistoryErr(false);
      })
      .catch(() => setHistoryErr(true));
  }, [mode]);

  const handleEmptyTrashConfirm = async () => {
    if (visibleEntries.length === 0) return;
    setEmptyTrashBusy(true);
    try {
      const res = await api.emptyTrash();
      setEmptyTrashConfirmOpen(false);
      onSelectEntry(null);
      await onRefreshAll();
      const notes: string[] = [];
      if ((res.skippedLocked || 0) > 0) notes.push(`${res.skippedLocked} locked kept`);
      if ((res.skippedPastLocked || 0) > 0) notes.push(`${res.skippedPastLocked} past-date protected kept`);
      onNotify(
        res.deletedCount === 0 && notes.length > 0
          ? `Nothing deleted (${notes.join(', ')})`
          : notes.length > 0
          ? `Deleted ${res.deletedCount} ${res.deletedCount === 1 ? 'page' : 'pages'} (${notes.join(', ')})`
          : `Trash emptied (${res.deletedCount} ${res.deletedCount === 1 ? 'page' : 'pages'})`,
        res.deletedCount === 0 && notes.length > 0
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not empty trash', true);
    } finally {
      setEmptyTrashBusy(false);
    }
  };

  return (
    <div className="main-surface">
      <div className="main-header">
        <div className="main-header-left">
          <h1>{headerTitle}</h1>
          {mode === 'feed' && currentStreak > 0 && (
            <span
              className="streak-pill"
              title={`${currentStreak}-day writing streak`}
            >
              <Flame size={13} /> {currentStreak}d streak
            </span>
          )}
          {filterDateLabel && (
            <button type="button" className="btn btn-sm" onClick={onClearFilterDate}>
              {filterDateLabel} <X size={13} />
            </button>
          )}
        </div>
        <div className="main-header-actions">
          {mode === 'deleted' ? (
            visibleEntries.length > 0 && (
              <button type="button" className="btn btn-sm btn-danger" onClick={() => setEmptyTrashConfirmOpen(true)}>
                <Trash2 size={14} /> Empty trash
              </button>
            )
          ) : (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void onCreateEntry()}>
              <Plus size={15} /> {t(lang, 'newEntry')}
            </button>
          )}
        </div>
      </div>

      {mode === 'deleted' ? (
        <div className="deleted-full-pane">
          <div className="deleted-toolbar">
            <label className="deleted-select-all">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={allSelectableChecked}
                disabled={selectableDeletedIds.length === 0 || bulkBusy}
                onChange={toggleSelectAllDeleted}
              />
              <span>Select all</span>
            </label>
            <span className="deleted-toolbar-count">
              {selectedDeletedIds.size > 0
                ? `${selectedDeletedIds.size} selected${selectedLockedCount > 0 ? ` (${selectedLockedCount} locked)` : ''}`
                : `${visibleEntries.length} ${visibleEntries.length === 1 ? 'page' : 'pages'}`}
              {selectedDeletedIds.size === 0 && lockedDeletedCount > 0 && (
                <> • {lockedDeletedCount} locked</>
              )}
            </span>
            {selectedDeletedIds.size > 0 && (
              <div className="deleted-toolbar-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkRestore([...selectedDeletedIds])}
                >
                  <RotateCcw size={14} /> Restore selected ({selectedDeletedIds.size})
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={bulkBusy}
                  onClick={() => setBulkDeleteConfirmIds([...selectedDeletedIds])}
                >
                  <Trash2 size={14} /> Delete selected ({selectedDeletedIds.size})
                </button>
              </div>
            )}
          </div>

          <div className="deleted-list-scroll">
            {visibleEntries.length === 0 ? (
              <div className="empty-state" style={{ padding: '64px 20px' }}>
                <div className="empty-state-icon">
                  <Trash2 size={44} strokeWidth={1.6} />
                </div>
                <h2>Trash is empty</h2>
                <p>Deleted pages appear here so you can restore them anytime or delete them permanently.</p>
              </div>
            ) : (
              visibleEntries.map((entry) => {
                const isLocked = isEntryLockedCheck(entry);
                const checked = selectedDeletedIds.has(entry.id);
                const deletedLabel = entry.deletedAt
                  ? `Deleted ${new Date(entry.deletedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
                  : '';
                return (
                  <div
                    key={entry.id}
                    className={`deleted-row ${checked ? 'selected' : ''} ${isLocked ? 'locked' : ''}`}
                    onClick={() => toggleSelectDeleted(entry.id)}
                  >
                    <label
                      className="deleted-row-check"
                      onClick={(ev) => ev.stopPropagation()}
                      title="Select page"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={bulkBusy}
                        onChange={() => toggleSelectDeleted(entry.id)}
                      />
                    </label>

                    <div className="deleted-row-main">
                      <div className="deleted-row-head">
                        <span className="deleted-row-title">
                          {isLocked && <Lock size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
                          <span>{entry.title?.trim() || (isLocked ? 'Locked page' : 'Untitled page')}</span>
                        </span>
                        <span className="deleted-row-date">
                          {formatCardDate(entry.entryDate, settings)}
                          {deletedLabel ? ` • ${deletedLabel}` : ''}
                        </span>
                      </div>
                      <p className="deleted-row-excerpt">
                        {isLocked
                          ? 'Unlock to read or restore. You can still delete this page permanently.'
                          : entry.body || 'Empty page'}
                      </p>
                    </div>

                    <div className="deleted-row-actions" onClick={(ev) => ev.stopPropagation()}>
                      {isLocked ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => onUnlockEntry(entry)}
                          >
                            <Unlock size={13} /> Unlock
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={bulkBusy}
                            onClick={() => setBulkDeleteConfirmIds([entry.id])}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={bulkBusy}
                            onClick={() => void handleBulkRestore([entry.id])}
                          >
                            <RotateCcw size={13} /> Restore
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={bulkBusy}
                            onClick={() => setBulkDeleteConfirmIds([entry.id])}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
      <div className={`split-pane ${selected ? 'has-mobile-editor' : ''}`}>
        <div className="entries-list-pane">
          <div className="entries-list-toolbar">
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {entries.length} {entries.length === 1 ? 'page' : 'pages'}
            </span>
            <button type="button" className="icon-btn" title={t(lang, 'newEntry')} onClick={() => void onCreateEntry()}>
              <Plus size={16} />
            </button>
          </div>

          <div className="entries-list-scroll">
            {/* Quick-start one-tap entry templates */}
            {mode === 'feed' && (
              <div className="template-chips-row" role="group" aria-label="Page templates">
                {ENTRY_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="btn btn-sm template-chip"
                    onClick={() => void onCreateEntry({ title: tpl.title, bodyHtml: tpl.bodyHtml })}
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>
            )}

            {/* Live Real-World Data: Wikipedia "Today in History" */}
            {mode === 'feed' && !hideHistory && historyEvents.length > 0 && (
              <div className="prompt-card">
                <div className="prompt-card-head">
                  <span>
                    <Globe size={13} /> Today in history • {historyEvents[historyIdx].year}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 22, height: 22 }}
                    onClick={() => setHideHistory(true)}
                    aria-label="Dismiss history card"
                  >
                    <X size={12} />
                  </button>
                </div>
                <p className="prompt-card-text">{historyEvents[historyIdx].text}</p>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() =>
                      void onCreateEntry({
                        title: `Reflection: ${historyEvents[historyIdx].year}`,
                        body: `On this day in ${historyEvents[historyIdx].year}: ${historyEvents[historyIdx].text}\n\nMy thoughts today: `,
                      })
                    }
                  >
                    Write about this
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setHistoryIdx((i) => (i + 1) % historyEvents.length)}
                  >
                    Next
                  </button>
                  {historyEvents[historyIdx].url && /^https:\/\//i.test(historyEvents[historyIdx].url) && (
                    <a
                      href={historyEvents[historyIdx].url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-sm"
                      title="Open on Wikipedia"
                    >
                      <ExternalLink size={12} /> Wiki
                    </a>
                  )}
                </div>
              </div>
            )}
            {mode === 'feed' && !hideHistory && historyErr && (
              <p className="settings-desc" style={{ padding: '4px 6px' }}>
                Live Wikipedia history requires an internet connection.
              </p>
            )}

            {mode === 'feed' && settings.showOnThisDay && onThisDay.length > 0 && (
              <div className="on-this-day-card">
                <div className="on-this-day-header">
                  <History size={13} /> On this day
                </div>
                {onThisDay.slice(0, 3).map((mem) => (
                  <button key={mem.id} type="button" className="entry-card" style={{ marginTop: 6 }} onClick={() => onSelectEntry(mem.id)}>
                    <div className="entry-card-top">
                      <span className="entry-card-date">{mem.reason || mem.entryDate.slice(0, 10)}</span>
                      {settings.trackMood && mem.mood && <MoodIcon mood={mem.mood} styleIndex={settings.moodStyle} size={18} />}
                    </div>
                    {mem.title && <p className="entry-card-title">{mem.title}</p>}
                    <p className="entry-card-excerpt">{mem.body || 'Empty entry'}</p>
                  </button>
                ))}
              </div>
            )}

            {entries.length === 0 ? (
              <div className="empty-state" style={{ padding: '40px 16px' }}>
                <p>
                  {mode === 'favorites'
                    ? 'No favorite pages yet. Tap the star icon inside any page to add it here.'
                    : 'No pages match yet. Tap New page to start writing.'}
                </p>
              </div>
            ) : (
              entries.map((entry) => {
                const isProtected = lockedSet.has(entry.id);
                const isLocked = Boolean(entry.isEntryLocked || entry.isDayLocked || (isProtected && !unlockedSet.has(entry.id)));
                const isSessionUnlocked = isProtected && unlockedSet.has(entry.id);
                if (isLocked) {
                  return (
                    <div
                      key={entry.id}
                      role="button"
                      tabIndex={0}
                      className={`entry-card locked-card ${entry.id === selectedEntryId ? 'selected' : ''}`}
                      onClick={() => {
                        setSlideDir(null);
                        onSelectEntry(entry.id);
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          setSlideDir(null);
                          onSelectEntry(entry.id);
                        }
                      }}
                    >
                      <div className="entry-card-top">
                        <span className="entry-card-date">
                          <Lock size={12} style={{ color: 'var(--accent)' }} />
                          {formatCardDate(entry.entryDate, settings)}
                        </span>
                        <button
                          type="button"
                          className="entry-card-lock-btn"
                          title="Unlock page"
                          aria-label="Unlock page"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onUnlockEntry(entry);
                          }}
                        >
                          <Unlock size={13} />
                        </button>
                      </div>
                      <p className="entry-card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Lock size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                        <span>{entry.title?.trim() || 'Locked page'}</span>
                      </p>
                      <p className="entry-card-excerpt">Unlock this page with your lock password to read.</p>
                    </div>
                  );
                }
                const auds = entry.attachments.filter((a) => a.kind === 'audio' || a.mimeType.startsWith('audio/'));
                return (
                  <div
                    key={entry.id}
                    role="button"
                    tabIndex={0}
                    className={`entry-card ${entry.id === selectedEntryId ? 'selected' : ''}`}
                    onClick={() => {
                      setSlideDir(null);
                      onSelectEntry(entry.id);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        setSlideDir(null);
                        onSelectEntry(entry.id);
                      }
                    }}
                  >
                    <div className="entry-card-top">
                      <span className="entry-card-date">
                        {entry.isPinned && <Pin size={12} fill="var(--accent)" style={{ color: 'var(--accent)' }} />}
                        {entry.isFavorite && <Star size={12} fill="#f59e0b" style={{ color: '#f59e0b' }} />}
                        {isSessionUnlocked && <Unlock size={12} style={{ color: 'var(--accent)' }} />}
                        {auds.length > 0 && <Mic size={12} style={{ color: 'var(--accent)' }} />}
                        {formatCardDate(entry.entryDate, settings)}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {settings.trackMood && entry.mood && <MoodIcon mood={entry.mood} styleIndex={settings.moodStyle} size={20} />}
                        <button
                          type="button"
                          className={`entry-card-lock-btn ${isSessionUnlocked ? 'active' : ''}`}
                          title={isSessionUnlocked ? 'Re-lock page' : 'Lock this page'}
                          aria-label={isSessionUnlocked ? 'Re-lock page' : 'Lock this page'}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            if (isSessionUnlocked) onRelockEntry(entry);
                            else onLockEntry(entry);
                          }}
                        >
                          <Lock size={12.5} />
                        </button>
                      </span>
                    </div>
                    {entry.title && <p className="entry-card-title">{entry.title}</p>}
                    <p className="entry-card-excerpt">{entry.body || (auds.length > 0 ? 'Voice note attached' : 'Start writing…')}</p>
                    {((settings.showTags && settings.showTagsOnCard && entry.tags.length > 0) || entry.weather) && (
                      <div className="entry-card-tags">
                        {entry.weather && (
                          <span className="weather-chip compact">
                            {entry.weather.icon} {entry.weather.tempC}°C{entry.weather.city ? ` • ${entry.weather.city}` : ''}
                          </span>
                        )}
                        {settings.showTags && settings.showTagsOnCard && entry.tags.map((tg) => (
                          <span key={tg.id} className="tag-chip" style={{ background: tg.color }}>{tg.name}</span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {!selected ? (
          <div className="editor-pane">
            <div className="empty-state">
              <div className="empty-state-icon">
                <FileText size={46} strokeWidth={1.6} />
              </div>
              <h2>{t(lang, 'pickEntry')}</h2>
              <p>
                {mode === 'favorites'
                  ? 'Select a favorite page or star any page to keep it handy here.'
                  : 'Select a page or start a new rich-text page with mood or voice notes. Everything saves automatically.'}
              </p>
            </div>
          </div>
        ) : Boolean(selected.isEntryLocked || selected.isDayLocked || (lockedSet.has(selected.id) && !unlockedSet.has(selected.id))) ? (
          <div
            className="editor-pane"
            onTouchStart={(e) => {
              if (e.touches.length !== 1) return;
              const touch = e.touches[0];
              if (touch.clientX <= 24 || touch.clientX >= window.innerWidth - 24) return;
              lockedSwipeRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
            }}
            onTouchEnd={(e) => {
              const start = lockedSwipeRef.current;
              lockedSwipeRef.current = null;
              if (!start || e.changedTouches.length !== 1 || Date.now() - start.time > 700) return;
              const touch = e.changedTouches[0];
              const dx = touch.clientX - start.x;
              const dy = touch.clientY - start.y;
              if (Math.abs(dx) < 58 || Math.abs(dx) <= Math.abs(dy) * 1.55) return;
              navigateByDelta(dx < 0 ? 1 : -1);
            }}
          >
            <div className="rich-toolbar">
              <div className="rich-toolbar-scroll">
                <button type="button" className="tb-btn" onClick={() => onSelectEntry(null)} title="Back">
                  <ChevronLeft size={15} />
                </button>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)', paddingLeft: 4 }}>
                  {formatCardDate(selected.entryDate, settings)}
                </span>
              </div>
            </div>
            <div className="entry-pager-bar" aria-label="Entry navigation">
              <button
                type="button"
                className="entry-pager-btn"
                disabled={backwardCount <= 0}
                onClick={() => navigateByDelta(-1)}
              >
                <ChevronLeft size={15} />
                <span>Prev</span>
                <span className="entry-pager-count">{backwardCount}</span>
              </button>
              <span className="entry-pager-pos" aria-live="polite">
                {selectedIndex + 1} / {entries.length}
              </span>
              <button
                type="button"
                className="entry-pager-btn"
                disabled={forwardCount <= 0}
                onClick={() => navigateByDelta(1)}
              >
                <span className="entry-pager-count">{forwardCount}</span>
                <span>Next</span>
                <ChevronRight size={15} />
              </button>
            </div>
            <div className="cal-empty-actions" style={{ flex: 1 }}>
              <div className="locked-day-panel">
                <div className="locked-day-icon">
                  <Lock size={34} />
                </div>
                <h2>{selected.title?.trim() || 'This page is locked'}</h2>
                <p className="settings-desc">
                  Unlock this page with your page-lock password to view or edit it. Other pages on the same day stay unlocked.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary" onClick={() => onUnlockEntry(selected)}>
                    <Unlock size={15} /> Unlock page
                  </button>
                  <button type="button" className="btn" onClick={() => onRemoveEntryLock(selected)}>
                    Remove lock
                  </button>
                </div>
                <button type="button" className="daylock-link-btn" onClick={onForgotEntryLock}>
                  Forgot lock password? Send reset code by email
                </button>
              </div>
            </div>
          </div>
        ) : (
          <RichEntryEditor
            entry={selected}
            tags={tags}
            settings={settings}
            isDeleted={false}
            isEntryProtected={lockedSet.has(selected.id)}
            entryIndex={selectedIndex}
            entryTotal={entries.length}
            slideDir={slideDir}
            onNavigatePrev={() => navigateByDelta(-1)}
            onNavigateNext={() => navigateByDelta(1)}
            onLockEntry={onLockEntry}
            onRelockEntry={onRelockEntry}
            onRemoveEntryLock={onRemoveEntryLock}
            isReadOnlyPast={(() => {
              const nowD = new Date();
              const todayK = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
              return Boolean(pastEditLockEnabled && !pastEditUnlocked && selected.entryDate.slice(0, 10) < todayK);
            })()}
            onUnlockPastEdit={onUnlockPastEdit}
            onBack={() => onSelectEntry(null)}
            onEntryUpdated={onEntryUpdated}
            onEntryDuplicated={onEntryDuplicated}
            onEntryRemoved={onEntryRemoved}
            onEntryDeleted={onEntryDeleted}
            onRefreshAll={onRefreshAll}
            onOpenCreateTag={onOpenCreateTag}
            onNotify={onNotify}
          />
        )}
      </div>
      )}

      <ConfirmModal
        open={bulkDeleteConfirmIds !== null}
        title={
          bulkDeleteConfirmIds && bulkDeleteConfirmIds.length > 1
            ? `Delete ${bulkDeleteConfirmIds.length} pages permanently?`
            : 'Delete page permanently?'
        }
        message={
          bulkDeleteConfirmIds && bulkDeleteConfirmIds.length > 1
            ? `These ${bulkDeleteConfirmIds.length} selected pages and their voice notes will be permanently removed.${
                bulkConfirmLockedCount > 0
                  ? ` Includes ${bulkConfirmLockedCount} locked ${bulkConfirmLockedCount === 1 ? 'page' : 'pages'}, deleted without unlocking.`
                  : ''
              } This cannot be undone.`
            : `${
                bulkConfirmLockedCount > 0
                  ? 'This locked page and its voice notes will be permanently removed without unlocking. '
                  : 'This page and its voice notes will be permanently removed. '
              }This cannot be undone.`
        }
        confirmLabel="Delete forever"
        cancelLabel="Cancel"
        danger
        busy={bulkBusy}
        onCancel={() => {
          if (!bulkBusy) setBulkDeleteConfirmIds(null);
        }}
        onConfirm={() => void handleBulkDeleteConfirm()}
      />

      <ConfirmModal
        open={emptyTrashConfirmOpen}
        title="Empty Deleted folder?"
        message={`Permanently delete all ${visibleEntries.length} ${visibleEntries.length === 1 ? 'page' : 'pages'} in Deleted${
          lockedDeletedCount > 0
            ? ` (including ${lockedDeletedCount} locked ${lockedDeletedCount === 1 ? 'page' : 'pages'})`
            : ''
        }? This cannot be undone.`}
        confirmLabel="Empty trash"
        cancelLabel="Cancel"
        danger
        busy={emptyTrashBusy}
        onCancel={() => {
          if (!emptyTrashBusy) setEmptyTrashConfirmOpen(false);
        }}
        onConfirm={() => void handleEmptyTrashConfirm()}
      />
    </div>
  );
};
