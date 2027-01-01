import React, { useEffect, useState } from 'react';
import { ExternalLink, FileText, Flame, Globe, History, Lock, Mic, Pin, Plus, Star, Trash2, Unlock, X } from 'lucide-react';
import { api } from '../api';
import { t } from '../constants';
import type { Entry, HistoricalEvent, Settings, Tag } from '../types';
import { MoodIcon } from './MoodIcon';
import { RichEntryEditor } from './RichEntryEditor';

interface EntriesViewProps {
  mode: 'feed' | 'tag' | 'deleted';
  headerTitle: string;
  entries: Entry[];
  onThisDay: Entry[];
  tags: Tag[];
  settings: Settings;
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
  onRefreshAll: () => Promise<void>;
  onOpenCreateTag: () => void;
  onUnlockDay: (dateKey: string) => void;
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
  onRefreshAll,
  onOpenCreateTag,
  onUnlockDay,
  onNotify,
  filterDateLabel,
  onClearFilterDate,
}) => {
  const selected = entries.find((e) => e.id === selectedEntryId) || null;
  const [historyEvents, setHistoryEvents] = useState<HistoricalEvent[]>([]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [historyErr, setHistoryErr] = useState(false);
  const [hideHistory, setHideHistory] = useState(false);
  const lang = settings.language;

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

  const handleEmptyTrash = async () => {
    if (entries.length === 0) return;
    if (!window.confirm('Permanently delete all entries in trash?')) return;
    try {
      await api.emptyTrash();
      onSelectEntry(null);
      await onRefreshAll();
      onNotify('Trash emptied');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not empty trash', true);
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
            entries.length > 0 && (
              <button type="button" className="btn btn-sm btn-danger" onClick={() => void handleEmptyTrash()}>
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

      <div className={`split-pane ${selected ? 'has-mobile-editor' : ''}`}>
        <div className="entries-list-pane">
          <div className="entries-list-toolbar">
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            </span>
            {mode !== 'deleted' && (
              <button type="button" className="icon-btn" title={t(lang, 'newEntry')} onClick={() => void onCreateEntry()}>
                <Plus size={16} />
              </button>
            )}
          </div>

          <div className="entries-list-scroll">
            {/* Quick-start one-tap entry templates */}
            {mode === 'feed' && (
              <div className="template-chips-row" role="group" aria-label="Entry templates">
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
                <p>{mode === 'deleted' ? 'Trash is empty.' : 'No entries match yet. Tap New entry to start writing.'}</p>
              </div>
            ) : (
              entries.map((entry) => {
                if (entry.isDayLocked) {
                  const dk = entry.entryDate.slice(0, 10);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className="entry-card locked-card"
                      onClick={() => onUnlockDay(dk)}
                    >
                      <div className="entry-card-top">
                        <span className="entry-card-date">
                          <Lock size={12} style={{ color: 'var(--accent)' }} />
                          {formatCardDate(entry.entryDate, settings)}
                        </span>
                      </div>
                      <p className="entry-card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Lock size={13} style={{ color: 'var(--accent)' }} /> Locked day
                      </p>
                      <p className="entry-card-excerpt">Unlock {dk} with your day-lock password to read.</p>
                    </button>
                  );
                }
                const auds = entry.attachments.filter((a) => a.kind === 'audio' || a.mimeType.startsWith('audio/'));
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={`entry-card ${entry.id === selectedEntryId ? 'selected' : ''}`}
                    onClick={() => onSelectEntry(entry.id)}
                  >
                    <div className="entry-card-top">
                      <span className="entry-card-date">
                        {entry.isPinned && <Pin size={12} style={{ color: 'var(--accent)' }} />}
                        {entry.isFavorite && <Star size={12} fill="var(--accent)" style={{ color: 'var(--accent)' }} />}
                        {auds.length > 0 && <Mic size={12} style={{ color: 'var(--accent)' }} />}
                        {formatCardDate(entry.entryDate, settings)}
                      </span>
                      {settings.trackMood && entry.mood && <MoodIcon mood={entry.mood} styleIndex={settings.moodStyle} size={20} />}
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
                  </button>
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
                {mode === 'deleted'
                  ? 'Open an entry to read it before you restore it or delete it for good.'
                  : 'Select an entry or start a new rich-text note with mood, photos, or voice notes. Everything saves automatically.'}
              </p>
            </div>
          </div>
        ) : selected.isDayLocked ? (
          <div className="editor-pane cal-empty-actions">
            <div className="locked-day-panel">
              <div className="locked-day-icon">
                <Lock size={34} />
              </div>
              <h2>{selected.entryDate.slice(0, 10)} is locked</h2>
              <p className="settings-desc">
                Unlock this date with your day-lock password to view or edit it.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => onUnlockDay(selected.entryDate.slice(0, 10))}>
                <Unlock size={15} /> Unlock day
              </button>
            </div>
          </div>
        ) : (
          <RichEntryEditor
            entry={selected}
            tags={tags}
            settings={settings}
            isDeleted={mode === 'deleted'}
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
            onRefreshAll={onRefreshAll}
            onOpenCreateTag={onOpenCreateTag}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
};
