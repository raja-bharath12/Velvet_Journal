import { MOOD_META } from './constants';
import type { Entry } from './types';

export type DiaryPdfThemeCategory = 'royal' | 'pastel' | 'modern' | 'classic';

export type DiaryPdfThemeId =
  | 'velvet'
  | 'heirloom'
  | 'botanical'
  | 'forest'
  | 'ocean'
  | 'editorial'
  | 'imperial-scroll'
  | 'maharaja-palace'
  | 'medieval-manuscript'
  | 'egyptian-papyrus'
  | 'coquette-blush'
  | 'sakura-pearl'
  | 'lavender-dream'
  | 'peach-honey'
  | 'obsidian-neo'
  | 'nordic-sage'
  | 'cobalt-studio'
  | 'starry-night';

export type DiaryPaperPattern = 'default' | 'lined' | 'dots' | 'blank';
export type DiaryPageFormat = 'a5' | 'a4';
export type DiaryLayoutMode = 'per-entry' | 'compact';

export interface DiaryPdfTheme {
  id: DiaryPdfThemeId;
  category: DiaryPdfThemeCategory;
  name: string;
  tagline: string;
  coverLabel?: string;
  fontFamily: 'times' | 'helvetica' | 'courier';
  defaultPaper: 'lined' | 'dots' | 'blank';
  emblem:
    | 'diamond'
    | 'sprig'
    | 'petal'
    | 'compass'
    | 'wave'
    | 'minimal'
    | 'crown'
    | 'arch'
    | 'papyrus'
    | 'bow'
    | 'blossom'
    | 'moon'
    | 'grid';
  coverBg: string;
  coverText: string;
  coverSub: string;
  coverBorder: string;
  coverAccent: string;
  pageBg: string;
  pageText: string;
  pageMuted: string;
  pageAccent: string;
  pageLine: string;
  pageBorder: string;
  chipBg: string;
  chipText: string;
}

export const DIARY_PDF_CATEGORIES: Array<{ id: 'all' | DiaryPdfThemeCategory; label: string }> = [
  { id: 'all', label: 'All themes' },
  { id: 'royal', label: 'Ancient & Royal' },
  { id: 'pastel', label: 'Pastel & Aesthetic' },
  { id: 'modern', label: 'Modern' },
  { id: 'classic', label: 'Classic & Nature' },
];

export const DIARY_PDF_THEMES: DiaryPdfTheme[] = [
  // --- Ancient & Royal (Period of the King) ---
  {
    id: 'imperial-scroll',
    category: 'royal',
    name: "King's Royal Scroll",
    tagline: 'Mahogany leather, crown & parchment',
    coverLabel: 'ROYAL CHRONICLE',
    fontFamily: 'times',
    defaultPaper: 'lined',
    emblem: 'crown',
    coverBg: '#361f13',
    coverText: '#f5e4be',
    coverSub: '#d8b779',
    coverBorder: '#d9b15f',
    coverAccent: '#e7c676',
    pageBg: '#f6ebd4',
    pageText: '#332214',
    pageMuted: '#7a5d42',
    pageAccent: '#8e2424',
    pageLine: '#e2d0ad',
    pageBorder: '#c9ad7c',
    chipBg: '#ead8b8',
    chipText: '#6f1d1d',
  },
  {
    id: 'maharaja-palace',
    category: 'royal',
    name: 'Maharaja Gold',
    tagline: 'Imperial crimson velvet & palace gold',
    coverLabel: 'PALACE ARCHIVE',
    fontFamily: 'times',
    defaultPaper: 'lined',
    emblem: 'arch',
    coverBg: '#4a1220',
    coverText: '#fae8c1',
    coverSub: '#e2bd70',
    coverBorder: '#dfb452',
    coverAccent: '#f0ca6f',
    pageBg: '#fdf6e7',
    pageText: '#351b1b',
    pageMuted: '#7d5650',
    pageAccent: '#8a1c30',
    pageLine: '#e9d7b9',
    pageBorder: '#d2b27a',
    chipBg: '#f4e2c5',
    chipText: '#7a1628',
  },
  {
    id: 'medieval-manuscript',
    category: 'royal',
    name: 'Illuminated Tome',
    tagline: 'Aged vellum, gold & royal sapphire',
    coverLabel: 'CODEX EDITION',
    fontFamily: 'times',
    defaultPaper: 'lined',
    emblem: 'diamond',
    coverBg: '#25211a',
    coverText: '#f0e2c3',
    coverSub: '#c9b385',
    coverBorder: '#c59d4b',
    coverAccent: '#4870b5',
    pageBg: '#f4ecdb',
    pageText: '#2c251c',
    pageMuted: '#6f614d',
    pageAccent: '#284980',
    pageLine: '#dfd2b8',
    pageBorder: '#c1ab82',
    chipBg: '#e4decb',
    chipText: '#223e6d',
  },
  {
    id: 'egyptian-papyrus',
    category: 'royal',
    name: "Pharaoh's Papyrus",
    tagline: 'Sun-baked sand & lapis lazuli',
    coverLabel: 'ANCIENT EMPIRE',
    fontFamily: 'times',
    defaultPaper: 'lined',
    emblem: 'papyrus',
    coverBg: '#b89456',
    coverText: '#142b4d',
    coverSub: '#1e3c68',
    coverBorder: '#1b3d6e',
    coverAccent: '#1b3d6e',
    pageBg: '#f7edd6',
    pageText: '#2b2416',
    pageMuted: '#716143',
    pageAccent: '#1b4780',
    pageLine: '#e3d2ae',
    pageBorder: '#b89c67',
    chipBg: '#e9dfc4',
    chipText: '#163a6b',
  },

  // --- Aesthetic & Pastel (Soft, Dreamy, Girly Favorites) ---
  {
    id: 'coquette-blush',
    category: 'pastel',
    name: 'Coquette Ribbon',
    tagline: 'Ballet blush, bow & champagne rose',
    coverLabel: 'DEAR DIARY',
    fontFamily: 'times',
    defaultPaper: 'dots',
    emblem: 'bow',
    coverBg: '#f9e1e9',
    coverText: '#5e2338',
    coverSub: '#9a536c',
    coverBorder: '#d188a1',
    coverAccent: '#c46c8b',
    pageBg: '#fff8fa',
    pageText: '#43212f',
    pageMuted: '#996d7e',
    pageAccent: '#be5b7d',
    pageLine: '#efd5df',
    pageBorder: '#e6c1cf',
    chipBg: '#fae8ef',
    chipText: '#9c3e5f',
  },
  {
    id: 'sakura-pearl',
    category: 'pastel',
    name: 'Sakura Blossom',
    tagline: 'Cherry blossom silk & pearl mist',
    coverLabel: 'BLOOM JOURNAL',
    fontFamily: 'times',
    defaultPaper: 'dots',
    emblem: 'blossom',
    coverBg: '#fae8ee',
    coverText: '#4f2131',
    coverSub: '#8e5166',
    coverBorder: '#c57891',
    coverAccent: '#d97e9a',
    pageBg: '#fffcfd',
    pageText: '#3b242e',
    pageMuted: '#8f6977',
    pageAccent: '#bd5778',
    pageLine: '#eed7df',
    pageBorder: '#e2c4ce',
    chipBg: '#f8eaf0',
    chipText: '#943c59',
  },
  {
    id: 'lavender-dream',
    category: 'pastel',
    name: 'Lavender Dream',
    tagline: 'Pastel lilac cloud & crescent moon',
    coverLabel: 'DREAM LOG',
    fontFamily: 'times',
    defaultPaper: 'dots',
    emblem: 'moon',
    coverBg: '#e9dff8',
    coverText: '#3b2461',
    coverSub: '#6e529d',
    coverBorder: '#9779c8',
    coverAccent: '#825ec1',
    pageBg: '#fcfaff',
    pageText: '#2f2049',
    pageMuted: '#786694',
    pageAccent: '#734bb8',
    pageLine: '#e4daf4',
    pageBorder: '#d3c4ec',
    chipBg: '#efe9fa',
    chipText: '#5c3799',
  },
  {
    id: 'peach-honey',
    category: 'pastel',
    name: 'Peach Blossom',
    tagline: 'Warm coral cream & sunlit honey',
    coverLabel: 'SWEET NOTES',
    fontFamily: 'helvetica',
    defaultPaper: 'lined',
    emblem: 'blossom',
    coverBg: '#fde7da',
    coverText: '#662b1c',
    coverSub: '#a1533b',
    coverBorder: '#da8363',
    coverAccent: '#df7853',
    pageBg: '#fffaf6',
    pageText: '#3c251d',
    pageMuted: '#926d5f',
    pageAccent: '#c85d38',
    pageLine: '#f2dfd3',
    pageBorder: '#e6c9b8',
    chipBg: '#fbece3',
    chipText: '#9c4324',
  },

  // --- Modern & Sleek ---
  {
    id: 'obsidian-neo',
    category: 'modern',
    name: 'Obsidian Modern',
    tagline: 'Carbon matte cover & crisp silver',
    coverLabel: 'JOURNAL VOLUME',
    fontFamily: 'helvetica',
    defaultPaper: 'blank',
    emblem: 'grid',
    coverBg: '#111318',
    coverText: '#f8fafc',
    coverSub: '#94a3b8',
    coverBorder: '#64748b',
    coverAccent: '#38bdf8',
    pageBg: '#f8fafc',
    pageText: '#0f172a',
    pageMuted: '#64748b',
    pageAccent: '#0284c7',
    pageLine: '#e2e8f0',
    pageBorder: '#cbd5e1',
    chipBg: '#e2e8f0',
    chipText: '#0f172a',
  },
  {
    id: 'nordic-sage',
    category: 'modern',
    name: 'Nordic Minimal',
    tagline: 'Eucalyptus stone & calm Scandinavian',
    coverLabel: 'DAILY EDITION',
    fontFamily: 'helvetica',
    defaultPaper: 'dots',
    emblem: 'wave',
    coverBg: '#dbe4de',
    coverText: '#22332c',
    coverSub: '#4d675b',
    coverBorder: '#5f7a6c',
    coverAccent: '#486b5a',
    pageBg: '#f9fbf9',
    pageText: '#1e2c26',
    pageMuted: '#63786e',
    pageAccent: '#3a5d4c',
    pageLine: '#d8e2db',
    pageBorder: '#c4d2c9',
    chipBg: '#e7efe9',
    chipText: '#2d4d3e',
  },
  {
    id: 'cobalt-studio',
    category: 'modern',
    name: 'Cobalt Studio',
    tagline: 'Blueprint indigo & sharp geometry',
    coverLabel: 'STUDIO LOG',
    fontFamily: 'helvetica',
    defaultPaper: 'dots',
    emblem: 'grid',
    coverBg: '#1b3466',
    coverText: '#f1f5ff',
    coverSub: '#b8ccfa',
    coverBorder: '#9cb9f5',
    coverAccent: '#60a5fa',
    pageBg: '#f7f9fe',
    pageText: '#152544',
    pageMuted: '#5b6f96',
    pageAccent: '#1d4ed8',
    pageLine: '#d9e3f5',
    pageBorder: '#c1d1ee',
    chipBg: '#e4ecfc',
    chipText: '#1e40af',
  },

  // --- Classic, Velvet & Nature ---
  {
    id: 'velvet',
    category: 'classic',
    name: 'Midnight Velvet',
    tagline: 'Plum leather & gilded gold',
    fontFamily: 'times',
    defaultPaper: 'lined',
    emblem: 'diamond',
    coverBg: '#171024',
    coverText: '#f7f2e8',
    coverSub: '#c1b0dc',
    coverBorder: '#d4af37',
    coverAccent: '#b084f5',
    pageBg: '#fbf9fe',
    pageText: '#241a33',
    pageMuted: '#726588',
    pageAccent: '#7c3aed',
    pageLine: '#e6def4',
    pageBorder: '#d7cbe9',
    chipBg: '#efe9fa',
    chipText: '#5b21b6',
  },
  {
    id: 'heirloom',
    category: 'classic',
    name: 'Ivory Heirloom',
    tagline: 'Warm linen & fountain-pen serif',
    fontFamily: 'times',
    defaultPaper: 'lined',
    emblem: 'sprig',
    coverBg: '#f4ece0',
    coverText: '#2d1e17',
    coverSub: '#7b5e4c',
    coverBorder: '#9c6644',
    coverAccent: '#a0522d',
    pageBg: '#fdfaf3',
    pageText: '#2f241d',
    pageMuted: '#806d5e',
    pageAccent: '#9c522c',
    pageLine: '#e8dece',
    pageBorder: '#d6c7b2',
    chipBg: '#f3e8da',
    chipText: '#7c3f1d',
  },
  {
    id: 'botanical',
    category: 'classic',
    name: 'Rose Botanical',
    tagline: 'Dusty blush & pressed florals',
    fontFamily: 'times',
    defaultPaper: 'dots',
    emblem: 'petal',
    coverBg: '#f3dce1',
    coverText: '#4a2230',
    coverSub: '#824b5d',
    coverBorder: '#b26b7f',
    coverAccent: '#9d4d63',
    pageBg: '#fffbfc',
    pageText: '#3b262f',
    pageMuted: '#896674',
    pageAccent: '#a84d68',
    pageLine: '#ead2da',
    pageBorder: '#dfbfc9',
    chipBg: '#f8e9ee',
    chipText: '#8c3b55',
  },
  {
    id: 'forest',
    category: 'classic',
    name: 'Forest Leather',
    tagline: 'Emerald pine & antique copper',
    fontFamily: 'helvetica',
    defaultPaper: 'dots',
    emblem: 'compass',
    coverBg: '#132a22',
    coverText: '#f3ede0',
    coverSub: '#a8c2b7',
    coverBorder: '#c88b55',
    coverAccent: '#d6a374',
    pageBg: '#f6f8f3',
    pageText: '#1d2d25',
    pageMuted: '#5d7367',
    pageAccent: '#9a5f32',
    pageLine: '#cdd9ce',
    pageBorder: '#bfd0c2',
    chipBg: '#e4ede5',
    chipText: '#27513c',
  },
  {
    id: 'ocean',
    category: 'classic',
    name: 'Oceanic Linen',
    tagline: 'Slate navy & calm horizon',
    fontFamily: 'helvetica',
    defaultPaper: 'lined',
    emblem: 'wave',
    coverBg: '#142538',
    coverText: '#f2f7fc',
    coverSub: '#adc4db',
    coverBorder: '#8ab4d8',
    coverAccent: '#63a4db',
    pageBg: '#f7fafd',
    pageText: '#1c2d3f',
    pageMuted: '#5d748b',
    pageAccent: '#2563a8',
    pageLine: '#dce6f1',
    pageBorder: '#c9d9ea',
    chipBg: '#e5effa',
    chipText: '#1e4e85',
  },
  {
    id: 'starry-night',
    category: 'classic',
    name: 'Starry Midnight',
    tagline: 'Deep indigo sky & pale starlight',
    coverLabel: 'NIGHT JOURNAL',
    fontFamily: 'times',
    defaultPaper: 'dots',
    emblem: 'moon',
    coverBg: '#0d1530',
    coverText: '#f5f2e6',
    coverSub: '#c8c4a0',
    coverBorder: '#e2c972',
    coverAccent: '#f0da84',
    pageBg: '#f8f9fd',
    pageText: '#161f3d',
    pageMuted: '#5d688a',
    pageAccent: '#34498a',
    pageLine: '#d8deee',
    pageBorder: '#c2cce6',
    chipBg: '#e6ebf8',
    chipText: '#23356d',
  },
  {
    id: 'editorial',
    category: 'modern',
    name: 'Minimalist Print',
    tagline: 'Modern gallery book edition',
    fontFamily: 'helvetica',
    defaultPaper: 'blank',
    emblem: 'minimal',
    coverBg: '#ffffff',
    coverText: '#141414',
    coverSub: '#666666',
    coverBorder: '#18181b',
    coverAccent: '#18181b',
    pageBg: '#ffffff',
    pageText: '#18181b',
    pageMuted: '#71717a',
    pageAccent: '#18181b',
    pageLine: '#e4e4e7',
    pageBorder: '#d4d4d8',
    chipBg: '#f4f4f5',
    chipText: '#27272a',
  },
];

export interface DiaryPdfOptions {
  themeId: DiaryPdfThemeId;
  title: string;
  subtitle: string;
  paperPattern: DiaryPaperPattern;
  pageFormat: DiaryPageFormat;
  layoutMode: DiaryLayoutMode;
  sortOrder: 'oldest' | 'newest';
  includeCover: boolean;
  includeSummary: boolean;
  includeMoodAndWeather: boolean;
  includeTags: boolean;
  includePageNumbers: boolean;
  favoritesOnly: boolean;
}

interface ParsedBlock {
  kind: 'h1' | 'h2' | 'quote' | 'bullet' | 'numbered' | 'check' | 'hr' | 'p';
  text: string;
  index?: number;
  checked?: boolean;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Standard PDF core fonts only encode Latin-1 safely; strip unsupported emoji/control symbols gracefully.
function cleanPdfText(raw: string): string {
  return String(raw || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/[^\x09\x0a\x0d\x20-\x7e\u00a1-\u00ff]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function containsNonLatin(entries: Entry[]): boolean {
  const sample = entries
    .slice(0, 60)
    .map((e) => `${e.title || ''} ${e.body || ''}`)
    .join(' ');
  return /[\u0400-\u1fff\u3000-\u9fff\uac00-\ud7af]/.test(sample);
}

function parseEntryToBlocks(entry: Entry): ParsedBlock[] {
  const html = entry.bodyHtml && entry.bodyHtml.trim() ? entry.bodyHtml : '';
  if (!html || typeof DOMParser === 'undefined') {
    const lines = String(entry.body || '').split(/\r?\n/);
    return lines
      .map((l) => l.trim())
      .filter(Boolean)
      .map((text) => ({ kind: 'p' as const, text: cleanPdfText(text) }))
      .filter((b) => b.text.length > 0);
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks: ParsedBlock[] = [];

  const pushText = (kind: ParsedBlock['kind'], txt: string, extra?: Partial<ParsedBlock>) => {
    const cleaned = cleanPdfText(txt);
    if (!cleaned && kind !== 'hr') return;
    blocks.push({ kind, text: cleaned, ...extra });
  };

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushText('p', node.nodeValue || '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (tag === 'hr') {
      blocks.push({ kind: 'hr', text: '' });
      return;
    }
    if (tag === 'h1') {
      pushText('h1', el.textContent || '');
      return;
    }
    if (tag === 'h2' || tag === 'h3') {
      pushText('h2', el.textContent || '');
      return;
    }
    if (tag === 'blockquote') {
      pushText('quote', el.textContent || '');
      return;
    }
    if (tag === 'ul') {
      el.querySelectorAll(':scope > li').forEach((li) => pushText('bullet', li.textContent || ''));
      return;
    }
    if (tag === 'ol') {
      el.querySelectorAll(':scope > li').forEach((li, idx) => pushText('numbered', li.textContent || '', { index: idx + 1 }));
      return;
    }
    if (tag === 'div' && el.classList.contains('vj-check-line')) {
      const cb = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const checked = Boolean(cb?.hasAttribute('checked') || cb?.checked);
      pushText('check', el.textContent || '', { checked });
      return;
    }
    if (tag === 'br') return;
    if (tag === 'div' || tag === 'p') {
      const hasBlockChild = Array.from(el.children).some((ch) =>
        ['div', 'p', 'ul', 'ol', 'h1', 'h2', 'h3', 'blockquote', 'hr'].includes(ch.tagName.toLowerCase())
      );
      if (hasBlockChild) {
        Array.from(el.childNodes).forEach(walk);
      } else {
        pushText('p', el.textContent || '');
      }
      return;
    }
    pushText('p', el.textContent || '');
  };

  Array.from(doc.body.childNodes).forEach(walk);
  return blocks;
}

function formatFullDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatTimeShort(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

function formatMonthYear(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function formatShortSpan(entries: Entry[]): string {
  if (entries.length === 0) return '';
  const dates = entries.map((e) => e.entryDate).sort();
  const first = new Date(dates[0]);
  const last = new Date(dates[dates.length - 1]);
  if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime())) return '';
  const f = first.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const l = last.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  return f === l ? f : `${f} - ${l}`;
}

export function getExportablePages(entries: Entry[], favoritesOnly = false): {
  included: Entry[];
  excludedLocked: number;
} {
  let excludedLocked = 0;
  const included: Entry[] = [];
  for (const e of entries) {
    if (e.deletedAt) continue;
    if (e.isEntryLocked || e.isDayLocked) {
      excludedLocked += 1;
      continue;
    }
    if (favoritesOnly && !e.isFavorite) continue;
    included.push(e);
  }
  return { included, excludedLocked };
}

export async function generateDiaryPdf(
  entries: Entry[],
  options: DiaryPdfOptions
): Promise<{ filename: string; pageCount: number; nonLatinWarning: boolean }> {
  const { jsPDF } = await import('jspdf');
  const theme = DIARY_PDF_THEMES.find((t) => t.id === options.themeId) || DIARY_PDF_THEMES[0];
  const { included } = getExportablePages(entries, options.favoritesOnly);
  const ordered = [...included].sort((a, b) =>
    options.sortOrder === 'oldest'
      ? a.entryDate.localeCompare(b.entryDate)
      : b.entryDate.localeCompare(a.entryDate)
  );
  const nonLatinWarning = containsNonLatin(ordered);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: options.pageFormat,
    compress: true,
  });

  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const marginX = options.pageFormat === 'a5' ? 16 : 22;
  const marginTop = options.pageFormat === 'a5' ? 22 : 26;
  const marginBottom = options.pageFormat === 'a5' ? 18 : 22;
  const contentW = W - marginX * 2;
  const linePattern = options.paperPattern === 'default' ? theme.defaultPaper : options.paperPattern;

  const paintPaper = (headerRight = '') => {
    doc.setFillColor(...hexToRgb(theme.pageBg));
    doc.rect(0, 0, W, H, 'F');

    // Subtle paper pattern (ruled lines or dot grid)
    if (linePattern === 'lined') {
      doc.setDrawColor(...hexToRgb(theme.pageLine));
      doc.setLineWidth(0.18);
      for (let y = marginTop + 10; y < H - marginBottom - 2; y += 7.5) {
        doc.line(marginX, y, W - marginX, y);
      }
    } else if (linePattern === 'dots') {
      doc.setFillColor(...hexToRgb(theme.pageLine));
      for (let y = marginTop + 4; y < H - marginBottom; y += 6.5) {
        for (let x = marginX + 1; x < W - marginX; x += 6.5) {
          doc.circle(x, y, 0.3, 'F');
        }
      }
    }

    // Ornate double-border on royal inner pages; single hairline on others
    if (theme.category === 'royal') {
      doc.setDrawColor(...hexToRgb(theme.pageBorder));
      doc.setLineWidth(0.5);
      doc.rect(7.5, 7.5, W - 15, H - 15, 'S');
      doc.setLineWidth(0.2);
      doc.rect(9.8, 9.8, W - 19.6, H - 19.6, 'S');
      doc.setFillColor(...hexToRgb(theme.pageAccent));
      for (const [cx, cy] of [
        [7.5, 7.5],
        [W - 7.5, 7.5],
        [7.5, H - 7.5],
        [W - 7.5, H - 7.5],
      ]) {
        doc.circle(cx, cy, 0.9, 'F');
      }
    } else if (theme.id !== 'editorial') {
      doc.setDrawColor(...hexToRgb(theme.pageBorder));
      doc.setLineWidth(0.25);
      doc.rect(8, 8, W - 16, H - 16, 'S');
    }

    // Running top header
    doc.setFont(theme.fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...hexToRgb(theme.pageMuted));
    doc.text(cleanPdfText(options.title || 'Velvet Journal').toUpperCase(), marginX, 14.5);
    if (headerRight) {
      doc.text(cleanPdfText(headerRight), W - marginX, 14.5, { align: 'right' });
    }
    doc.setDrawColor(...hexToRgb(theme.pageBorder));
    doc.setLineWidth(0.25);
    doc.line(marginX, 16.5, W - marginX, 16.5);
  };

  const drawCoverEmblem = (cx: number, cy: number) => {
    doc.setDrawColor(...hexToRgb(theme.coverBorder));
    doc.setFillColor(...hexToRgb(theme.coverAccent));
    doc.setLineWidth(0.45);

    if (theme.emblem === 'diamond') {
      doc.line(cx, cy - 11, cx + 11, cy);
      doc.line(cx + 11, cy, cx, cy + 11);
      doc.line(cx, cy + 11, cx - 11, cy);
      doc.line(cx - 11, cy, cx, cy - 11);
      doc.line(cx, cy - 6.5, cx + 6.5, cy);
      doc.line(cx + 6.5, cy, cx, cy + 6.5);
      doc.line(cx, cy + 6.5, cx - 6.5, cy);
      doc.line(cx - 6.5, cy, cx, cy - 6.5);
      doc.circle(cx, cy, 1.4, 'F');
    } else if (theme.emblem === 'sprig' || theme.emblem === 'petal') {
      doc.line(cx, cy + 10, cx, cy - 9);
      for (const offset of [-5, -1, 3]) {
        doc.ellipse(cx - 4.2, cy + offset, 3.6, 1.6, 'S');
        doc.ellipse(cx + 4.2, cy + offset, 3.6, 1.6, 'S');
      }
      doc.circle(cx, cy - 10.5, 1.5, 'F');
    } else if (theme.emblem === 'compass') {
      doc.circle(cx, cy, 9.5, 'S');
      doc.line(cx, cy - 12, cx, cy + 12);
      doc.line(cx - 12, cy, cx + 12, cy);
      doc.line(cx - 6.5, cy - 6.5, cx + 6.5, cy + 6.5);
      doc.line(cx + 6.5, cy - 6.5, cx - 6.5, cy + 6.5);
      doc.circle(cx, cy, 2, 'F');
    } else if (theme.emblem === 'wave') {
      for (const dy of [-4, 0, 4]) {
        doc.line(cx - 14, cy + dy, cx - 7, cy + dy - 1.6);
        doc.line(cx - 7, cy + dy - 1.6, cx, cy + dy + 1.2);
        doc.line(cx, cy + dy + 1.2, cx + 7, cy + dy - 1.6);
        doc.line(cx + 7, cy + dy - 1.6, cx + 14, cy + dy);
      }
    } else if (theme.emblem === 'crown') {
      // Regal 3-point king's crown with velvet band & jewels
      doc.setLineWidth(0.55);
      doc.line(cx - 11, cy + 6, cx - 12, cy - 5);
      doc.line(cx - 12, cy - 5, cx - 5, cy + 1);
      doc.line(cx - 5, cy + 1, cx, cy - 10);
      doc.line(cx, cy - 10, cx + 5, cy + 1);
      doc.line(cx + 5, cy + 1, cx + 12, cy - 5);
      doc.line(cx + 12, cy - 5, cx + 11, cy + 6);
      doc.line(cx - 11, cy + 6, cx + 11, cy + 6);
      doc.rect(cx - 11, cy + 6, 22, 3.2, 'S');
      doc.circle(cx - 12, cy - 6.3, 1.2, 'F');
      doc.circle(cx, cy - 11.4, 1.5, 'F');
      doc.circle(cx + 12, cy - 6.3, 1.2, 'F');
      doc.circle(cx, cy + 7.6, 0.9, 'F');
    } else if (theme.emblem === 'arch') {
      // Royal palace arch with hanging star jewel
      doc.setLineWidth(0.5);
      doc.line(cx - 10, cy + 9, cx - 10, cy - 2);
      doc.line(cx + 10, cy + 9, cx + 10, cy - 2);
      doc.line(cx - 10, cy - 2, cx, cy - 11);
      doc.line(cx + 10, cy - 2, cx, cy - 11);
      doc.line(cx - 12, cy + 9, cx + 12, cy + 9);
      doc.line(cx, cy - 11, cx, cy - 3);
      doc.circle(cx, cy - 1, 2.2, 'S');
      doc.circle(cx, cy - 1, 0.9, 'F');
    } else if (theme.emblem === 'papyrus') {
      // Ancient sun-disc over stepped pyramid & horizon
      doc.setLineWidth(0.5);
      doc.circle(cx, cy - 6, 3.8, 'F');
      doc.line(cx - 13, cy + 7, cx + 13, cy + 7);
      doc.line(cx - 9, cy + 7, cx, cy - 2);
      doc.line(cx + 9, cy + 7, cx, cy - 2);
      doc.line(cx - 4.5, cy + 2.5, cx + 4.5, cy + 2.5);
    } else if (theme.emblem === 'bow') {
      // Delicate coquette ribbon bow
      doc.setLineWidth(0.5);
      doc.ellipse(cx - 6.5, cy - 1.5, 5.5, 3.2, 'S');
      doc.ellipse(cx + 6.5, cy - 1.5, 5.5, 3.2, 'S');
      doc.circle(cx, cy - 1.5, 2, 'F');
      doc.line(cx - 1, cy + 0.5, cx - 5.5, cy + 9);
      doc.line(cx + 1, cy + 0.5, cx + 5.5, cy + 9);
    } else if (theme.emblem === 'blossom') {
      // 5-petal sakura / peach blossom
      doc.setLineWidth(0.45);
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
        doc.circle(cx + Math.cos(a) * 5.2, cy + Math.sin(a) * 5.2, 3.3, 'S');
      }
      doc.circle(cx, cy, 1.8, 'F');
    } else if (theme.emblem === 'moon') {
      // Crescent moon & tiny stars
      doc.setLineWidth(0.4);
      doc.circle(cx - 1, cy, 7.5, 'F');
      doc.setFillColor(...hexToRgb(theme.coverBg));
      doc.circle(cx + 2.8, cy - 1.5, 6.4, 'F');
      doc.setFillColor(...hexToRgb(theme.coverAccent));
      doc.circle(cx + 8.5, cy - 6.5, 1.1, 'F');
      doc.circle(cx + 10.5, cy + 1.5, 0.7, 'F');
      doc.circle(cx - 10, cy - 7, 0.8, 'F');
    } else if (theme.emblem === 'grid') {
      // Sleek modern geometric grid mark
      doc.setLineWidth(0.5);
      doc.rect(cx - 8, cy - 8, 7, 7, 'S');
      doc.rect(cx + 1, cy - 8, 7, 7, 'F');
      doc.rect(cx - 8, cy + 1, 7, 7, 'S');
      doc.rect(cx + 1, cy + 1, 7, 7, 'S');
    } else {
      doc.setLineWidth(0.7);
      doc.line(cx - 14, cy, cx + 14, cy);
    }
  };

  let firstSheetUsed = false;
  const openNextSheet = (headerRight = '') => {
    if (firstSheetUsed) doc.addPage();
    firstSheetUsed = true;
    paintPaper(headerRight);
  };

  const titleClean = cleanPdfText(options.title || 'My Velvet Journal') || 'My Velvet Journal';
  const subtitleClean = cleanPdfText(options.subtitle || '');
  const spanLabel = formatShortSpan(ordered);

  // PAGE 1 — Full-bleed Book Cover
  if (options.includeCover) {
    firstSheetUsed = true;
    doc.setFillColor(...hexToRgb(theme.coverBg));
    doc.rect(0, 0, W, H, 'F');

    // Book spine shadow accent on the left edge
    if (theme.id !== 'editorial') {
      doc.setDrawColor(...hexToRgb(theme.coverBorder));
      doc.setLineWidth(0.6);
      doc.rect(10, 10, W - 20, H - 20, 'S');
      doc.setLineWidth(0.22);
      doc.rect(13.5, 13.5, W - 27, H - 27, 'S');
      // Corner ornament ticks
      for (const [x, y, sx, sy] of [
        [10, 10, 1, 1],
        [W - 10, 10, -1, 1],
        [10, H - 10, 1, -1],
        [W - 10, H - 10, -1, -1],
      ]) {
        doc.line(x + sx * 3.5, y + sy * 8, x + sx * 8, y + sy * 8);
        doc.line(x + sx * 8, y + sy * 3.5, x + sx * 8, y + sy * 8);
      }
      // Subtle vertical spine line
      doc.setLineWidth(0.25);
      doc.line(18, 10, 18, H - 10);
    } else {
      doc.setFillColor(...hexToRgb(theme.coverBorder));
      doc.rect(marginX, 24, contentW, 1.4, 'F');
      doc.rect(marginX, H - 28, contentW, 0.4, 'F');
    }

    drawCoverEmblem(W / 2, H * 0.34);

    doc.setFont(theme.fontFamily, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...hexToRgb(theme.coverSub));
    doc.text(theme.coverLabel || 'PERSONAL DIARY EDITION', W / 2, H * 0.45, { align: 'center' });

    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(options.pageFormat === 'a5' ? 24 : 32);
    doc.setTextColor(...hexToRgb(theme.coverText));
    const titleLines = doc.splitTextToSize(titleClean, contentW - 16);
    doc.text(titleLines, W / 2, H * 0.54, { align: 'center', lineHeightFactor: 1.2 });

    if (subtitleClean) {
      doc.setFont(theme.fontFamily, 'italic');
      doc.setFontSize(options.pageFormat === 'a5' ? 12 : 14);
      doc.setTextColor(...hexToRgb(theme.coverSub));
      doc.text(subtitleClean, W / 2, H * 0.54 + titleLines.length * 10 + 4, { align: 'center' });
    }

    // Bottom cover metadata
    const bottomY = H - 26;
    doc.setFont(theme.fontFamily, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...hexToRgb(theme.coverSub));
    const metaParts = [
      spanLabel || new Date().getFullYear().toString(),
      `${ordered.length} ${ordered.length === 1 ? 'Page' : 'Pages'}`,
    ];
    doc.text(metaParts.join('  |  '), W / 2, bottomY, { align: 'center' });
  }

  // PAGE 2 — Journal Overview / Summary Sheet
  if (options.includeSummary) {
    openNextSheet('Overview');
    let y = marginTop + 14;
    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(options.pageFormat === 'a5' ? 17 : 21);
    doc.setTextColor(...hexToRgb(theme.pageText));
    doc.text('About This Volume', marginX, y);
    y += 6;
    doc.setDrawColor(...hexToRgb(theme.pageAccent));
    doc.setLineWidth(0.7);
    doc.line(marginX, y, marginX + 26, y);
    y += 12;

    const totalWords = ordered.reduce((sum, e) => {
      const w = String(e.body || '').trim();
      return sum + (w ? w.split(/\s+/).length : 0);
    }, 0);
    const favCount = ordered.filter((e) => e.isFavorite).length;
    const moodCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let moodTotal = 0;
    for (const e of ordered) {
      if (e.mood && e.mood >= 1 && e.mood <= 5) {
        moodCounts[Math.round(e.mood)] += 1;
        moodTotal += 1;
      }
    }
    const tagCounts = new Map<string, number>();
    for (const e of ordered) {
      for (const tg of e.tags || []) {
        tagCounts.set(tg.name, (tagCounts.get(tg.name) || 0) + 1);
      }
    }
    const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

    const cardW = (contentW - 6) / 2;
    const cardH = 19;
    const statCards = [
      { label: 'Total Pages', value: String(ordered.length) },
      { label: 'Total Words', value: totalWords.toLocaleString() },
      { label: 'Favorite Pages', value: String(favCount) },
      { label: 'Date Span', value: spanLabel || 'Today' },
    ];
    statCards.forEach((sc, i) => {
      const cx = marginX + (i % 2) * (cardW + 6);
      const cy = y + Math.floor(i / 2) * (cardH + 5);
      doc.setFillColor(...hexToRgb(theme.chipBg));
      doc.setDrawColor(...hexToRgb(theme.pageBorder));
      doc.setLineWidth(0.2);
      doc.roundedRect(cx, cy, cardW, cardH, 2.5, 2.5, 'FD');
      doc.setFont(theme.fontFamily, 'bold');
      doc.setFontSize(sc.value.length > 12 ? 9.5 : 13);
      doc.setTextColor(...hexToRgb(theme.pageText));
      doc.text(cleanPdfText(sc.value), cx + 5, cy + 9);
      doc.setFont(theme.fontFamily, 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...hexToRgb(theme.pageMuted));
      doc.text(sc.label, cx + 5, cy + 14.5);
    });
    y += cardH * 2 + 18;

    // Mood distribution bars
    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...hexToRgb(theme.pageText));
    doc.text('Mood Snapshot', marginX, y);
    y += 7;
    if (moodTotal === 0) {
      doc.setFont(theme.fontFamily, 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(...hexToRgb(theme.pageMuted));
      doc.text('No moods recorded in these pages yet.', marginX, y);
      y += 10;
    } else {
      for (const m of [5, 4, 3, 2, 1]) {
        const cnt = moodCounts[m];
        const pct = Math.round((cnt / moodTotal) * 100);
        doc.setFont(theme.fontFamily, 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...hexToRgb(theme.pageText));
        doc.text(MOOD_META[m].label, marginX, y + 3);
        const barX = marginX + 20;
        const barW = contentW - 36;
        doc.setFillColor(...hexToRgb(theme.chipBg));
        doc.roundedRect(barX, y, barW, 3.8, 1.8, 1.8, 'F');
        if (pct > 0) {
          doc.setFillColor(...hexToRgb(MOOD_META[m].color));
          doc.roundedRect(barX, y, Math.max(2.2, (pct / 100) * barW), 3.8, 1.8, 1.8, 'F');
        }
        doc.setTextColor(...hexToRgb(theme.pageMuted));
        doc.setFontSize(8.2);
        doc.text(`${pct}%`, W - marginX, y + 3, { align: 'right' });
        y += 8;
      }
      y += 6;
    }

    if (topTags.length > 0) {
      doc.setFont(theme.fontFamily, 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...hexToRgb(theme.pageText));
      doc.text('Favorite Themes & Tags', marginX, y);
      y += 7;
      let tx = marginX;
      for (const [name, cnt] of topTags) {
        const label = `${cleanPdfText(name)} (${cnt})`;
        doc.setFont(theme.fontFamily, 'normal');
        doc.setFontSize(8.5);
        const tw = doc.getTextWidth(label) + 7;
        if (tx + tw > W - marginX) {
          tx = marginX;
          y += 8;
        }
        doc.setFillColor(...hexToRgb(theme.chipBg));
        doc.roundedRect(tx, y - 4, tw, 6, 2, 2, 'F');
        doc.setTextColor(...hexToRgb(theme.chipText));
        doc.text(label, tx + 3.5, y);
        tx += tw + 3;
      }
    }

    doc.setFont(theme.fontFamily, 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...hexToRgb(theme.pageMuted));
    doc.text(
      `Exported privately from Velvet Journal on ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`,
      W / 2,
      H - 20,
      { align: 'center' }
    );
  }

  // DIARY CONTENT PAGES
  const baseBodySize = options.pageFormat === 'a5' ? 10 : 11;
  const lineH = baseBodySize * 0.52;
  let y = marginTop + 4;
  let pageHasStarted = false;

  const ensureSpace = (needed: number, headerLabel: string) => {
    if (!pageHasStarted || y + needed > H - marginBottom) {
      openNextSheet(headerLabel);
      y = marginTop + 6;
      pageHasStarted = true;
    }
  };

  if (ordered.length === 0) {
    openNextSheet('Empty Volume');
    doc.setFont(theme.fontFamily, 'italic');
    doc.setFontSize(12);
    doc.setTextColor(...hexToRgb(theme.pageMuted));
    doc.text('No unlocked pages matched your export selection.', W / 2, H / 2, { align: 'center' });
  } else {
    ordered.forEach((entry, idx) => {
      const headerLabel = formatMonthYear(entry.entryDate);
      if (options.layoutMode === 'per-entry' || !pageHasStarted) {
        openNextSheet(headerLabel);
        y = marginTop + 6;
        pageHasStarted = true;
      } else {
        if (y + 34 > H - marginBottom) {
          openNextSheet(headerLabel);
          y = marginTop + 6;
        } else if (idx > 0) {
          y += 5;
          doc.setDrawColor(...hexToRgb(theme.pageBorder));
          doc.setLineWidth(0.3);
          doc.line(marginX, y, W - marginX, y);
          y += 9;
        }
      }

      // Date stamp + favorite mark
      doc.setFont(theme.fontFamily, 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...hexToRgb(theme.pageAccent));
      const stamp = [formatFullDate(entry.entryDate), formatTimeShort(entry.entryDate)].filter(Boolean).join('  -  ');
      doc.text(cleanPdfText(stamp).toUpperCase(), marginX, y);
      if (entry.isFavorite) {
        doc.setFontSize(8);
        doc.text('[FAVORITE]', W - marginX, y, { align: 'right' });
      }
      y += 5.5;

      // Entry Title
      const titleText = cleanPdfText(entry.title || 'Untitled page');
      doc.setFont(theme.fontFamily, 'bold');
      doc.setFontSize(options.pageFormat === 'a5' ? 14 : 16.5);
      doc.setTextColor(...hexToRgb(theme.pageText));
      const tLines = doc.splitTextToSize(titleText, contentW);
      ensureSpace(tLines.length * 6.5, headerLabel);
      doc.text(tLines, marginX, y);
      y += tLines.length * (options.pageFormat === 'a5' ? 6 : 7) + 1;

      // Mood, Weather & Tag pills
      const pills: string[] = [];
      if (options.includeMoodAndWeather && entry.mood && MOOD_META[entry.mood]) {
        pills.push(`Mood: ${MOOD_META[entry.mood].label}`);
      }
      if (options.includeMoodAndWeather && entry.weather) {
        const wText = cleanPdfText(`${entry.weather.tempC}C ${entry.weather.label}${entry.weather.city ? ` - ${entry.weather.city}` : ''}`);
        if (wText) pills.push(wText);
      }
      if (options.includeTags && entry.tags?.length) {
        for (const tg of entry.tags.slice(0, 5)) {
          const cleanTag = cleanPdfText(tg.name);
          if (cleanTag) pills.push(`#${cleanTag}`);
        }
      }
      if (pills.length > 0) {
        let px = marginX;
        doc.setFont(theme.fontFamily, 'normal');
        doc.setFontSize(7.5);
        for (const p of pills) {
          const pw = doc.getTextWidth(p) + 5.5;
          if (px + pw > W - marginX) {
            px = marginX;
            y += 6.2;
          }
          doc.setFillColor(...hexToRgb(theme.chipBg));
          doc.roundedRect(px, y - 3.3, pw, 4.8, 1.5, 1.5, 'F');
          doc.setTextColor(...hexToRgb(theme.chipText));
          doc.text(p, px + 2.75, y);
          px += pw + 2.2;
        }
        y += 6.5;
      }

      // Thin divider beneath header
      doc.setDrawColor(...hexToRgb(theme.pageAccent));
      doc.setLineWidth(0.35);
      doc.line(marginX, y - 1.5, marginX + 20, y - 1.5);
      y += 4;

      // Body blocks
      const blocks = parseEntryToBlocks(entry);
      if (blocks.length === 0) {
        doc.setFont(theme.fontFamily, 'italic');
        doc.setFontSize(baseBodySize);
        doc.setTextColor(...hexToRgb(theme.pageMuted));
        doc.text('(No text written on this page)', marginX, y);
        y += lineH + 2;
      } else {
        for (const b of blocks) {
          if (b.kind === 'hr') {
            ensureSpace(6, headerLabel);
            doc.setDrawColor(...hexToRgb(theme.pageBorder));
            doc.setLineWidth(0.3);
            doc.line(marginX + 6, y, W - marginX - 6, y);
            y += 5;
            continue;
          }
          if (b.kind === 'h1' || b.kind === 'h2') {
            doc.setFont(theme.fontFamily, 'bold');
            doc.setFontSize(b.kind === 'h1' ? baseBodySize + 3 : baseBodySize + 1.5);
            doc.setTextColor(...hexToRgb(theme.pageText));
            const wrapped = doc.splitTextToSize(b.text, contentW);
            ensureSpace(wrapped.length * (lineH + 1) + 2, headerLabel);
            doc.text(wrapped, marginX, y);
            y += wrapped.length * (lineH + 0.8) + 2.2;
            continue;
          }
          if (b.kind === 'quote') {
            doc.setFont(theme.fontFamily, 'italic');
            doc.setFontSize(baseBodySize);
            doc.setTextColor(...hexToRgb(theme.pageMuted));
            const wrapped = doc.splitTextToSize(b.text, contentW - 8);
            const qH = wrapped.length * lineH + 1;
            ensureSpace(qH + 2, headerLabel);
            doc.setDrawColor(...hexToRgb(theme.pageAccent));
            doc.setLineWidth(0.7);
            doc.line(marginX + 2, y - 3, marginX + 2, y + qH - 4.5);
            doc.text(wrapped, marginX + 6, y);
            y += qH + 2.5;
            continue;
          }
          if (b.kind === 'check') {
            doc.setFont(theme.fontFamily, 'normal');
            doc.setFontSize(baseBodySize);
            doc.setTextColor(...hexToRgb(theme.pageText));
            const wrapped = doc.splitTextToSize(b.text, contentW - 7);
            ensureSpace(wrapped.length * lineH + 1, headerLabel);
            doc.setDrawColor(...hexToRgb(theme.pageAccent));
            doc.setLineWidth(0.35);
            doc.rect(marginX, y - 3, 3.2, 3.2, 'S');
            if (b.checked) {
              doc.line(marginX + 0.6, y - 1.3, marginX + 1.4, y - 0.4);
              doc.line(marginX + 1.4, y - 0.4, marginX + 2.7, y - 2.3);
            }
            doc.text(wrapped, marginX + 5.5, y);
            y += wrapped.length * lineH + 1.8;
            continue;
          }
          if (b.kind === 'bullet' || b.kind === 'numbered') {
            const prefix = b.kind === 'bullet' ? '-' : `${b.index || 1}.`;
            doc.setFont(theme.fontFamily, 'normal');
            doc.setFontSize(baseBodySize);
            doc.setTextColor(...hexToRgb(theme.pageText));
            const wrapped = doc.splitTextToSize(b.text, contentW - 7);
            ensureSpace(wrapped.length * lineH + 1, headerLabel);
            doc.text(prefix, marginX + 1, y);
            doc.text(wrapped, marginX + 6, y);
            y += wrapped.length * lineH + 1.4;
            continue;
          }

          // Paragraph
          doc.setFont(theme.fontFamily, 'normal');
          doc.setFontSize(baseBodySize);
          doc.setTextColor(...hexToRgb(theme.pageText));
          const wrapped = doc.splitTextToSize(b.text, contentW);
          for (const line of wrapped) {
            ensureSpace(lineH + 1, headerLabel);
            doc.text(line, marginX, y);
            y += lineH;
          }
          y += 2.2;
        }
      }
    });
  }

  // Closing Endsheet Note
  if (ordered.length > 0 && y + 18 < H - marginBottom) {
    y = Math.max(y + 10, H - marginBottom - 16);
    doc.setDrawColor(...hexToRgb(theme.pageBorder));
    doc.setLineWidth(0.3);
    doc.line(W / 2 - 16, y, W / 2 + 16, y);
    doc.setFont(theme.fontFamily, 'italic');
    doc.setFontSize(8.2);
    doc.setTextColor(...hexToRgb(theme.pageMuted));
    doc.text('End of Diary Volume  -  Privately generated on your device', W / 2, y + 6, { align: 'center' });
  }

  // Stamp running page numbers on all content pages (skip cover page!)
  const totalPages = doc.getNumberOfPages();
  if (options.includePageNumbers) {
    const startPage = options.includeCover ? 2 : 1;
    for (let p = startPage; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setFont(theme.fontFamily, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...hexToRgb(theme.pageMuted));
      const num = options.includeCover ? p - 1 : p;
      const denom = options.includeCover ? totalPages - 1 : totalPages;
      doc.text(`${num} / ${denom}`, W / 2, H - 10.5, { align: 'center' });
    }
  }

  const safeSlug = titleClean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'velvet-journal';
  const filename = `${safeSlug}-${theme.id}-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return { filename, pageCount: totalPages, nonLatinWarning };
}

// Opens a themed print-ready HTML edition for full Unicode / emoji fidelity via system Print -> Save as PDF
export function openPrintableDiaryEdition(entries: Entry[], options: DiaryPdfOptions): void {
  const theme = DIARY_PDF_THEMES.find((t) => t.id === options.themeId) || DIARY_PDF_THEMES[0];
  const { included } = getExportablePages(entries, options.favoritesOnly);
  const ordered = [...included].sort((a, b) =>
    options.sortOrder === 'oldest'
      ? a.entryDate.localeCompare(b.entryDate)
      : b.entryDate.localeCompare(a.entryDate)
  );
  const esc = (s: string) =>
    String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fontCss = theme.fontFamily === 'times' ? "'Georgia', serif" : "'Inter', 'Segoe UI', sans-serif";
  const spanLabel = formatShortSpan(ordered);

  const pagesHtml = ordered
    .map((e) => {
      const pills = [
        options.includeMoodAndWeather && e.mood ? MOOD_META[e.mood]?.label : '',
        options.includeMoodAndWeather && e.weather ? `${e.weather.icon} ${e.weather.tempC}°C ${e.weather.label}` : '',
        ...(options.includeTags ? (e.tags || []).map((t) => `#${t.name}`) : []),
      ]
        .filter(Boolean)
        .map((p) => `<span class="pill">${esc(p)}</span>`)
        .join('');
      const bodyText = esc(e.body || '').replace(/\n/g, '<br>');
      return `
        <section class="sheet entry ${options.layoutMode === 'per-entry' ? 'break-before' : ''}">
          <div class="meta">${esc(formatFullDate(e.entryDate))} • ${esc(formatTimeShort(e.entryDate))}${e.isFavorite ? ' ★' : ''}</div>
          <h2>${esc(e.title || 'Untitled page')}</h2>
          ${pills ? `<div class="pills">${pills}</div>` : ''}
          <div class="accent-bar"></div>
          <div class="body">${bodyText || '<em>(No text written on this page)</em>'}</div>
        </section>`;
    })
    .join('');

  const coverHtml = options.includeCover
    ? `<section class="cover">
        <div class="cover-inner">
          <div class="kicker">PERSONAL DIARY EDITION</div>
          <h1>${esc(options.title || 'My Velvet Journal')}</h1>
          ${options.subtitle ? `<p class="sub">${esc(options.subtitle)}</p>` : ''}
          <div class="cover-meta">${esc(spanLabel || String(new Date().getFullYear()))} • ${ordered.length} ${ordered.length === 1 ? 'Page' : 'Pages'}</div>
        </div>
      </section>`
    : '';

  const win = window.open('', '_blank', 'width=860,height=720');
  if (!win) {
    throw new Error('Popup blocked — allow popups to open the printable diary edition.');
  }
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(options.title || 'Velvet Journal')}</title>
    <style>
      @page { size: ${options.pageFormat.toUpperCase()} portrait; margin: 0; }
      body { margin: 0; background: #222; font-family: ${fontCss}; color: ${theme.pageText}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .cover { width: 100%; min-height: 100vh; background: ${theme.coverBg}; color: ${theme.coverText}; display: flex; align-items: center; justify-content: center; page-break-after: always; padding: 36px; box-sizing: border-box; text-align: center; }
      .cover-inner { border: 2px solid ${theme.coverBorder}; padding: 60px 36px; width: 100%; max-width: 560px; }
      .kicker { letter-spacing: 0.16em; font-size: 11px; color: ${theme.coverSub}; margin-bottom: 18px; }
      .cover h1 { font-size: 32px; margin: 0 0 10px; }
      .cover .sub { font-style: italic; color: ${theme.coverSub}; margin: 0 0 36px; }
      .cover-meta { font-size: 12px; color: ${theme.coverSub}; }
      .sheet { background: ${theme.pageBg}; padding: 34px 40px; min-height: 100vh; box-sizing: border-box; }
      .break-before { page-break-before: always; }
      .meta { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: ${theme.pageAccent}; margin-bottom: 8px; }
      h2 { font-size: 21px; margin: 0 0 8px; }
      .pills { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
      .pill { background: ${theme.chipBg}; color: ${theme.chipText}; padding: 3px 9px; border-radius: 99px; font-size: 11px; }
      .accent-bar { width: 48px; height: 2px; background: ${theme.pageAccent}; margin: 10px 0 16px; }
      .body { font-size: 13px; line-height: 1.7; white-space: normal; }
    </style></head><body>${coverHtml}${pagesHtml}</body></html>`);
  win.document.close();
  win.focus();
  window.setTimeout(() => win.print(), 250);
}
