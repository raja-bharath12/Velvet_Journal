import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Lock, Mic, Plus, SmilePlus, Unlock } from 'lucide-react';
import { t } from '../constants';
import type { Entry, Settings, Tag } from '../types';
import { MoodIcon } from './MoodIcon';
import { RichEntryEditor } from './RichEntryEditor';

interface CalendarViewProps {
  entries: Entry[];
  tags: Tag[];
  settings: Settings;
  lockedEntryIds: string[];
  unlockedEntryIds: string[];
  pastEditLockEnabled: boolean;
  pastEditUnlocked: boolean;
  onUpdateSettings: (patch: Partial<Settings>) => Promise<void>;
  onCreateEntryForDate: (dateKey: string) => Promise<Entry | null>;
  onLockEntry: (entry: Entry) => void;
  onUnlockEntry: (entry: Entry) => void;
  onRelockEntry: (entry: Entry) => void;
  onRemoveEntryLock: (entry: Entry) => void;
  onForgotEntryLock: () => void;
  onUnlockPastEdit: () => void;
  onEntryUpdated: (entry: Entry) => void;
  onEntryDuplicated: (entry: Entry) => void;
  onEntryRemoved: (id: string) => void;
  onEntryDeleted: (entry: Entry, permanent: boolean) => void;
  onRefreshAll: () => Promise<void>;
  onOpenCreateTag: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function dateKey(y: number, m0: number, d: number) {
  return `${y}-${pad(m0 + 1)}-${pad(d)}`;
}

function entryLocalDateKey(iso: string): string {
  const s = String(iso || '');
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(s)) {
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) return dateKey(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }
  return s.slice(0, 10);
}

function entryLocalTimeLabel(iso: string): string {
  const s = String(iso || '');
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }
  return s.slice(11, 16);
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  entries,
  tags,
  settings,
  lockedEntryIds,
  unlockedEntryIds,
  pastEditLockEnabled,
  pastEditUnlocked,
  onUpdateSettings,
  onCreateEntryForDate,
  onLockEntry,
  onUnlockEntry,
  onRelockEntry,
  onRemoveEntryLock,
  onForgotEntryLock,
  onUnlockPastEdit,
  onEntryUpdated,
  onEntryDuplicated,
  onEntryRemoved,
  onEntryDeleted,
  onRefreshAll,
  onOpenCreateTag,
  onNotify,
}) => {
  const now = new Date();
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState<string>(dateKey(now.getFullYear(), now.getMonth(), now.getDate()));
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [slideDir, setSlideDir] = useState<'next' | 'prev' | null>(null);
  const [sortAsc, setSortAsc] = useState(false);
  const [autoAction, setAutoAction] = useState<'mood' | 'voice' | null>(null);
  const lockedSwipeRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const todayStr = dateKey(now.getFullYear(), now.getMonth(), now.getDate());

  useEffect(() => {
    const onBack = (ev: Event) => {
      if (selectedEntryId) {
        ev.preventDefault();
        setSelectedEntryId(null);
      }
    };
    window.addEventListener('vj:back', onBack);
    return () => window.removeEventListener('vj:back', onBack);
  }, [selectedEntryId]);
  const lockedSet = useMemo(() => new Set(lockedEntryIds || []), [lockedEntryIds]);
  const unlockedSet = useMemo(() => new Set(unlockedEntryIds || []), [unlockedEntryIds]);
  const isSelectedDayFuture = selectedDay > todayStr;
  const isSelectedDayPast = selectedDay < todayStr;
  const isSelectedDayPastReadOnly = isSelectedDayPast && pastEditLockEnabled && !pastEditUnlocked;
  const canStepForward =
    settings.calendarView === 'year'
      ? cursorYear < now.getFullYear()
      : cursorYear < now.getFullYear() || (cursorYear === now.getFullYear() && cursorMonth < now.getMonth());

  const firstDayOffset = useMemo(() => {
    if (settings.firstDayOfWeek === 'monday') return 1;
    if (settings.firstDayOfWeek === 'saturday') return 6;
    return 0;
  }, [settings.firstDayOfWeek]);

  const orderedWeekdays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => WEEKDAY_NAMES[(i + firstDayOffset) % 7]),
    [firstDayOffset]
  );

  const byDate = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of entries) {
      const k = entryLocalDateKey(e.entryDate);
      const list = map.get(k) || [];
      list.push(e);
      map.set(k, list);
    }
    return map;
  }, [entries]);

  const monthCells = useMemo(() => {
    const first = new Date(cursorYear, cursorMonth, 1);
    const dim = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    const lead = (first.getDay() - firstDayOffset + 7) % 7;
    const cells: Array<{ key: string; day: number; muted: boolean }> = [];
    const prevDim = new Date(cursorYear, cursorMonth, 0).getDate();
    for (let i = lead - 1; i >= 0; i--) {
      const d = prevDim - i;
      const pm = cursorMonth === 0 ? 11 : cursorMonth - 1;
      const py = cursorMonth === 0 ? cursorYear - 1 : cursorYear;
      cells.push({ key: dateKey(py, pm, d), day: d, muted: true });
    }
    for (let d = 1; d <= dim; d++) cells.push({ key: dateKey(cursorYear, cursorMonth, d), day: d, muted: false });
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      const nm = cursorMonth === 11 ? 0 : cursorMonth + 1;
      const ny = cursorMonth === 11 ? cursorYear + 1 : cursorYear;
      cells.push({ key: dateKey(ny, nm, nextDay), day: nextDay, muted: true });
      nextDay += 1;
    }
    return cells;
  }, [cursorYear, cursorMonth, firstDayOffset]);

  const weekCells = useMemo(() => {
    const base = new Date(`${selectedDay}T00:00:00`);
    const offset = (base.getDay() - firstDayOffset + 7) % 7;
    const start = new Date(base);
    start.setDate(start.getDate() - offset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { key: dateKey(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), muted: false };
    });
  }, [selectedDay, firstDayOffset]);

  const stepMonth = (delta: number) => {
    if (settings.calendarView === 'year') {
      if (delta > 0 && cursorYear >= now.getFullYear()) return;
      setCursorYear((y) => y + delta);
      return;
    }
    if (settings.calendarView === 'week') {
      const d = new Date(`${selectedDay}T00:00:00`);
      d.setDate(d.getDate() + delta * 7);
      const targetKey = dateKey(d.getFullYear(), d.getMonth(), d.getDate());
      if (delta > 0 && targetKey > todayStr) return;
      setSelectedDay(targetKey);
      setCursorYear(d.getFullYear());
      setCursorMonth(d.getMonth());
      return;
    }
    const next = new Date(cursorYear, cursorMonth + delta, 1);
    if (delta > 0 && (next.getFullYear() > now.getFullYear() || (next.getFullYear() === now.getFullYear() && next.getMonth() > now.getMonth()))) return;
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
  };

  const dayEntries = useMemo(() => {
    const list = [...(byDate.get(selectedDay) || [])];
    list.sort((a, b) => (sortAsc ? a.entryDate.localeCompare(b.entryDate) : b.entryDate.localeCompare(a.entryDate)));
    return list;
  }, [byDate, selectedDay, sortAsc]);

  const activeIndex = dayEntries.findIndex((e) => e.id === selectedEntryId);
  const activeEntry = activeIndex >= 0 ? dayEntries[activeIndex] : entries.find((e) => e.id === selectedEntryId) || null;
  const activeIsLocked = Boolean(
    activeEntry && (activeEntry.isEntryLocked || activeEntry.isDayLocked || (lockedSet.has(activeEntry.id) && !unlockedSet.has(activeEntry.id)))
  );
  const backwardCount = activeIndex >= 0 ? activeIndex : 0;
  const forwardCount = activeIndex >= 0 ? Math.max(0, dayEntries.length - 1 - activeIndex) : 0;

  const navigateDayEntry = (delta: -1 | 1) => {
    if (activeIndex < 0) return;
    const nextIdx = activeIndex + delta;
    if (nextIdx < 0 || nextIdx >= dayEntries.length) {
      onNotify(delta < 0 ? 'First page for this day' : 'Last page for this day');
      return;
    }
    setSlideDir(delta > 0 ? 'next' : 'prev');
    setSelectedEntryId(dayEntries[nextIdx].id);
  };

  const startQuickEntry = async (action: 'mood' | 'voice' | null = null) => {
    if (isSelectedDayFuture) {
      onNotify('Future dates cannot be edited until that day arrives.', true);
      return;
    }
    if (isSelectedDayPastReadOnly) {
      onNotify(`Unlock past-date editing to add an entry on ${selectedDay}.`);
      onUnlockPastEdit();
      return;
    }
    const created = await onCreateEntryForDate(selectedDay);
    if (created) {
      setSlideDir(null);
      setSelectedEntryId(created.id);
      setAutoAction(action);
    }
  };

  return (
    <div className="main-surface">
      <div className="main-header">
        <div className="main-header-left">
          <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
            {selectedDay}
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            {dayEntries.length} {dayEntries.length === 1 ? 'page' : 'pages'}
          </span>
          <button
            type="button"
            className="icon-btn"
            title={sortAsc ? 'Oldest first' : 'Newest first'}
            onClick={() => setSortAsc((v) => !v)}
          >
            {sortAsc ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
          </button>
        </div>
        <div className="main-header-actions cal-header-actions" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={isSelectedDayFuture}
            title={`Add a new entry on ${selectedDay}`}
            onClick={() => void startQuickEntry(null)}
          >
            <Plus size={15} /> {t(settings.language, 'newEntry')}
          </button>
          <div className="cal-view-tabs" role="tablist" aria-label="Calendar view">
            {(['month', 'week', 'year'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={settings.calendarView === v}
                className={`cal-view-tab ${settings.calendarView === v ? 'active' : ''}`}
                onClick={() => void onUpdateSettings({ calendarView: v })}
              >
                {v === 'month' ? 'Month' : v === 'week' ? 'Week' : 'Year'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Calendar Split-View matching screenshot 2 & 3! */}
      <div className={`split-pane cal-split ${activeEntry ? 'has-mobile-editor' : ''}`}>
        <div className="cal-sidebar-pane">
          <div className="cal-mini-header">
            <button type="button" className="period-chevron" onClick={() => stepMonth(-1)}>
              <ChevronLeft size={18} />
            </button>
            <h2>
              {settings.calendarView === 'year'
                ? cursorYear
                : settings.calendarView === 'week'
                ? `Week of ${weekCells[0].key.slice(5)} (${cursorYear})`
                : `${MONTH_NAMES[cursorMonth]} ${cursorYear}`}
            </h2>
            <button type="button" className="period-chevron" disabled={!canStepForward} onClick={() => stepMonth(1)}>
              <ChevronRight size={18} />
            </button>
          </div>

          {settings.calendarView === 'year' ? (
            <div className="cal-year-mini-list">
              {MONTH_NAMES.map((mName, mIdx) => {
                const dim = new Date(cursorYear, mIdx + 1, 0).getDate();
                return (
                  <div key={mName} className="cal-mini-month">
                    <h3>{mName}</h3>
                    <div className="cal-mini-dots">
                      {Array.from({ length: dim }, (_, i) => {
                        const k = dateKey(cursorYear, mIdx, i + 1);
                        const isFut = k > todayStr;
                        const has = (byDate.get(k)?.length || 0) > 0;
                        return (
                          <button
                            key={k}
                            type="button"
                            disabled={isFut}
                            className={`cal-mini-day ${has ? 'has-entry' : ''} ${isFut ? 'future-day' : ''}`}
                            title={isFut ? 'Future date — unavailable until that day arrives' : k}
                            onClick={() => {
                              if (isFut) return;
                              setSelectedDay(k);
                              setCursorMonth(mIdx);
                              void onUpdateSettings({ calendarView: 'month' });
                            }}
                          >
                            {i + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              <div className="cal-ring-weekdays">
                {orderedWeekdays.map((wd) => (
                  <div key={wd}>{wd}</div>
                ))}
              </div>
              <div className="cal-ring-grid">
                {(settings.calendarView === 'week' ? weekCells : monthCells).map((cell) => {
                  const list = byDate.get(cell.key) || [];
                  const isFuture = cell.key > todayStr;
                  const hasLockedEntry =
                    !isFuture &&
                    list.some((e) => e.isEntryLocked || (lockedSet.has(e.id) && !unlockedSet.has(e.id)));
                  const allLocked = list.length > 0 && list.every((e) => e.isEntryLocked || (lockedSet.has(e.id) && !unlockedSet.has(e.id)));
                  const moodEntry = list.find(
                    (e) => e.mood !== null && !(e.isEntryLocked || (lockedSet.has(e.id) && !unlockedSet.has(e.id)))
                  );
                  const isSel = cell.key === selectedDay;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      disabled={isFuture}
                      title={
                        isFuture
                          ? 'Future date — unavailable until that day arrives'
                          : hasLockedEntry
                          ? 'Contains locked entry'
                          : undefined
                      }
                      className={`cal-ring-cell ${cell.muted ? 'muted' : ''} ${isSel ? 'selected' : ''} ${cell.key === todayStr ? 'today' : ''} ${allLocked ? 'day-locked' : ''} ${isFuture ? 'future-day' : ''}`}
                      onClick={() => {
                        if (isFuture) return;
                        setSelectedDay(cell.key);
                        setSlideDir(null);
                        const sorted = [...(byDate.get(cell.key) || [])];
                        sorted.sort((a, b) => (sortAsc ? a.entryDate.localeCompare(b.entryDate) : b.entryDate.localeCompare(a.entryDate)));
                        setSelectedEntryId(sorted[0]?.id ?? null);
                      }}
                    >
                      <span className="cal-ring-num">{cell.day}</span>
                      <span className={`cal-ring-circle ${list.length > 0 ? 'filled' : ''}`}>
                        {allLocked ? (
                          <Lock size={13} style={{ color: 'var(--accent)' }} />
                        ) : settings.trackMood && moodEntry?.mood ? (
                          <MoodIcon mood={moodEntry.mood} styleIndex={settings.moodStyle} size={22} />
                        ) : list.length > 0 ? (
                          <span className="cal-count-dot" />
                        ) : null}
                        {hasLockedEntry && !allLocked && (
                          <span className="cal-lock-dot" title="Includes locked entry">
                            <Lock size={8} />
                          </span>
                        )}
                        {list.length > 1 && (
                          <span className="cal-multi-badge" title={`${list.length} entries on ${cell.key}`}>
                            {list.length > 9 ? '9+' : list.length}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Day Entry List directly below Calendar (individual per-entry locks!) */}
          <div className="cal-day-entries">
            <div className="cal-day-list-head">
              <span>
                {dayEntries.length} {dayEntries.length === 1 ? 'page' : 'pages'}
              </span>
              {!isSelectedDayFuture && !isSelectedDayPastReadOnly && (
                <button
                  type="button"
                  className="daylock-link-btn"
                  onClick={() => void startQuickEntry(null)}
                >
                  + Add page
                </button>
              )}
            </div>
            {dayEntries.length === 0 ? (
              <p className="settings-desc" style={{ padding: '8px 4px', textAlign: 'center' }}>
                No pages on {selectedDay}
              </p>
            ) : (
              dayEntries.map((e) => {
                const isProtected = lockedSet.has(e.id);
                const isLocked = Boolean(e.isEntryLocked || (isProtected && !unlockedSet.has(e.id)));
                const isSessionUnlocked = isProtected && unlockedSet.has(e.id);
                if (isLocked) {
                  return (
                    <div
                      key={e.id}
                      role="button"
                      tabIndex={0}
                      className={`entry-card locked-card ${e.id === selectedEntryId ? 'selected' : ''}`}
                      onClick={() => {
                        setSlideDir(null);
                        setSelectedEntryId(e.id);
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          setSlideDir(null);
                          setSelectedEntryId(e.id);
                        }
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, minWidth: 0 }}>
                          <Lock size={13} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {e.title?.trim() || 'Locked page'}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="entry-card-lock-btn"
                          title="Unlock page"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onUnlockEntry(e);
                          }}
                        >
                          <Unlock size={12.5} />
                        </button>
                      </div>
                      <p className="entry-card-excerpt" style={{ marginTop: 4 }}>
                        Tap to unlock this page.
                      </p>
                      <span className="entry-card-date">{entryLocalTimeLabel(e.entryDate)}</span>
                    </div>
                  );
                }
                return (
                  <div
                    key={e.id}
                    role="button"
                    tabIndex={0}
                    className={`entry-card ${e.id === selectedEntryId ? 'selected' : ''}`}
                    onClick={() => {
                      setSlideDir(null);
                      setSelectedEntryId(e.id);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        setSlideDir(null);
                        setSelectedEntryId(e.id);
                      }
                    }}
                  >
                    <div className="entry-card-top">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {isSessionUnlocked && <Unlock size={12} style={{ color: 'var(--accent)' }} />}
                        {settings.trackMood && e.mood && <MoodIcon mood={e.mood} styleIndex={settings.moodStyle} size={20} />}
                      </span>
                      <button
                        type="button"
                        className={`entry-card-lock-btn ${isSessionUnlocked ? 'active' : ''}`}
                        title={isSessionUnlocked ? 'Re-lock page' : 'Lock this page'}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          if (isSessionUnlocked) onRelockEntry(e);
                          else onLockEntry(e);
                        }}
                      >
                        <Lock size={12} />
                      </button>
                    </div>
                    <p className="entry-card-title">{e.title || 'Untitled page'}</p>
                    {e.body && <p className="entry-card-excerpt">{e.body}</p>}
                    <span className="entry-card-date">{entryLocalTimeLabel(e.entryDate)}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Locked Entry Gate OR Empty Quick Actions OR Full Rich-Text Editor */}
        {activeEntry && activeIsLocked ? (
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
              navigateDayEntry(dx < 0 ? 1 : -1);
            }}
          >
            <div className="rich-toolbar">
              <div className="rich-toolbar-scroll">
                <button type="button" className="tb-btn" onClick={() => setSelectedEntryId(null)} title="Back">
                  <ChevronLeft size={15} />
                </button>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)', paddingLeft: 4 }}>
                  {selectedDay} • {entryLocalTimeLabel(activeEntry.entryDate)}
                </span>
              </div>
            </div>
            {activeIndex >= 0 && (
              <div className="entry-pager-bar" aria-label="Entry navigation">
                <button type="button" className="entry-pager-btn" disabled={backwardCount <= 0} onClick={() => navigateDayEntry(-1)}>
                  <ChevronLeft size={15} />
                  <span>Prev</span>
                  <span className="entry-pager-count">{backwardCount}</span>
                </button>
                <span className="entry-pager-pos" aria-live="polite">
                  {activeIndex + 1} / {dayEntries.length}
                </span>
                <button type="button" className="entry-pager-btn" disabled={forwardCount <= 0} onClick={() => navigateDayEntry(1)}>
                  <span className="entry-pager-count">{forwardCount}</span>
                  <span>Next</span>
                  <ChevronRight size={15} />
                </button>
              </div>
            )}
            <div className="cal-empty-actions" style={{ flex: 1 }}>
              <div className="locked-day-panel">
                <div className="locked-day-icon">
                  <Lock size={34} />
                </div>
                <h2>{activeEntry.title?.trim() || 'This page is locked'}</h2>
                <p className="settings-desc">
                  Unlock this page with your page-lock password to read or edit it. Other pages on {selectedDay} stay unlocked.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary" onClick={() => onUnlockEntry(activeEntry)}>
                    <Unlock size={15} /> Unlock page
                  </button>
                  <button type="button" className="btn" onClick={() => onRemoveEntryLock(activeEntry)}>
                    Remove lock
                  </button>
                </div>
                <button type="button" className="daylock-link-btn" onClick={onForgotEntryLock}>
                  Forgot lock password? Send reset code by email
                </button>
              </div>
            </div>
          </div>
        ) : !activeEntry ? (
          <div className="editor-pane cal-empty-actions">
            {isSelectedDayPastReadOnly ? (
              <div className="locked-day-panel">
                <div className="locked-day-icon">
                  <Lock size={30} />
                </div>
                <h2>Past date ({selectedDay})</h2>
                <p className="settings-desc">No entries recorded on this day. Unlock past-date editing to add one.</p>
                <button type="button" className="btn btn-primary" onClick={onUnlockPastEdit}>
                  <Unlock size={15} /> Unlock past-date editing
                </button>
              </div>
            ) : (
              <>
                <button type="button" className="btn btn-primary cal-cta-pill" disabled={isSelectedDayFuture} onClick={() => void startQuickEntry(null)}>
                  <Plus size={16} /> New page
                </button>
                <div className="cal-quick-row">
                  <button type="button" className="btn btn-sm" disabled={isSelectedDayFuture} onClick={() => void startQuickEntry('mood')}>
                    <SmilePlus size={15} /> Add mood
                  </button>
                  <button type="button" className="btn btn-sm" disabled={isSelectedDayFuture} onClick={() => void startQuickEntry('voice')}>
                    <Mic size={15} /> Voice note
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <RichEntryEditor
            entry={activeEntry}
            tags={tags}
            settings={settings}
            isDeleted={false}
            isEntryProtected={lockedSet.has(activeEntry.id)}
            entryIndex={activeIndex >= 0 ? activeIndex : undefined}
            entryTotal={activeIndex >= 0 ? dayEntries.length : undefined}
            slideDir={slideDir}
            onNavigatePrev={() => navigateDayEntry(-1)}
            onNavigateNext={() => navigateDayEntry(1)}
            onLockEntry={onLockEntry}
            onRelockEntry={onRelockEntry}
            onRemoveEntryLock={onRemoveEntryLock}
            isReadOnlyPast={isSelectedDayPastReadOnly}
            onUnlockPastEdit={onUnlockPastEdit}
            autoAction={autoAction}
            onAutoActionHandled={() => setAutoAction(null)}
            onBack={() => setSelectedEntryId(null)}
            onEntryUpdated={onEntryUpdated}
            onEntryDuplicated={(copy) => {
              onEntryDuplicated(copy);
              setSelectedEntryId(copy.id);
            }}
            onEntryRemoved={(id) => {
              onEntryRemoved(id);
              setSelectedEntryId(null);
            }}
            onEntryDeleted={onEntryDeleted}
            onRefreshAll={onRefreshAll}
            onOpenCreateTag={onOpenCreateTag}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
};
