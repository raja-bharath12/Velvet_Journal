import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ImagePlus, Lock, Mic, Plus, SmilePlus, Unlock } from 'lucide-react';
import { t } from '../constants';
import type { Entry, Settings, Tag } from '../types';
import { MoodIcon } from './MoodIcon';
import { RichEntryEditor } from './RichEntryEditor';

interface CalendarViewProps {
  entries: Entry[];
  tags: Tag[];
  settings: Settings;
  lockedDates: string[];
  unlockedDates: string[];
  pastEditLockEnabled: boolean;
  pastEditUnlocked: boolean;
  onUpdateSettings: (patch: Partial<Settings>) => Promise<void>;
  onCreateEntryForDate: (dateKey: string) => Promise<Entry | null>;
  onLockDay: (dateKey: string) => Promise<void>;
  onUnlockDay: (dateKey: string) => void;
  onRelockDay: (dateKey: string) => Promise<void>;
  onRemoveDayLock: (dateKey: string) => Promise<void>;
  onForgotDayLock: () => void;
  onUnlockPastEdit: () => void;
  onEntryUpdated: (entry: Entry) => void;
  onEntryDuplicated: (entry: Entry) => void;
  onEntryRemoved: (id: string) => void;
  onRefreshAll: () => Promise<void>;
  onOpenCreateTag: () => void;
  onPreviewImage: (url: string) => void;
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
  lockedDates,
  unlockedDates,
  pastEditLockEnabled,
  pastEditUnlocked,
  onUpdateSettings,
  onCreateEntryForDate,
  onLockDay,
  onUnlockDay,
  onRelockDay,
  onRemoveDayLock,
  onForgotDayLock,
  onUnlockPastEdit,
  onEntryUpdated,
  onEntryDuplicated,
  onEntryRemoved,
  onRefreshAll,
  onOpenCreateTag,
  onPreviewImage,
  onNotify,
}) => {
  const now = new Date();
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState<string>(dateKey(now.getFullYear(), now.getMonth(), now.getDate()));
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(false);
  const [autoAction, setAutoAction] = useState<'mood' | 'voice' | 'image' | null>(null);
  const todayStr = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const lockedSet = useMemo(() => new Set(lockedDates || []), [lockedDates]);
  const unlockedSet = useMemo(() => new Set(unlockedDates || []), [unlockedDates]);
  const isSelectedDayInLockedList = lockedSet.has(selectedDay);
  const isSelectedDayCurrentlyLocked = isSelectedDayInLockedList && !unlockedSet.has(selectedDay);
  const isSelectedDayUnlockedSession = isSelectedDayInLockedList && unlockedSet.has(selectedDay);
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

  const activeEntry = entries.find((e) => e.id === selectedEntryId) || null;

  const startQuickEntry = async (action: 'mood' | 'voice' | 'image' | null = null) => {
    if (isSelectedDayFuture) {
      onNotify('Future dates cannot be edited until that day arrives.', true);
      return;
    }
    if (isSelectedDayCurrentlyLocked) {
      onNotify(`Unlock ${selectedDay} first to add another entry on this date.`);
      onUnlockDay(selectedDay);
      return;
    }
    if (isSelectedDayPastReadOnly) {
      onNotify(`Unlock past-date editing to add an entry on ${selectedDay}.`);
      onUnlockPastEdit();
      return;
    }
    const created = await onCreateEntryForDate(selectedDay);
    if (created) {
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
            {dayEntries.length} {dayEntries.length === 1 ? 'entry' : 'entries'}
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
                  const isDayLocked = !isFuture && lockedSet.has(cell.key) && !unlockedSet.has(cell.key);
                  const isDaySessionUnlocked = !isFuture && lockedSet.has(cell.key) && unlockedSet.has(cell.key);
                  const moodEntry = isDayLocked ? null : list.find((e) => e.mood !== null);
                  const isSel = cell.key === selectedDay;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      disabled={isFuture}
                      title={isFuture ? 'Future date — unavailable until that day arrives' : undefined}
                      className={`cal-ring-cell ${cell.muted ? 'muted' : ''} ${isSel ? 'selected' : ''} ${cell.key === todayStr ? 'today' : ''} ${isDayLocked ? 'day-locked' : ''} ${isFuture ? 'future-day' : ''}`}
                      onClick={() => {
                        if (isFuture) return;
                        setSelectedDay(cell.key);
                        if (lockedSet.has(cell.key) && !unlockedSet.has(cell.key)) {
                          setSelectedEntryId(null);
                          return;
                        }
                        const sorted = [...(byDate.get(cell.key) || [])];
                        sorted.sort((a, b) => (sortAsc ? a.entryDate.localeCompare(b.entryDate) : b.entryDate.localeCompare(a.entryDate)));
                        setSelectedEntryId(sorted[0]?.id ?? null);
                      }}
                    >
                      <span className="cal-ring-num">{cell.day}</span>
                      <span className={`cal-ring-circle ${list.length > 0 || isDayLocked ? 'filled' : ''}`}>
                        {isDayLocked ? (
                          <Lock size={13} style={{ color: 'var(--accent)' }} />
                        ) : isDaySessionUnlocked ? (
                          <Unlock size={13} style={{ color: 'var(--accent)' }} />
                        ) : settings.trackMood && moodEntry?.mood ? (
                          <MoodIcon mood={moodEntry.mood} styleIndex={settings.moodStyle} size={22} />
                        ) : list.length > 0 ? (
                          <span className="cal-count-dot" />
                        ) : null}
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

          {/* Per-Day Lock Control Bar */}
          <div className="cal-lock-bar">
            <span className="cal-lock-date-label">
              {isSelectedDayCurrentlyLocked ? <Lock size={13} style={{ color: 'var(--accent)' }} /> : isSelectedDayUnlockedSession ? <Unlock size={13} style={{ color: 'var(--accent)' }} /> : null}
              {selectedDay}
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {isSelectedDayCurrentlyLocked ? (
                <button type="button" className="btn btn-sm btn-primary" onClick={() => onUnlockDay(selectedDay)}>
                  <Unlock size={12} /> Unlock
                </button>
              ) : isSelectedDayUnlockedSession ? (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => void onRelockDay(selectedDay)}>
                    <Lock size={12} /> Re-lock
                  </button>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => void onRemoveDayLock(selectedDay)}>
                    Remove lock
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-sm" onClick={() => void onLockDay(selectedDay)}>
                  <Lock size={12} /> Lock day
                </button>
              )}
            </div>
          </div>

          {/* Day Entry List directly below Calendar */}
          <div className="cal-day-entries">
            {isSelectedDayCurrentlyLocked ? (
              <button
                type="button"
                className="entry-card locked-card"
                onClick={() => onUnlockDay(selectedDay)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent)', fontSize: 12.5, fontWeight: 600 }}>
                  <Lock size={13} /> Locked day
                </div>
                <p className="entry-card-excerpt" style={{ marginTop: 4 }}>
                  {dayEntries.length > 0 ? `${dayEntries.length} hidden ${dayEntries.length === 1 ? 'entry' : 'entries'} — tap to unlock` : 'Tap to unlock this date'}
                </p>
              </button>
            ) : (
              <>
                <div className="cal-day-list-head">
                  <span>
                    {dayEntries.length} {dayEntries.length === 1 ? 'entry' : 'entries'}
                  </span>
                  {!isSelectedDayFuture && !isSelectedDayPastReadOnly && (
                    <button
                      type="button"
                      className="daylock-link-btn"
                      onClick={() => void startQuickEntry(null)}
                    >
                      + Add entry
                    </button>
                  )}
                </div>
                {dayEntries.length === 0 ? (
                  <p className="settings-desc" style={{ padding: '8px 4px', textAlign: 'center' }}>
                    No entries on {selectedDay}
                  </p>
                ) : (
                  dayEntries.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className={`entry-card ${e.id === selectedEntryId ? 'selected' : ''}`}
                      onClick={() => setSelectedEntryId(e.id)}
                    >
                      {settings.trackMood && e.mood && (
                        <div style={{ marginBottom: 2 }}>
                          <MoodIcon mood={e.mood} styleIndex={settings.moodStyle} size={20} />
                        </div>
                      )}
                      <p className="entry-card-title">{e.title || 'Untitled entry'}</p>
                      {e.body && <p className="entry-card-excerpt">{e.body}</p>}
                      <span className="entry-card-date">{entryLocalTimeLabel(e.entryDate)}</span>
                    </button>
                  ))
                )}
              </>
            )}
          </div>
        </div>

        {/* Right Pane: Locked Day Gate OR Empty Quick Actions OR Full Rich-Text Editor */}
        {isSelectedDayCurrentlyLocked ? (
          <div className="editor-pane cal-empty-actions">
            <div className="locked-day-panel">
              <div className="locked-day-icon">
                <Lock size={34} />
              </div>
              <h2>{selectedDay} is locked</h2>
              <p className="settings-desc">
                Entries, moods, tags, and photos from this date are hidden server-side until you enter your day-lock password.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary" onClick={() => onUnlockDay(selectedDay)}>
                  <Unlock size={15} /> Unlock day
                </button>
                <button type="button" className="btn" onClick={() => void onRemoveDayLock(selectedDay)}>
                  Remove lock
                </button>
              </div>
              <button type="button" className="daylock-link-btn" onClick={onForgotDayLock}>
                Forgot day-lock password? Send reset code by email
              </button>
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
                  <Plus size={16} /> New entry
                </button>
                <div className="cal-quick-row">
                  <button type="button" className="btn btn-sm" disabled={isSelectedDayFuture} onClick={() => void startQuickEntry('mood')}>
                    <SmilePlus size={15} /> Add mood
                  </button>
                  <button type="button" className="btn btn-sm" disabled={isSelectedDayFuture} onClick={() => void startQuickEntry('voice')}>
                    <Mic size={15} /> Voice note
                  </button>
                  <button type="button" className="btn btn-sm" disabled={isSelectedDayFuture} onClick={() => void startQuickEntry('image')}>
                    <ImagePlus size={15} /> Add images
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
            onRefreshAll={onRefreshAll}
            onOpenCreateTag={onOpenCreateTag}
            onPreviewImage={onPreviewImage}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
};
