import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Download, Lock, Printer, X } from 'lucide-react';
import {
  DIARY_PDF_THEMES,
  generateDiaryPdf,
  getExportablePages,
  openPrintableDiaryEdition,
  type DiaryLayoutMode,
  type DiaryPageFormat,
  type DiaryPaperPattern,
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
  const [themeId, setThemeId] = useState<DiaryPdfThemeId>('velvet');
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
  const [busy, setBusy] = useState(false);

  const selectedTheme = useMemo(
    () => DIARY_PDF_THEMES.find((t) => t.id === themeId) || DIARY_PDF_THEMES[0],
    [themeId]
  );

  const { included, excludedLocked } = useMemo(
    () => getExportablePages(entries, favoritesOnly),
    [entries, favoritesOnly]
  );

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

  const handleDownload = async () => {
    setBusy(true);
    try {
      const res = await generateDiaryPdf(entries, opts);
      onNotify(
        res.nonLatinWarning
          ? `Downloaded ${res.filename} (${res.pageCount} pages). Use Print Edition for non-Latin/emoji scripts.`
          : `Downloaded ${res.filename} (${res.pageCount} pages)`
      );
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not build diary PDF', true);
    } finally {
      setBusy(false);
    }
  };

  const handlePrintEdition = () => {
    try {
      openPrintableDiaryEdition(entries, opts);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not open print preview', true);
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

        {/* 6 Visual Cover + Inner Page Theme Cards */}
        <div className="diary-theme-grid" role="radiogroup" aria-label="Diary PDF themes">
          {DIARY_PDF_THEMES.map((theme) => {
            const active = theme.id === themeId;
            return (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`diary-theme-card ${active ? 'active' : ''}`}
                onClick={() => setThemeId(theme.id)}
              >
                <div className="diary-theme-spread">
                  {/* Cover miniature */}
                  <div
                    className="diary-mini-cover"
                    style={{
                      background: theme.coverBg,
                      color: theme.coverText,
                      borderColor: theme.coverBorder,
                    }}
                  >
                    <div className="diary-mini-frame" style={{ borderColor: theme.coverBorder }}>
                      <span className="diary-mini-crest" style={{ background: theme.coverAccent }} />
                      <span className="diary-mini-title" style={{ color: theme.coverText }}>Diary</span>
                      <span className="diary-mini-sub" style={{ color: theme.coverSub }} />
                    </div>
                  </div>
                  {/* Inner page miniature */}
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
              <option value="a5">A5 Diary Book (148 × 210 mm)</option>
              <option value="a4">A4 Full Page (210 × 297 mm)</option>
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
          <label><input type="checkbox" checked={includeSummary} onChange={(e) => setIncludeSummary(e.target.checked)} /> Summary page</label>
          <label><input type="checkbox" checked={includeMoodAndWeather} onChange={(e) => setIncludeMoodAndWeather(e.target.checked)} /> Mood &amp; weather</label>
          <label><input type="checkbox" checked={includeTags} onChange={(e) => setIncludeTags(e.target.checked)} /> Tags</label>
          <label><input type="checkbox" checked={includePageNumbers} onChange={(e) => setIncludePageNumbers(e.target.checked)} /> Page numbers</label>
          <label><input type="checkbox" checked={favoritesOnly} onChange={(e) => setFavoritesOnly(e.target.checked)} /> Favorites only</label>
        </div>

        <div className="diary-pdf-status-row">
          <span>
            Ready to export <strong>{included.length}</strong> {included.length === 1 ? 'page' : 'pages'} •{' '}
            {selectedTheme.name} ({previewPaper})
          </span>
          {excludedLocked > 0 && (
            <span className="diary-pdf-locked-note">
              <Lock size={12} /> {excludedLocked} locked {excludedLocked === 1 ? 'page' : 'pages'} excluded for privacy
            </span>
          )}
        </div>

        <div className="diary-pdf-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || included.length === 0}
            onClick={handlePrintEdition}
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
              disabled={busy || included.length === 0}
              onClick={() => void handleDownload()}
            >
              <Download size={14} /> {busy ? 'Building PDF…' : 'Download PDF'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
