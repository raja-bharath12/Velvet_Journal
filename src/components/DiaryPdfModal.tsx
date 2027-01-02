import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Download, Eye, EyeOff, Lock, Printer, ShieldCheck, X } from 'lucide-react';
import { api } from '../api';
import {
  DIARY_PDF_CATEGORIES,
  DIARY_PDF_THEMES,
  generateDiaryPdf,
  getExportablePages,
  openPrintableDiaryEdition,
  type DiaryLayoutMode,
  type DiaryPageFormat,
  type DiaryPaperPattern,
  type DiaryPdfThemeCategory,
  type DiaryPdfThemeId,
} from '../diaryPdf';
import type { Entry } from '../types';

interface DiaryPdfModalProps {
  open: boolean;
  entries: Entry[];
  defaultAuthor?: string;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const DiaryPdfModal: React.FC<DiaryPdfModalProps> = ({
  open,
  entries,
  defaultAuthor = '',
  onClose,
  onNotify,
}) => {
  const [themeId, setThemeId] = useState<DiaryPdfThemeId>(() => {
    try {
      const saved = localStorage.getItem('vj_pdf_theme') as DiaryPdfThemeId | null;
      if (saved && DIARY_PDF_THEMES.some((t) => t.id === saved)) return saved;
    } catch {
      // ignore storage read error
    }
    return 'imperial-scroll';
  });
  const [categoryFilter, setCategoryFilter] = useState<'all' | DiaryPdfThemeCategory>('all');
  const [title, setTitle] = useState('My Velvet Journal');
  const [subtitle, setSubtitle] = useState(defaultAuthor ? `Written by ${defaultAuthor}` : '');
  const [paperPattern, setPaperPattern] = useState<DiaryPaperPattern>('default');
  const [pageFormat, setPageFormat] = useState<DiaryPageFormat>('a5');
  const [layoutMode, setLayoutMode] = useState<DiaryLayoutMode>('per-entry');
  const [sortOrder, setSortOrder] = useState<'oldest' | 'newest'>('oldest');
  const [includeCover, setIncludeCover] = useState(true);
  const [includeSummary, setIncludeSummary] = useState(true);
  const [includeMoodAndWeather, setIncludeMoodAndWeather] = useState(true);
  const [includeTags, setIncludeTags] = useState(true);
  const [includePageNumbers, setIncludePageNumbers] = useState(true);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  // Ephemeral locked-page export choice: pages ALWAYS stay locked inside the diary UI!
  const [exportScope, setExportScope] = useState<'unlocked' | 'all'>('unlocked');
  const [lockPassword, setLockPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwError, setPwError] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedTheme = useMemo(
    () => DIARY_PDF_THEMES.find((t) => t.id === themeId) || DIARY_PDF_THEMES[0],
    [themeId]
  );

  const visibleThemes = useMemo(
    () =>
      categoryFilter === 'all'
        ? DIARY_PDF_THEMES
        : DIARY_PDF_THEMES.filter((t) => t.category === categoryFilter),
    [categoryFilter]
  );

  const { included, excludedLocked } = useMemo(
    () => getExportablePages(entries, favoritesOnly),
    [entries, favoritesOnly]
  );

  const allActiveCount = useMemo(
    () => entries.filter((e) => !e.deletedAt && (!favoritesOnly || e.isFavorite)).length,
    [entries, favoritesOnly]
  );

  const selectTheme = (id: DiaryPdfThemeId) => {
    setThemeId(id);
    try {
      localStorage.setItem('vj_pdf_theme', id);
    } catch {
      // ignore storage write error
    }
  };

  // Clear password from memory whenever modal closes or scope switches back to unlocked-only
  useEffect(() => {
    if (!open) {
      setLockPassword('');
      setShowPw(false);
      setPwError('');
      setExportScope('unlocked');
    }
  }, [open]);

  useEffect(() => {
    if (exportScope !== 'all') {
      setLockPassword('');
      setPwError('');
      setShowPw(false);
    }
  }, [exportScope]);

  // If the user has ONLY locked pages (0 unlocked), gently pre-select "all" choice so they see what to do
  useEffect(() => {
    if (open && included.length === 0 && excludedLocked > 0) {
      setExportScope('all');
    }
  }, [open, included.length, excludedLocked]);

  if (!open) return null;

  const opts = {
    themeId,
    title: title.trim() || 'My Velvet Journal',
    subtitle: subtitle.trim(),
    paperPattern,
    pageFormat,
    layoutMode,
    sortOrder,
    includeCover,
    includeSummary,
    includeMoodAndWeather,
    includeTags,
    includePageNumbers,
    favoritesOnly,
  };

  const canExport =
    exportScope === 'all' && excludedLocked > 0
      ? allActiveCount > 0 && lockPassword.length > 0
      : included.length > 0;

  const resolvePagesForExport = async (): Promise<Entry[] | null> => {
    if (exportScope !== 'all' || excludedLocked === 0) {
      return entries;
    }
    if (!lockPassword) {
      setPwError('Enter your page-lock password to include locked pages in this PDF.');
      return null;
    }
    setPwError('');
    const res = await api.getDiaryPagesForPdfExport(lockPassword);
    return res.entries;
  };

  const handleDownload = async () => {
    setBusy(true);
    setPwError('');
    try {
      const targetEntries = await resolvePagesForExport();
      if (!targetEntries) return;
      const res = await generateDiaryPdf(targetEntries, opts);
      const locationNote = res.savedPath ? ` — saved to ${res.savedPath}` : '';
      onNotify(
        res.nonLatinWarning
          ? `Saved ${res.filename} (${res.pageCount} pages)${locationNote}. Use Print / Full Unicode for emojis & non-Latin scripts.`
          : exportScope === 'all' && excludedLocked > 0
          ? `Saved ${res.filename} (${res.pageCount} pages)${locationNote} — locked pages remain locked in your diary.`
          : `Saved ${res.filename} (${res.pageCount} pages)${locationNote}`
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not build diary PDF';
      if (exportScope === 'all' && excludedLocked > 0) setPwError(msg);
      else onNotify(msg, true);
    } finally {
      // Never retain password after export attempt
      setLockPassword('');
      setShowPw(false);
      setBusy(false);
    }
  };

  const handlePrintEdition = async () => {
    setBusy(true);
    setPwError('');
    try {
      const targetEntries = await resolvePagesForExport();
      if (!targetEntries) return;
      await openPrintableDiaryEdition(targetEntries, opts);
      if (exportScope === 'all' && excludedLocked > 0) {
        onNotify('Opened printable edition — locked pages remain locked in your diary.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not open print preview';
      if (exportScope === 'all' && excludedLocked > 0) setPwError(msg);
      else onNotify(msg, true);
    } finally {
      setLockPassword('');
      setShowPw(false);
      setBusy(false);
    }
  };

  const previewPaper = paperPattern === 'default' ? selectedTheme.defaultPaper : paperPattern;

  return (
    <div className="modal-backdrop" style={{ zIndex: 230 }} onClick={() => !busy && onClose()}>
      <div
        className="modal-card diary-pdf-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="diary-pdf-title"
      >
        <div className="diary-pdf-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span className="diary-pdf-head-icon" aria-hidden="true">
              <BookOpen size={19} />
            </span>
            <div>
              <h2 id="diary-pdf-title" style={{ margin: 0, fontSize: 18 }}>
                Download your diary
              </h2>
              <p className="settings-desc" style={{ margin: 0 }}>
                Choose a book cover &amp; inner page theme — generated privately as a PDF on your device.
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        {/* Live Selected Theme Preview (clearly visible on mobile & desktop) */}
        <div className="diary-live-preview" aria-live="polite">
          <div
            className="diary-live-cover"
            style={{
              background: selectedTheme.coverBg,
              color: selectedTheme.coverText,
              borderColor: selectedTheme.coverBorder,
              fontFamily: selectedTheme.fontFamily === 'times' ? 'Georgia, serif' : undefined,
            }}
          >
            <div className="diary-live-frame" style={{ borderColor: selectedTheme.coverBorder }}>
              {selectedTheme.coverLabel && (
                <span className="diary-live-kicker" style={{ color: selectedTheme.coverSub }}>
                  {selectedTheme.coverLabel}
                </span>
              )}
              <span
                className="diary-live-emblem"
                style={{ color: selectedTheme.coverAccent }}
                aria-hidden="true"
              >
                {selectedTheme.emblem === 'crown'
                  ? '♛'
                  : selectedTheme.emblem === 'bow'
                  ? '∞'
                  : selectedTheme.emblem === 'blossom'
                  ? '✿'
                  : selectedTheme.emblem === 'moon'
                  ? '☾'
                  : selectedTheme.emblem === 'arch'
                  ? '⌂'
                  : selectedTheme.emblem === 'papyrus'
                  ? '▲'
                  : selectedTheme.emblem === 'grid'
                  ? '▦'
                  : selectedTheme.emblem === 'wave'
                  ? '≈'
                  : '✦'}
              </span>
              <strong className="diary-live-title" style={{ color: selectedTheme.coverText }}>
                {title.trim() || 'My Velvet Journal'}
              </strong>
              {subtitle.trim() && (
                <span className="diary-live-sub" style={{ color: selectedTheme.coverSub }}>
                  {subtitle.trim()}
                </span>
              )}
            </div>
          </div>
          <div
            className={`diary-live-page pattern-${previewPaper}`}
            style={{
              backgroundColor: selectedTheme.pageBg,
              borderColor: selectedTheme.pageBorder,
              color: selectedTheme.pageText,
              ['--mini-line' as string]: selectedTheme.pageLine,
            }}
          >
            <span className="diary-live-page-badge" style={{ background: selectedTheme.chipBg, color: selectedTheme.chipText }}>
              {selectedTheme.name} • {previewPaper}
            </span>
            <span className="diary-live-page-date" style={{ color: selectedTheme.pageAccent }}>
              Sample inner page
            </span>
            <p className="diary-live-page-text" style={{ color: selectedTheme.pageMuted }}>
              {selectedTheme.tagline}
            </p>
          </div>
        </div>

        {/* Theme Category Tabs */}
        <div className="diary-theme-cats" role="tablist" aria-label="Diary theme categories">
          {DIARY_PDF_CATEGORIES.map((cat) => {
            const count =
              cat.id === 'all'
                ? DIARY_PDF_THEMES.length
                : DIARY_PDF_THEMES.filter((t) => t.category === cat.id).length;
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`diary-cat-pill ${active ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.label} <span className="diary-cat-count">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Visual Cover + Inner Page Theme Cards */}
        <div className="diary-theme-grid" role="radiogroup" aria-label="Diary PDF themes">
          {visibleThemes.map((theme) => {
            const active = theme.id === themeId;
            return (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`diary-theme-card ${active ? 'active' : ''}`}
                onClick={() => selectTheme(theme.id)}
              >
                <div className="diary-theme-spread">
                  <div
                    className="diary-mini-cover"
                    style={{
                      background: theme.coverBg,
                      color: theme.coverText,
                      borderColor: theme.coverBorder,
                    }}
                  >
                    <div className="diary-mini-frame" style={{ borderColor: theme.coverBorder }}>
                      <span
                        className={`diary-mini-crest emblem-${theme.emblem}`}
                        style={{ background: theme.coverAccent, color: theme.coverAccent }}
                        aria-hidden="true"
                      >
                        {theme.emblem === 'crown'
                          ? '♛'
                          : theme.emblem === 'bow'
                          ? '∞'
                          : theme.emblem === 'blossom'
                          ? '✿'
                          : theme.emblem === 'moon'
                          ? '☾'
                          : theme.emblem === 'arch'
                          ? '⌂'
                          : theme.emblem === 'papyrus'
                          ? '▲'
                          : theme.emblem === 'grid'
                          ? '▦'
                          : theme.emblem === 'wave'
                          ? '≈'
                          : ''}
                      </span>
                      <span className="diary-mini-title" style={{ color: theme.coverText }}>Diary</span>
                      <span className="diary-mini-sub" style={{ color: theme.coverSub }} />
                    </div>
                  </div>
                  <div
                    className={`diary-mini-page pattern-${theme.defaultPaper}`}
                    style={{
                      backgroundColor: theme.pageBg,
                      borderColor: theme.pageBorder,
                      ['--mini-line' as string]: theme.pageLine,
                      ['--mini-accent' as string]: theme.pageAccent,
                    }}
                  >
                    <span className="diary-mini-date" style={{ background: theme.pageAccent }} />
                    <span className="diary-mini-heading" style={{ background: theme.pageText }} />
                    <span className="diary-mini-copy" style={{ background: theme.pageMuted }} />
                    <span className="diary-mini-copy short" style={{ background: theme.pageMuted }} />
                  </div>
                </div>
                <div className="diary-theme-meta">
                  <div>
                    <div className="diary-theme-name">{theme.name}</div>
                    <div className="diary-theme-tag">{theme.tagline}</div>
                  </div>
                  {active && (
                    <span className="diary-theme-check" aria-hidden="true">
                      <Check size={13} />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Cover Text & Layout Options */}
        <div className="diary-pdf-options-grid">
          <label className="diary-pdf-field">
            <span>Cover title</span>
            <input
              type="text"
              className="pd-input"
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="My Velvet Journal"
            />
          </label>
          <label className="diary-pdf-field">
            <span>Author / subtitle</span>
            <input
              type="text"
              className="pd-input"
              maxLength={60}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Written by Your Name"
            />
          </label>
          <label className="diary-pdf-field">
            <span>Inner page paper</span>
            <select
              className="pd-select"
              value={paperPattern}
              onChange={(e) => setPaperPattern(e.target.value as DiaryPaperPattern)}
            >
              <option value="default">Theme default ({selectedTheme.defaultPaper})</option>
              <option value="lined">Ruled lines</option>
              <option value="dots">Dot grid</option>
              <option value="blank">Clean blank</option>
            </select>
          </label>
          <label className="diary-pdf-field">
            <span>Book size</span>
            <select
              className="pd-select"
              value={pageFormat}
              onChange={(e) => setPageFormat(e.target.value as DiaryPageFormat)}
            >
              <option value="a6">A6 Pocket Diary (105 × 148 mm)</option>
              <option value="a5">A5 Diary Book (148 × 210 mm)</option>
              <option value="a4">A4 Full Page (210 × 297 mm)</option>
              <option value="letter">US Letter (216 × 279 mm)</option>
            </select>
          </label>
          <label className="diary-pdf-field">
            <span>Page layout</span>
            <select
              className="pd-select"
              value={layoutMode}
              onChange={(e) => setLayoutMode(e.target.value as DiaryLayoutMode)}
            >
              <option value="per-entry">One diary page per sheet</option>
              <option value="compact">Compact continuous flow</option>
            </select>
          </label>
          <label className="diary-pdf-field">
            <span>Order</span>
            <select
              className="pd-select"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'oldest' | 'newest')}
            >
              <option value="oldest">Oldest → Newest (Book order)</option>
              <option value="newest">Newest → Oldest</option>
            </select>
          </label>
        </div>

        <div className="diary-pdf-checks">
          <label><input type="checkbox" checked={includeCover} onChange={(e) => setIncludeCover(e.target.checked)} /> Cover page</label>
          <label><input type="checkbox" checked={includeSummary} onChange={(e) => setIncludeSummary(e.target.checked)} /> Mood chart &amp; year calendar (2 pages)</label>
          <label><input type="checkbox" checked={includeMoodAndWeather} onChange={(e) => setIncludeMoodAndWeather(e.target.checked)} /> Mood &amp; weather</label>
          <label><input type="checkbox" checked={includeTags} onChange={(e) => setIncludeTags(e.target.checked)} /> Tags</label>
          <label><input type="checkbox" checked={includePageNumbers} onChange={(e) => setIncludePageNumbers(e.target.checked)} /> Page numbers</label>
          <label><input type="checkbox" checked={favoritesOnly} onChange={(e) => setFavoritesOnly(e.target.checked)} /> Favorites only</label>
        </div>

        {/* Locked Pages Choice — One-shot password verification keeps pages LOCKED in the diary! */}
        {excludedLocked > 0 && (
          <div className="diary-pdf-scope-box" role="radiogroup" aria-label="Locked pages export option">
            <div className="diary-scope-title">
              <Lock size={14} style={{ color: 'var(--accent)' }} />
              <span>
                You have <strong>{excludedLocked}</strong> locked {excludedLocked === 1 ? 'page' : 'pages'}. Choose what to include:
              </span>
            </div>
            <label className={`diary-scope-option ${exportScope === 'unlocked' ? 'active' : ''}`}>
              <input
                type="radio"
                name="diary_pdf_scope"
                checked={exportScope === 'unlocked'}
                onChange={() => setExportScope('unlocked')}
              />
              <div>
                <strong>Unlocked pages only ({included.length})</strong>
                <span>Excludes locked pages completely. No password needed.</span>
              </div>
            </label>
            <label className={`diary-scope-option ${exportScope === 'all' ? 'active' : ''}`}>
              <input
                type="radio"
                name="diary_pdf_scope"
                checked={exportScope === 'all'}
                onChange={() => setExportScope('all')}
              />
              <div>
                <strong>All pages including locked ({included.length + excludedLocked})</strong>
                <span>Verify your page-lock password for this PDF only.</span>
              </div>
            </label>

            {exportScope === 'all' && (
              <div className="diary-scope-pw">
                <div className="daylock-pw-wrap">
                  <input
                    type="text"
                    name="vj_pdf_unlock_val"
                    autoComplete="off"
                    aria-autocomplete="none"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-bwignore="true"
                    data-form-type="other"
                    className={`pd-input ${showPw ? '' : 'secret-mask-input'}`}
                    placeholder="Enter page-lock password to verify"
                    value={lockPassword}
                    onChange={(e) => {
                      setLockPassword(e.target.value);
                      if (pwError) setPwError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && canExport && !busy) void handleDownload();
                    }}
                  />
                  <button
                    type="button"
                    className="daylock-eye-btn"
                    onClick={() => setShowPw((v) => !v)}
                    title={showPw ? 'Hide password' : 'Show password'}
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <span className="diary-scope-shield">
                  <ShieldCheck size={13} /> Pages stay strictly locked inside your diary — verified only for this one-time PDF download.
                </span>
                {pwError && <p className="error-text" style={{ margin: 0 }}>{pwError}</p>}
              </div>
            )}
          </div>
        )}

        <div className="diary-pdf-status-row">
          <span>
            {exportScope === 'all' && excludedLocked > 0 ? (
              <>
                Ready to verify &amp; export <strong>{allActiveCount}</strong> {allActiveCount === 1 ? 'page' : 'pages'} •{' '}
                {selectedTheme.name} ({previewPaper})
              </>
            ) : (
              <>
                Ready to export <strong>{included.length}</strong> {included.length === 1 ? 'page' : 'pages'} •{' '}
                {selectedTheme.name} ({previewPaper})
              </>
            )}
          </span>
          {excludedLocked > 0 && (
            <span className="diary-pdf-locked-note">
              <Lock size={12} />{' '}
              {exportScope === 'all'
                ? `${excludedLocked} locked ${excludedLocked === 1 ? 'page' : 'pages'} remain locked in diary`
                : `${excludedLocked} locked ${excludedLocked === 1 ? 'page' : 'pages'} excluded`}
            </span>
          )}
        </div>

        <div className="diary-pdf-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !canExport}
            onClick={() => void handlePrintEdition()}
            title="Uses browser Print → Save as PDF (best for emojis & non-Latin languages)"
          >
            <Printer size={14} /> Print / Full Unicode
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy || !canExport}
              onClick={() => void handleDownload()}
            >
              <Download size={14} />{' '}
              {busy
                ? 'Building PDF…'
                : exportScope === 'all' && excludedLocked > 0
                ? 'Verify & Download PDF'
                : 'Download PDF'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
