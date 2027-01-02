import { registerPlugin } from '@capacitor/core';
import { MOOD_META } from './constants';
import { sanitizeEntryHtml } from './sanitizeHtml';
import type { Entry } from './types';

interface NativePdfExportPlugin {
  savePdf(opts: { filename: string; base64: string; openAfterSave?: boolean }): Promise<{
    ok: boolean;
    savedPath: string;
    filename: string;
  }>;
  printHtml(opts: { title: string; html: string }): Promise<{ ok: boolean }>;
}

const NativePdfExport = registerPlugin<NativePdfExportPlugin>('PdfExport');

function isCapacitorAndroidPdf(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android');
}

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
export type DiaryPageFormat = 'a6' | 'a5' | 'a4' | 'letter';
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

interface InlineStyle {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: string | null;
}

interface TextRun {
  text: string;
  style: InlineStyle;
}

interface ParsedBlock {
  kind: 'h1' | 'h2' | 'quote' | 'bullet' | 'numbered' | 'check' | 'hr' | 'p';
  text: string;
  runs: TextRun[];
  align?: 'left' | 'center' | 'right' | 'justify';
  index?: number;
  checked?: boolean;
}

const DEFAULT_INLINE_STYLE: InlineStyle = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: null,
};

const NAMED_COLORS: Record<string, string> = {
  black: '#111111',
  white: '#ffffff',
  red: '#e53935',
  blue: '#2563eb',
  green: '#16a34a',
  purple: '#7c3aed',
  violet: '#7c3aed',
  pink: '#ec4899',
  rose: '#f43f5e',
  orange: '#f97316',
  amber: '#d97706',
  yellow: '#ca8a04',
  emerald: '#10b981',
  teal: '#0d9488',
  sky: '#0284c7',
  indigo: '#4f46e5',
  gray: '#6b7280',
  grey: '#6b7280',
};

function parseColorToHex(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s || s === 'inherit' || s === 'initial' || s === 'transparent') return null;
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{8}$/.test(s)) return s.slice(0, 7);
  const rgbMatch = s.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (rgbMatch) {
    const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return NAMED_COLORS[s] || null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Normalizes smart typography & NBSP while preserving Unicode emojis for inline sprite rendering
function normalizeKeepEmoji(raw: string): string {
  return String(raw || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/[\r\n\t]+/g, ' ');
}

// Standard PDF core fonts only encode Latin-1 safely; strip unsupported emoji/control symbols gracefully.
function cleanPdfText(raw: string): string {
  return normalizeKeepEmoji(raw)
    .replace(/[^\x20-\x7e\u00a1-\u00ff]/g, '')
    .replace(/[ ]{2,}/g, ' ')
    .trim();
}

function cleanLatinSegment(raw: string): string {
  return normalizeKeepEmoji(raw).replace(/[^\x20-\x7e\u00a1-\u00ff]/g, '');
}

function isEmojiGrapheme(g: string): boolean {
  if (!g) return false;
  if (g.length === 1 && g.charCodeAt(0) <= 0xff) return false;
  if (/^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(g)) return true;
  if (/[#*0-9]\uFE0F?\u20E3/u.test(g)) return true;
  return /\p{Extended_Pictographic}/u.test(g);
}

function segmentGraphemes(text: string): string[] {
  if (!text) return [];
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      return Array.from(seg.segment(text), (s) => s.segment);
    }
  } catch {
    // fallback below
  }
  return Array.from(text);
}

function mergeAdjacentRuns(runs: TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.style.bold === r.style.bold &&
      prev.style.italic === r.style.italic &&
      prev.style.underline === r.style.underline &&
      prev.style.strike === r.style.strike &&
      prev.style.color === r.style.color
    ) {
      prev.text += r.text;
    } else {
      out.push({ text: r.text, style: { ...r.style } });
    }
  }
  return out;
}

function trimRuns(runs: TextRun[]): TextRun[] {
  const merged = mergeAdjacentRuns(
    runs.map((r) => ({ text: r.text.replace(/[ ]{2,}/g, ' '), style: r.style }))
  );
  if (merged.length > 0) {
    merged[0].text = merged[0].text.replace(/^ +/, '');
    if (!merged[0].text) merged.shift();
  }
  if (merged.length > 0) {
    const last = merged[merged.length - 1];
    last.text = last.text.replace(/ +$/, '');
    if (!last.text) merged.pop();
  }
  return merged;
}

function applyElementStyle(el: Element, base: InlineStyle): InlineStyle {
  const next: InlineStyle = { ...base };
  const tag = el.tagName.toLowerCase();
  if (tag === 'b' || tag === 'strong') next.bold = true;
  if (tag === 'i' || tag === 'em') next.italic = true;
  if (tag === 'u') next.underline = true;
  if (tag === 's' || tag === 'strike' || tag === 'del') next.strike = true;
  if (tag === 'a') {
    next.underline = true;
  }
  if (tag === 'font') {
    const col = parseColorToHex(el.getAttribute('color'));
    if (col) next.color = col;
  }
  const styleAttr = el.getAttribute('style') || '';
  if (styleAttr) {
    for (const part of styleAttr.split(';')) {
      const idx = part.indexOf(':');
      if (idx <= 0) continue;
      const prop = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim().toLowerCase();
      if (prop === 'font-weight') {
        if (val === 'bold' || val === 'bolder' || (/^[6-9]00$/.test(val))) next.bold = true;
        else if (val === 'normal' || val === 'lighter' || /^[1-4]00$/.test(val)) next.bold = false;
      } else if (prop === 'font-style') {
        if (val === 'italic' || val === 'oblique') next.italic = true;
        else if (val === 'normal') next.italic = false;
      } else if (prop === 'text-decoration' || prop === 'text-decoration-line') {
        if (val.includes('none')) {
          next.underline = false;
          next.strike = false;
        }
        if (val.includes('underline')) next.underline = true;
        if (val.includes('line-through')) next.strike = true;
      } else if (prop === 'color') {
        const col = parseColorToHex(val);
        if (col) next.color = col;
      }
    }
  }
  return next;
}

function getElementAlign(el: Element): ParsedBlock['align'] {
  const styleAttr = el.getAttribute('style') || '';
  const m = styleAttr.match(/text-align\s*:\s*(left|center|right|justify|start|end)/i);
  if (!m) return undefined;
  const v = m[1].toLowerCase();
  if (v === 'center' || v === 'right' || v === 'justify') return v;
  if (v === 'end') return 'right';
  return 'left';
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
      .map((l) => normalizeKeepEmoji(l).trim())
      .filter(Boolean)
      .map((text) => ({
        kind: 'p' as const,
        text,
        runs: [{ text, style: { ...DEFAULT_INLINE_STYLE } }],
      }));
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks: ParsedBlock[] = [];

  const pushRuns = (
    kind: ParsedBlock['kind'],
    rawRuns: TextRun[],
    extra?: Omit<Partial<ParsedBlock>, 'runs' | 'text' | 'kind'>
  ) => {
    const runs = trimRuns(rawRuns);
    const text = runs.map((r) => r.text).join('').trim();
    if (!text && kind !== 'hr') return;
    blocks.push({ kind, text, runs, ...extra });
  };

  // Splits inline subtree on <br> while preserving bold/italic/underline/strikethrough/color & emojis
  const collectInlineLines = (container: Node, baseStyle: InlineStyle): TextRun[][] => {
    const lines: TextRun[][] = [[]];
    const visit = (node: Node, style: InlineStyle) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const txt = normalizeKeepEmoji(node.nodeValue || '');
        if (txt) lines[lines.length - 1].push({ text: txt, style });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (tag === 'input' || tag === 'script' || tag === 'style') return;
      if (tag === 'br') {
        lines.push([]);
        return;
      }
      const nextStyle = applyElementStyle(el, style);
      Array.from(el.childNodes).forEach((child) => visit(child, nextStyle));
    };
    Array.from(container.childNodes).forEach((child) => visit(child, baseStyle));
    return lines;
  };

  const emitContainer = (
    kind: ParsedBlock['kind'],
    el: Element,
    baseStyle: InlineStyle,
    extra?: Omit<Partial<ParsedBlock>, 'runs' | 'text' | 'kind'>
  ) => {
    const lines = collectInlineLines(el, applyElementStyle(el, baseStyle));
    const align = extra?.align ?? getElementAlign(el);
    lines.forEach((lineRuns) => pushRuns(kind, lineRuns, { ...extra, align }));
  };

  const BLOCK_TAGS = new Set(['div', 'p', 'ul', 'ol', 'h1', 'h2', 'h3', 'blockquote', 'hr']);

  const walk = (node: Node, inherited: InlineStyle = DEFAULT_INLINE_STYLE) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = normalizeKeepEmoji(node.nodeValue || '');
      if (txt.trim()) pushRuns('p', [{ text: txt, style: inherited }]);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') return;

    if (tag === 'hr') {
      blocks.push({ kind: 'hr', text: '', runs: [] });
      return;
    }
    if (tag === 'h1') {
      emitContainer('h1', el, { ...inherited, bold: true });
      return;
    }
    if (tag === 'h2' || tag === 'h3') {
      emitContainer('h2', el, { ...inherited, bold: true });
      return;
    }
    if (tag === 'blockquote') {
      emitContainer('quote', el, { ...inherited, italic: true });
      return;
    }
    if (tag === 'ul') {
      el.querySelectorAll(':scope > li').forEach((li) => emitContainer('bullet', li, inherited));
      return;
    }
    if (tag === 'ol') {
      el.querySelectorAll(':scope > li').forEach((li, idx) =>
        emitContainer('numbered', li, inherited, { index: idx + 1 })
      );
      return;
    }
    if (tag === 'div' && el.classList.contains('vj-check-line')) {
      const cb = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const checked = Boolean(cb?.hasAttribute('checked') || cb?.checked);
      emitContainer('check', el, inherited, { checked });
      return;
    }
    if (tag === 'br') return;
    const nextStyle = applyElementStyle(el, inherited);
    if (tag === 'div' || tag === 'p') {
      const hasBlockChild = Array.from(el.children).some((ch) => BLOCK_TAGS.has(ch.tagName.toLowerCase()));
      if (hasBlockChild) {
        // Group consecutive inline children into a paragraph before recursing into nested blocks
        let pending: Node[] = [];
        const flushPending = () => {
          if (pending.length === 0) return;
          const wrap = doc.createElement('span');
          pending.forEach((n) => wrap.appendChild(n.cloneNode(true)));
          const lines = collectInlineLines(wrap, nextStyle);
          const align = getElementAlign(el);
          lines.forEach((lr) => pushRuns('p', lr, { align }));
          pending = [];
        };
        Array.from(el.childNodes).forEach((ch) => {
          const isBlock = ch.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((ch as Element).tagName.toLowerCase());
          if (isBlock) {
            flushPending();
            walk(ch, nextStyle);
          } else {
            pending.push(ch);
          }
        });
        flushPending();
      } else {
        emitContainer('p', el, inherited);
      }
      return;
    }
    // Inline element directly inside body (e.g. <b>hello</b> <i>world</i>)
    const lines = collectInlineLines(el, nextStyle);
    lines.forEach((lr) => pushRuns('p', lr));
  };

  // Group top-level inline sibling runs so "<b>Hi</b> <i>there</i>" stays on ONE line
  let topInline: Node[] = [];
  const flushTopInline = () => {
    if (topInline.length === 0) return;
    const wrap = doc.createElement('span');
    topInline.forEach((n) => wrap.appendChild(n.cloneNode(true)));
    const lines = collectInlineLines(wrap, DEFAULT_INLINE_STYLE);
    lines.forEach((lr) => pushRuns('p', lr));
    topInline = [];
  };
  Array.from(doc.body.childNodes).forEach((node) => {
    const isBlock =
      node.nodeType === Node.ELEMENT_NODE &&
      (BLOCK_TAGS.has((node as Element).tagName.toLowerCase()) ||
        (node as Element).classList.contains('vj-check-line'));
    if (isBlock) {
      flushTopInline();
      walk(node, DEFAULT_INLINE_STYLE);
    } else {
      topInline.push(node);
    }
  });
  flushTopInline();
  return blocks;
}

interface InlinePiece {
  kind: 'text' | 'emoji';
  value: string;
  style: InlineStyle;
}

function splitRunsToPieces(runs: TextRun[]): InlinePiece[] {
  const pieces: InlinePiece[] = [];
  for (const run of runs) {
    const graphemes = segmentGraphemes(run.text);
    let buf = '';
    const flushBuf = () => {
      if (!buf) return;
      const cleaned = cleanLatinSegment(buf);
      if (cleaned) pieces.push({ kind: 'text', value: cleaned, style: run.style });
      buf = '';
    };
    for (const g of graphemes) {
      if (isEmojiGrapheme(g)) {
        flushBuf();
        pieces.push({ kind: 'emoji', value: g, style: run.style });
      } else {
        buf += g;
      }
    }
    flushBuf();
  }
  return pieces;
}

// Groups adjacent non-whitespace pieces into indivisible word tokens so styled letters within one word never split mid-word
function groupPiecesIntoAtoms(pieces: InlinePiece[]): InlinePiece[][] {
  const atoms: InlinePiece[][] = [];
  let cur: InlinePiece[] = [];
  const flush = () => {
    if (cur.length > 0) {
      atoms.push(cur);
      cur = [];
    }
  };
  for (const p of pieces) {
    if (p.kind === 'emoji') {
      cur.push(p);
      continue;
    }
    const parts = p.value.split(/( +)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^ +$/.test(part)) {
        flush();
        atoms.push([{ kind: 'text', value: part, style: p.style }]);
      } else {
        cur.push({ kind: 'text', value: part, style: p.style });
      }
    }
  }
  flush();
  return atoms;
}

function fontStyleFromInline(style: InlineStyle): 'normal' | 'bold' | 'italic' | 'bolditalic' {
  if (style.bold && style.italic) return 'bolditalic';
  if (style.bold) return 'bold';
  if (style.italic) return 'italic';
  return 'normal';
}

interface EmojiSprite {
  dataUrl: string;
  alias: string;
}

function createEmojiSpriteCache() {
  const cache = new Map<string, EmojiSprite | null>();
  let seq = 0;

  return (emoji: string): EmojiSprite | null => {
    if (cache.has(emoji)) return cache.get(emoji) ?? null;
    if (typeof document === 'undefined') {
      cache.set(emoji, null);
      return null;
    }
    try {
      const size = 96;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        cache.set(emoji, null);
        return null;
      }
      ctx.clearRect(0, 0, size, size);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '72px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';
      ctx.fillText(emoji, size / 2, size / 2 + 4);
      const dataUrl = canvas.toDataURL('image/png');
      const sprite: EmojiSprite = { dataUrl, alias: `vj_em_${++seq}` };
      cache.set(emoji, sprite);
      return sprite;
    } catch {
      cache.set(emoji, null);
      return null;
    }
  };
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

const MOOD_EMOJIS: Record<number, string> = {
  1: '😣',
  2: '😔',
  3: '😐',
  4: '🙂',
  5: '😄',
};

const CAL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const CAL_WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

interface FormatMetrics {
  borderOuter: number;
  borderInner: number;
  spineX: number;
  hdrTextY: number;
  hdrLineY: number;
  pageNumY: number;
  footerNoteY: number;
  diaryMarginX: number;
  diaryMarginTop: number;
  diaryMarginBottom: number;
  ovMarginX: number;
  ovStartY: number;
  ovBottomLimit: number;
  coverTitleSize: number;
  coverSubSize: number;
  baseBodySize: number;
  entryTitleSize: number;
}

function getFormatMetrics(fmt: DiaryPageFormat, H: number): FormatMetrics {
  if (fmt === 'a6') {
    return {
      borderOuter: 3.0,
      borderInner: 4.3,
      spineX: 9.0,
      hdrTextY: 8.2,
      hdrLineY: 9.6,
      pageNumY: H - 6.0,
      footerNoteY: H - 8.5,
      diaryMarginX: 8.5,
      diaryMarginTop: 13,
      diaryMarginBottom: 11.5,
      ovMarginX: 7.0,
      ovStartY: 14.0,
      ovBottomLimit: H - 11.6,
      coverTitleSize: 18,
      coverSubSize: 9.5,
      baseBodySize: 8.6,
      entryTitleSize: 12,
    };
  }
  if (fmt === 'a5') {
    return {
      borderOuter: 5.5,
      borderInner: 7.3,
      spineX: 13.5,
      hdrTextY: 11.5,
      hdrLineY: 13.3,
      pageNumY: H - 8.5,
      footerNoteY: H - 12.2,
      diaryMarginX: 15,
      diaryMarginTop: 20,
      diaryMarginBottom: 16,
      ovMarginX: 10.5,
      ovStartY: 19.2,
      ovBottomLimit: H - 16.8,
      coverTitleSize: 24,
      coverSubSize: 12,
      baseBodySize: 10,
      entryTitleSize: 14,
    };
  }
  // a4 and letter share spacious full-book proportions
  return {
    borderOuter: 7.5,
    borderInner: 9.8,
    spineX: 18,
    hdrTextY: 14.5,
    hdrLineY: 16.5,
    pageNumY: H - 10.5,
    footerNoteY: H - 15.0,
    diaryMarginX: 22,
    diaryMarginTop: 26,
    diaryMarginBottom: 22,
    ovMarginX: 14.5,
    ovStartY: 23.5,
    ovBottomLimit: H - 20.6,
    coverTitleSize: 32,
    coverSubSize: 14,
    baseBodySize: 11,
    entryTitleSize: 16.5,
  };
}

function localDateKey(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso || '').slice(0, 10);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface DayCalEntry {
  mood: number | null;
  isFavorite: boolean;
  count: number;
}

function buildCalendarIndex(entries: Entry[]): {
  years: number[];
  dayMap: Map<string, DayCalEntry>;
} {
  const chrono = [...entries].sort((a, b) => a.entryDate.localeCompare(b.entryDate));
  const dayMap = new Map<string, DayCalEntry>();
  const yearSet = new Set<number>();

  for (const e of chrono) {
    const key = localDateKey(e.entryDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    yearSet.add(Number(key.slice(0, 4)));
    const prev = dayMap.get(key) || { mood: null, isFavorite: false, count: 0 };
    const m = e.mood && e.mood >= 1 && e.mood <= 5 ? Math.round(e.mood) : null;
    dayMap.set(key, {
      mood: m ?? prev.mood,
      isFavorite: prev.isFavorite || Boolean(e.isFavorite),
      count: prev.count + 1,
    });
  }

  const years = [...yearSet].sort((a, b) => a - b);
  return {
    years: years.length > 0 ? years : [new Date().getFullYear()],
    dayMap,
  };
}

// Draws a smooth quadratic curve with plain line segments (compatible across all jsPDF builds)
function strokeQuadCurve(
  doc: { line: (x1: number, y1: number, x2: number, y2: number) => void },
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  steps = 6
) {
  let px = x0;
  let py = y0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const nx = inv * inv * x0 + 2 * inv * t * cx + t * t * x1;
    const ny = inv * inv * y0 + 2 * inv * t * cy + t * t * y1;
    doc.line(px, py, nx, ny);
    px = nx;
    py = ny;
  }
}

// Vector mood face matching MOOD_META colors (standard PDF fonts cannot draw Unicode emojis)
function drawVectorMoodFace(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  doc: any,
  cx: number,
  cy: number,
  r: number,
  mood: number
) {
  const meta = MOOD_META[mood];
  if (!meta) return;
  doc.setFillColor(...hexToRgb(meta.color));
  doc.circle(cx, cy, r, 'F');

  doc.setDrawColor(255, 255, 255);
  doc.setFillColor(255, 255, 255);
  const sw = Math.max(0.14, r * 0.17);
  doc.setLineWidth(sw);
  if (typeof doc.setLineCap === 'function') doc.setLineCap('round');

  const eyeX = r * 0.34;
  const eyeY = cy - r * 0.2;
  const eyeR = Math.max(0.11, r * 0.14);

  if (mood === 5) {
    // Great: happy arched eyes + wide smile
    strokeQuadCurve(doc, cx - eyeX - r * 0.15, eyeY + r * 0.05, cx - eyeX, eyeY - r * 0.24, cx - eyeX + r * 0.15, eyeY + r * 0.05, 5);
    strokeQuadCurve(doc, cx + eyeX - r * 0.15, eyeY + r * 0.05, cx + eyeX, eyeY - r * 0.24, cx + eyeX + r * 0.15, eyeY + r * 0.05, 5);
    strokeQuadCurve(doc, cx - r * 0.45, cy + r * 0.15, cx, cy + r * 0.72, cx + r * 0.45, cy + r * 0.15, 6);
  } else if (mood === 4) {
    // Good: dot eyes + gentle smile
    doc.circle(cx - eyeX, eyeY, eyeR, 'F');
    doc.circle(cx + eyeX, eyeY, eyeR, 'F');
    strokeQuadCurve(doc, cx - r * 0.4, cy + r * 0.18, cx, cy + r * 0.58, cx + r * 0.4, cy + r * 0.18, 6);
  } else if (mood === 3) {
    // Okay: dot eyes + straight mouth
    doc.circle(cx - eyeX, eyeY, eyeR, 'F');
    doc.circle(cx + eyeX, eyeY, eyeR, 'F');
    doc.line(cx - r * 0.36, cy + r * 0.3, cx + r * 0.36, cy + r * 0.3);
  } else if (mood === 2) {
    // Low: dot eyes + downturn mouth
    doc.circle(cx - eyeX, eyeY, eyeR, 'F');
    doc.circle(cx + eyeX, eyeY, eyeR, 'F');
    strokeQuadCurve(doc, cx - r * 0.38, cy + r * 0.44, cx, cy + r * 0.08, cx + r * 0.38, cy + r * 0.44, 6);
  } else {
    // Awful: slanted brows + dot eyes + deep frown
    doc.line(cx - eyeX - r * 0.16, eyeY - r * 0.26, cx - eyeX + r * 0.16, eyeY - r * 0.1);
    doc.line(cx + eyeX + r * 0.16, eyeY - r * 0.26, cx + eyeX - r * 0.16, eyeY - r * 0.1);
    doc.circle(cx - eyeX, eyeY + r * 0.06, eyeR * 0.92, 'F');
    doc.circle(cx + eyeX, eyeY + r * 0.06, eyeR * 0.92, 'F');
    strokeQuadCurve(doc, cx - r * 0.4, cy + r * 0.52, cx, cy + r * 0.1, cx + r * 0.4, cy + r * 0.52, 6);
  }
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
): Promise<{ filename: string; pageCount: number; nonLatinWarning: boolean; savedPath?: string }> {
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
  const fm = getFormatMetrics(options.pageFormat, H);
  const marginX = fm.diaryMarginX;
  const marginTop = fm.diaryMarginTop;
  const marginBottom = fm.diaryMarginBottom;
  const contentW = W - marginX * 2;
  const linePattern = options.paperPattern === 'default' ? theme.defaultPaper : options.paperPattern;

  const paintPaper = (headerRight = '', paperOverride?: 'lined' | 'dots' | 'blank', headerMarginX?: number) => {
    const activePattern = paperOverride ?? linePattern;
    const hMarginX = headerMarginX ?? marginX;
    doc.setFillColor(...hexToRgb(theme.pageBg));
    doc.rect(0, 0, W, H, 'F');

    // Subtle paper pattern (ruled lines or dot grid) — skipped on overview/calendar sheets when blank
    if (activePattern === 'lined') {
      doc.setDrawColor(...hexToRgb(theme.pageLine));
      doc.setLineWidth(0.18);
      for (let y = marginTop + 10; y < H - marginBottom - 2; y += 7.5) {
        doc.line(marginX, y, W - marginX, y);
      }
    } else if (activePattern === 'dots') {
      doc.setFillColor(...hexToRgb(theme.pageLine));
      for (let y = marginTop + 4; y < H - marginBottom; y += 6.5) {
        for (let x = marginX + 1; x < W - marginX; x += 6.5) {
          doc.circle(x, y, 0.3, 'F');
        }
      }
    }

    // Ornate double-border on royal inner pages; single hairline on others (scaled cleanly for A6/A5/A4/Letter)
    if (theme.category === 'royal') {
      const bo = fm.borderOuter;
      const bi = fm.borderInner;
      doc.setDrawColor(...hexToRgb(theme.pageBorder));
      doc.setLineWidth(options.pageFormat === 'a6' ? 0.38 : 0.5);
      doc.rect(bo, bo, W - bo * 2, H - bo * 2, 'S');
      doc.setLineWidth(options.pageFormat === 'a6' ? 0.16 : 0.2);
      doc.rect(bi, bi, W - bi * 2, H - bi * 2, 'S');
      doc.setFillColor(...hexToRgb(theme.pageAccent));
      const dotR = options.pageFormat === 'a6' ? 0.6 : 0.9;
      for (const [cx, cy] of [
        [bo, bo],
        [W - bo, bo],
        [bo, H - bo],
        [W - bo, H - bo],
      ]) {
        doc.circle(cx, cy, dotR, 'F');
      }
    } else if (theme.id !== 'editorial') {
      const bo = fm.borderOuter;
      doc.setDrawColor(...hexToRgb(theme.pageBorder));
      doc.setLineWidth(0.25);
      doc.rect(bo, bo, W - bo * 2, H - bo * 2, 'S');
    }

    // Running top header
    doc.setFont(theme.fontFamily, 'normal');
    doc.setFontSize(options.pageFormat === 'a6' ? 6.2 : 7.5);
    doc.setTextColor(...hexToRgb(theme.pageMuted));
    doc.text(cleanPdfText(options.title || 'Velvet Journal').toUpperCase(), hMarginX, fm.hdrTextY);
    if (headerRight) {
      doc.text(cleanPdfText(headerRight), W - hMarginX, fm.hdrTextY, { align: 'right' });
    }
    doc.setDrawColor(...hexToRgb(theme.pageBorder));
    doc.setLineWidth(0.25);
    doc.line(hMarginX, fm.hdrLineY, W - hMarginX, fm.hdrLineY);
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
  const openNextSheet = (
    headerRight = '',
    paperOverride?: 'lined' | 'dots' | 'blank',
    headerMarginX?: number
  ) => {
    if (firstSheetUsed) doc.addPage();
    firstSheetUsed = true;
    paintPaper(headerRight, paperOverride, headerMarginX);
  };

  const titleClean = cleanPdfText(options.title || 'My Velvet Journal') || 'My Velvet Journal';
  const subtitleClean = cleanPdfText(options.subtitle || '');
  const spanLabel = formatShortSpan(ordered);

  // PAGE 1 — Full-bleed Book Cover
  if (options.includeCover) {
    firstSheetUsed = true;
    doc.setFillColor(...hexToRgb(theme.coverBg));
    doc.rect(0, 0, W, H, 'F');

    // Book spine shadow accent on the left edge (scaled cleanly for A6/A5/A4/Letter)
    if (theme.id !== 'editorial') {
      const co = options.pageFormat === 'a6' ? 5.5 : options.pageFormat === 'a5' ? 8.0 : 10;
      const ci = options.pageFormat === 'a6' ? 7.5 : options.pageFormat === 'a5' ? 10.8 : 13.5;
      const tickA = options.pageFormat === 'a6' ? 2.2 : 3.5;
      const tickB = options.pageFormat === 'a6' ? 5.0 : 8.0;
      doc.setDrawColor(...hexToRgb(theme.coverBorder));
      doc.setLineWidth(options.pageFormat === 'a6' ? 0.42 : 0.6);
      doc.rect(co, co, W - co * 2, H - co * 2, 'S');
      doc.setLineWidth(0.22);
      doc.rect(ci, ci, W - ci * 2, H - ci * 2, 'S');
      for (const [x, y, sx, sy] of [
        [co, co, 1, 1],
        [W - co, co, -1, 1],
        [co, H - co, 1, -1],
        [W - co, H - co, -1, -1],
      ]) {
        doc.line(x + sx * tickA, y + sy * tickB, x + sx * tickB, y + sy * tickB);
        doc.line(x + sx * tickB, y + sy * tickA, x + sx * tickB, y + sy * tickB);
      }
      doc.setLineWidth(0.25);
      doc.line(fm.spineX, co, fm.spineX, H - co);
    } else {
      doc.setFillColor(...hexToRgb(theme.coverBorder));
      doc.rect(marginX, options.pageFormat === 'a6' ? 14 : 24, contentW, 1.4, 'F');
      doc.rect(marginX, H - (options.pageFormat === 'a6' ? 17 : 28), contentW, 0.4, 'F');
    }

    drawCoverEmblem(W / 2, H * 0.34);

    doc.setFont(theme.fontFamily, 'normal');
    doc.setFontSize(options.pageFormat === 'a6' ? 6.5 : 8.5);
    doc.setTextColor(...hexToRgb(theme.coverSub));
    doc.text(theme.coverLabel || 'PERSONAL DIARY EDITION', W / 2, H * 0.45, { align: 'center' });

    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(fm.coverTitleSize);
    doc.setTextColor(...hexToRgb(theme.coverText));
    const titleLines = doc.splitTextToSize(titleClean, contentW - (options.pageFormat === 'a6' ? 6 : 16));
    doc.text(titleLines, W / 2, H * 0.54, { align: 'center', lineHeightFactor: 1.2 });

    if (subtitleClean) {
      doc.setFont(theme.fontFamily, 'italic');
      doc.setFontSize(fm.coverSubSize);
      doc.setTextColor(...hexToRgb(theme.coverSub));
      const subStep = options.pageFormat === 'a6' ? 7 : 10;
      doc.text(subtitleClean, W / 2, H * 0.54 + titleLines.length * subStep + 3, { align: 'center' });
    }

    // Bottom cover metadata
    const bottomY = H - (options.pageFormat === 'a6' ? 14 : 26);
    doc.setFont(theme.fontFamily, 'normal');
    doc.setFontSize(options.pageFormat === 'a6' ? 7 : 9);
    doc.setTextColor(...hexToRgb(theme.coverSub));
    const metaParts = [
      spanLabel || new Date().getFullYear().toString(),
      `${ordered.length} ${ordered.length === 1 ? 'Page' : 'Pages'}`,
    ];
    doc.text(metaParts.join('  |  '), W / 2, bottomY, { align: 'center' });
  }

  // OVERVIEW & 2-PAGE FULL-FIT YEAR MOOD CALENDAR (Jan-Jun + Jul-Dec per year)
  if (options.includeSummary) {
    const isA6 = options.pageFormat === 'a6';
    const isA5 = options.pageFormat === 'a5';
    const ovX = fm.ovMarginX;
    const ovW = W - ovX * 2;
    const { years, dayMap } = buildCalendarIndex(ordered);

    const moodCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let moodTotal = 0;
    for (const e of ordered) {
      if (e.mood && e.mood >= 1 && e.mood <= 5) {
        moodCounts[Math.round(e.mood)] += 1;
        moodTotal += 1;
      }
    }
    const tagCounts = new Map<string, number>();
    if (options.includeTags) {
      for (const e of ordered) {
        for (const tg of e.tags || []) {
          tagCounts.set(tg.name, (tagCounts.get(tg.name) || 0) + 1);
        }
      }
    }
    const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, isA6 ? 4 : 6);
    const exportedLabel = `Exported privately from Velvet Journal on ${new Date().toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })}`;

    const drawHalfYearGrid = (
      year: number,
      startMonth: number,
      topY: number,
      bottomY: number
    ) => {
      const gapX = isA6 ? 2.6 : isA5 ? 3.5 : 5.0;
      const gapY = isA6 ? 2.4 : isA5 ? 3.2 : 4.6;
      const cols = 2;
      const rows = 3;
      const cardW = (ovW - gapX) / cols;
      const availH = Math.max(40, bottomY - topY);
      const cardH = (availH - gapY * (rows - 1)) / rows;
      const padX = isA6 ? 1.5 : isA5 ? 2.2 : 3.2;
      const padY = isA6 ? 0.9 : isA5 ? 1.5 : 2.2;
      const monthHdrH = isA6 ? 3.2 : isA5 ? 4.4 : 6.0;
      const wdHdrH = isA6 ? 2.1 : isA5 ? 2.9 : 3.9;
      const gridH = cardH - padY * 2 - monthHdrH - wdHdrH;
      const cellW = (cardW - padX * 2) / 7;
      const cellH = gridH / 6;

      // Proportionally size date text & vector mood face so neither ever overlaps or clips
      const faceR = Math.min(cellW * 0.24, cellH * 0.23, isA6 ? 0.98 : isA5 ? 1.48 : 2.05);
      const dateFontPt = Math.max(4.0, Math.min(cellH * 0.85, isA6 ? 4.4 : isA5 ? 6.0 : 8.0));
      const monthTitlePt = isA6 ? 5.6 : isA5 ? 7.8 : 10.2;
      const wdPt = isA6 ? 4.0 : isA5 ? 5.4 : 7.0;

      for (let i = 0; i < 6; i++) {
        const mIdx = startMonth + i;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const mx = ovX + col * (cardW + gapX);
        const my = topY + row * (cardH + gapY);

        // Month card container
        doc.setFillColor(...hexToRgb(theme.pageBg));
        doc.setDrawColor(...hexToRgb(theme.pageBorder));
        doc.setLineWidth(isA6 ? 0.18 : 0.25);
        doc.roundedRect(mx, my, cardW, cardH, isA6 ? 1.2 : 2.0, isA6 ? 1.2 : 2.0, 'FD');

        // Count logged days in this month
        const daysInMonth = new Date(year, mIdx + 1, 0).getDate();
        let loggedDays = 0;
        for (let d = 1; d <= daysInMonth; d++) {
          const key = `${year}-${String(mIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          if (dayMap.has(key)) loggedDays += 1;
        }

        // Month header band & divider
        const hdrBaseY = my + padY + monthHdrH * 0.68;
        doc.setFont(theme.fontFamily, 'bold');
        doc.setFontSize(monthTitlePt);
        doc.setTextColor(...hexToRgb(theme.pageText));
        doc.text(CAL_MONTHS[mIdx], mx + padX, hdrBaseY);

        doc.setFont(theme.fontFamily, 'normal');
        doc.setFontSize(Math.max(4.0, monthTitlePt - 1.6));
        doc.setTextColor(...hexToRgb(loggedDays > 0 ? theme.pageAccent : theme.pageMuted));
        doc.text(loggedDays > 0 ? `${loggedDays}d` : '-', mx + cardW - padX, hdrBaseY, { align: 'right' });

        doc.setDrawColor(...hexToRgb(theme.pageLine));
        doc.setLineWidth(0.18);
        doc.line(mx + padX, my + padY + monthHdrH, mx + cardW - padX, my + padY + monthHdrH);

        // Weekday labels row
        const wdY = my + padY + monthHdrH + wdHdrH * 0.72;
        doc.setFont(theme.fontFamily, 'bold');
        doc.setFontSize(wdPt);
        doc.setTextColor(...hexToRgb(theme.pageMuted));
        for (let w = 0; w < 7; w++) {
          doc.text(CAL_WEEKDAYS[w], mx + padX + (w + 0.5) * cellW, wdY, { align: 'center' });
        }

        // Day cells with date number on top + chosen mood icon directly underneath
        const firstDay = new Date(year, mIdx, 1).getDay();
        const gridTop = my + padY + monthHdrH + wdHdrH;
        for (let d = 1; d <= daysInMonth; d++) {
          const slot = firstDay + d - 1;
          const dc = slot % 7;
          const dr = Math.floor(slot / 7);
          const cx = mx + padX + (dc + 0.5) * cellW;
          const cellTop = gridTop + dr * cellH;
          const key = `${year}-${String(mIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const info = dayMap.get(key);

          // Highlight favorite logged days subtly
          if (info?.isFavorite) {
            doc.setFillColor(...hexToRgb(theme.chipBg));
            doc.roundedRect(
              mx + padX + dc * cellW + 0.25,
              cellTop + 0.12,
              cellW - 0.5,
              cellH - 0.24,
              0.7,
              0.7,
              'F'
            );
          }

          const dateY = cellTop + Math.min(cellH * 0.42, dateFontPt * 0.352 + (isA6 ? 0.15 : 0.35));
          doc.setFont(theme.fontFamily, info ? 'bold' : 'normal');
          doc.setFontSize(dateFontPt);
          doc.setTextColor(...hexToRgb(info ? theme.pageText : theme.pageMuted));
          doc.text(String(d), cx, dateY, { align: 'center' });

          const iconY = Math.min(cellTop + cellH - faceR - 0.18, dateY + faceR + (isA6 ? 0.28 : 0.55));
          if (info && info.mood && MOOD_META[info.mood]) {
            drawVectorMoodFace(doc, cx, iconY, faceR, info.mood);
          } else if (info) {
            // Logged page without a chosen mood: subtle hollow accent ring
            doc.setDrawColor(...hexToRgb(theme.pageAccent));
            doc.setLineWidth(Math.max(0.15, faceR * 0.18));
            doc.circle(cx, iconY, faceR * 0.65, 'S');
          } else {
            // Unlogged day: whisper-quiet placeholder dot
            doc.setFillColor(...hexToRgb(theme.pageLine));
            doc.circle(cx, iconY, Math.max(0.16, faceR * 0.16), 'F');
          }
        }
      }
    };

    const drawMoodLegend = (rightX: number, baseY: number) => {
      const lr = isA6 ? 0.95 : isA5 ? 1.25 : 1.55;
      const lFont = isA6 ? 4.6 : isA5 ? 6.0 : 7.2;
      doc.setFont(theme.fontFamily, 'normal');
      doc.setFontSize(lFont);
      const items = [5, 4, 3, 2, 1].map((m) => ({ m, label: MOOD_META[m].label }));
      const gap = isA6 ? 1.8 : isA5 ? 2.6 : 3.4;
      const totalW = items.reduce((sum, it) => sum + lr * 2 + 1.0 + doc.getTextWidth(it.label), 0) + gap * (items.length - 1);
      let lx = rightX - totalW;
      for (const it of items) {
        drawVectorMoodFace(doc, lx + lr, baseY - lr * 0.38, lr, it.m);
        doc.setTextColor(...hexToRgb(theme.pageMuted));
        doc.text(it.label, lx + lr * 2 + 0.9, baseY);
        lx += lr * 2 + 1.0 + doc.getTextWidth(it.label) + gap;
      }
    };

    years.forEach((year, yIdx) => {
      // SHEET A: Jan - Jun (First year includes About This Volume + Mood Snapshot chart + optional tag chips!)
      const isFirstOverview = yIdx === 0;
      openNextSheet(isFirstOverview ? 'Overview' : `${year} Calendar`, 'blank', ovX);
      let y = fm.ovStartY;

      if (isFirstOverview) {
        // Title row + subtle total pages pill (no Total Words / Favorite Pages / Date Span cards)
        const titlePt = isA6 ? 10.5 : isA5 ? 15 : 19;
        doc.setFont(theme.fontFamily, 'bold');
        doc.setFontSize(titlePt);
        doc.setTextColor(...hexToRgb(theme.pageText));
        doc.text('About This Volume', ovX, y);

        const pillLabel = `${ordered.length} ${ordered.length === 1 ? 'Page' : 'Pages'}`;
        doc.setFont(theme.fontFamily, 'bold');
        doc.setFontSize(isA6 ? 5.2 : isA5 ? 7.0 : 8.2);
        const pillW = doc.getTextWidth(pillLabel) + (isA6 ? 4.5 : 7);
        const pillH = isA6 ? 3.8 : isA5 ? 5.2 : 6.2;
        doc.setFillColor(...hexToRgb(theme.chipBg));
        doc.setDrawColor(...hexToRgb(theme.pageBorder));
        doc.setLineWidth(0.2);
        doc.roundedRect(W - ovX - pillW, y - pillH * 0.78, pillW, pillH, pillH / 2, pillH / 2, 'FD');
        doc.setTextColor(...hexToRgb(theme.chipText));
        doc.text(pillLabel, W - ovX - pillW / 2, y - pillH * 0.08, { align: 'center' });

        y += isA6 ? 1.8 : 2.8;
        doc.setDrawColor(...hexToRgb(theme.pageAccent));
        doc.setLineWidth(isA6 ? 0.45 : 0.65);
        doc.line(ovX, y, ovX + (isA6 ? 12 : 22), y);
        y += isA6 ? 3.2 : isA5 ? 4.8 : 6.4;

        // Mood Snapshot Horizontal Bar Chart (matches user's screenshot with clean unlined backdrop)
        doc.setFont(theme.fontFamily, 'bold');
        doc.setFontSize(isA6 ? 6.4 : isA5 ? 8.8 : 11);
        doc.setTextColor(...hexToRgb(theme.pageText));
        doc.text('Mood Snapshot', ovX, y);
        if (moodTotal === 0) {
          doc.setFont(theme.fontFamily, 'italic');
          doc.setFontSize(isA6 ? 5.0 : isA5 ? 6.8 : 8.2);
          doc.setTextColor(...hexToRgb(theme.pageMuted));
          doc.text('No moods recorded yet', W - ovX, y, { align: 'right' });
        }
        y += isA6 ? 2.6 : isA5 ? 3.8 : 5.2;

        const barPitch = isA6 ? 3.25 : isA5 ? 4.8 : 6.8;
        const barH = isA6 ? 1.85 : isA5 ? 2.7 : 3.8;
        const iconR = isA6 ? 0.85 : isA5 ? 1.15 : 1.55;
        const labelX = ovX + iconR * 2 + (isA6 ? 1.4 : 2.2);
        const barX = ovX + (isA6 ? 14 : isA5 ? 19 : 24);
        const pctW = isA6 ? 8.5 : isA5 ? 12 : 14;
        const barW = ovW - (barX - ovX) - pctW;

        for (const m of [5, 4, 3, 2, 1]) {
          const cnt = moodCounts[m];
          const pct = moodTotal > 0 ? Math.round((cnt / moodTotal) * 100) : 0;
          const barMidY = y + barH / 2;

          drawVectorMoodFace(doc, ovX + iconR, barMidY, iconR, m);

          doc.setFont(theme.fontFamily, 'normal');
          doc.setFontSize(isA6 ? 5.1 : isA5 ? 7.0 : 8.8);
          doc.setTextColor(...hexToRgb(theme.pageText));
          doc.text(MOOD_META[m].label, labelX, barMidY + (isA6 ? 0.65 : 0.95));

          doc.setFillColor(...hexToRgb(theme.chipBg));
          doc.roundedRect(barX, y, barW, barH, barH / 2, barH / 2, 'F');
          if (pct > 0) {
            doc.setFillColor(...hexToRgb(MOOD_META[m].color));
            doc.roundedRect(barX, y, Math.max(barH, (pct / 100) * barW), barH, barH / 2, barH / 2, 'F');
          }

          doc.setFontSize(isA6 ? 4.9 : isA5 ? 6.6 : 8.2);
          doc.setTextColor(...hexToRgb(theme.pageMuted));
          doc.text(`${pct}%`, W - ovX, barMidY + (isA6 ? 0.62 : 0.92), { align: 'right' });

          y += barPitch;
        }
        y += isA6 ? 1.0 : 2.0;

        // Compact single-row tags strip when tags exist
        if (topTags.length > 0) {
          let tx = ovX;
          doc.setFont(theme.fontFamily, 'normal');
          doc.setFontSize(isA6 ? 4.6 : isA5 ? 6.4 : 7.6);
          const tH = isA6 ? 3.2 : isA5 ? 4.4 : 5.2;
          for (const [name, cnt] of topTags) {
            const label = `${cleanPdfText(name)} (${cnt})`;
            const tw = doc.getTextWidth(label) + (isA6 ? 3.2 : 5);
            if (tx + tw > W - ovX) break; // keep to one clean row so the calendar always fits comfortably
            doc.setFillColor(...hexToRgb(theme.chipBg));
            doc.roundedRect(tx, y, tw, tH, tH / 2, tH / 2, 'F');
            doc.setTextColor(...hexToRgb(theme.chipText));
            doc.text(label, tx + (isA6 ? 1.6 : 2.5), y + tH * 0.68);
            tx += tw + (isA6 ? 1.4 : 2.2);
          }
          y += tH + (isA6 ? 2.0 : 3.2);
        } else {
          y += isA6 ? 0.8 : 1.6;
        }

        // Half-year section header above Jan-Jun calendar
        doc.setFont(theme.fontFamily, 'bold');
        doc.setFontSize(isA6 ? 6.0 : isA5 ? 8.4 : 10.2);
        doc.setTextColor(...hexToRgb(theme.pageText));
        doc.text(`${year} Year Calendar  -  Jan to Jun`, ovX, y + (isA6 ? 1.6 : 2.2));
        doc.setFont(theme.fontFamily, 'italic');
        doc.setFontSize(isA6 ? 4.5 : isA5 ? 6.0 : 7.4);
        doc.setTextColor(...hexToRgb(theme.pageMuted));
        doc.text('Mood shown under each date', W - ovX, y + (isA6 ? 1.6 : 2.2), { align: 'right' });
        y += isA6 ? 3.2 : isA5 ? 4.6 : 5.8;
      } else {
        // Extra year Sheet A header
        doc.setFont(theme.fontFamily, 'bold');
        doc.setFontSize(isA6 ? 10 : isA5 ? 14 : 17.5);
        doc.setTextColor(...hexToRgb(theme.pageText));
        doc.text(`${year} Calendar  -  Jan to Jun`, ovX, y);
        drawMoodLegend(W - ovX, y);
        y += isA6 ? 1.8 : 2.8;
        doc.setDrawColor(...hexToRgb(theme.pageAccent));
        doc.setLineWidth(isA6 ? 0.45 : 0.6);
        doc.line(ovX, y, ovX + (isA6 ? 12 : 20), y);
        y += isA6 ? 3.2 : isA5 ? 4.6 : 6.0;
      }

      drawHalfYearGrid(year, 0, y, fm.ovBottomLimit);

      doc.setFont(theme.fontFamily, 'italic');
      doc.setFontSize(isA6 ? 4.8 : isA5 ? 6.8 : 8.0);
      doc.setTextColor(...hexToRgb(theme.pageMuted));
      doc.text(isA6 ? `${year}  -  Page 1 of 2` : exportedLabel, W / 2, fm.footerNoteY, { align: 'center' });

      // SHEET B: Full-page Jul - Dec calendar
      openNextSheet(`${year} Calendar`, 'blank', ovX);
      let y2 = fm.ovStartY;
      doc.setFont(theme.fontFamily, 'bold');
      doc.setFontSize(isA6 ? 10 : isA5 ? 14 : 17.5);
      doc.setTextColor(...hexToRgb(theme.pageText));
      doc.text(`${year} Calendar  -  Jul to Dec`, ovX, y2);
      if (!isA6) {
        drawMoodLegend(W - ovX, y2);
      }
      y2 += isA6 ? 1.8 : 2.8;
      doc.setDrawColor(...hexToRgb(theme.pageAccent));
      doc.setLineWidth(isA6 ? 0.45 : 0.6);
      doc.line(ovX, y2, ovX + (isA6 ? 12 : 20), y2);
      if (isA6) {
        y2 += 4.2;
        drawMoodLegend(W - ovX, y2);
        y2 += 2.2;
      } else {
        y2 += isA5 ? 4.8 : 6.2;
      }

      drawHalfYearGrid(year, 6, y2, fm.ovBottomLimit);

      doc.setFont(theme.fontFamily, 'italic');
      doc.setFontSize(isA6 ? 4.8 : isA5 ? 6.8 : 8.0);
      doc.setTextColor(...hexToRgb(theme.pageMuted));
      doc.text(exportedLabel, W / 2, fm.footerNoteY, { align: 'center' });
    });
  }

  // DIARY CONTENT PAGES (with full bold / italic / underline / strikethrough / color / inline color emojis)
  const baseBodySize = fm.baseBodySize;
  const lineH = baseBodySize * 0.52;
  const getEmojiSprite = createEmojiSpriteCache();
  let y = marginTop + 4;
  let pageHasStarted = false;

  const measurePieceWidth = (piece: InlinePiece, fontSizePt: number): number => {
    const fontMm = fontSizePt * 0.352778;
    if (piece.kind === 'emoji') return fontMm * 1.1;
    doc.setFont(theme.fontFamily, fontStyleFromInline(piece.style));
    doc.setFontSize(fontSizePt);
    return doc.getTextWidth(piece.value);
  };

  const wrapRichLines = (
    runs: TextRun[],
    maxWidth: number,
    fontSizePt: number
  ): InlinePiece[][] => {
    const pieces = splitRunsToPieces(runs);
    const atoms = groupPiecesIntoAtoms(pieces);
    const lines: InlinePiece[][] = [];
    let current: InlinePiece[] = [];
    let curW = 0;

    const pushLine = () => {
      // Trim trailing whitespace on wrapped line
      while (current.length > 0 && current[current.length - 1].kind === 'text' && /^ +$/.test(current[current.length - 1].value)) {
        current.pop();
      }
      lines.push(current);
      current = [];
      curW = 0;
    };

    for (const atom of atoms) {
      const isSpace = atom.length === 1 && atom[0].kind === 'text' && /^ +$/.test(atom[0].value);
      if (isSpace && current.length === 0) continue; // skip leading space after wrap
      const atomW = atom.reduce((sum, p) => sum + measurePieceWidth(p, fontSizePt), 0);

      if (curW > 0 && curW + atomW > maxWidth && !isSpace) {
        pushLine();
      }
      // If a single word is wider than maxWidth, break across characters gracefully
      if (atomW > maxWidth && !isSpace) {
        for (const piece of atom) {
          if (piece.kind === 'emoji') {
            const ew = measurePieceWidth(piece, fontSizePt);
            if (curW > 0 && curW + ew > maxWidth) pushLine();
            current.push(piece);
            curW += ew;
          } else {
            for (const ch of piece.value) {
              const cp: InlinePiece = { kind: 'text', value: ch, style: piece.style };
              const cw = measurePieceWidth(cp, fontSizePt);
              if (curW > 0 && curW + cw > maxWidth) pushLine();
              current.push(cp);
              curW += cw;
            }
          }
        }
        continue;
      }
      current.push(...atom);
      curW += atomW;
    }
    if (current.length > 0) pushLine();
    return lines.length > 0 ? lines : [];
  };

  const drawRichLine = (
    line: InlinePiece[],
    x: number,
    baselineY: number,
    fontSizePt: number,
    defaultColorHex: string,
    maxWidth?: number,
    align: ParsedBlock['align'] = 'left'
  ) => {
    const fontMm = fontSizePt * 0.352778;
    const emojiMm = fontMm * 1.06;
    const totalW = line.reduce((sum, p) => sum + measurePieceWidth(p, fontSizePt), 0);
    let cursorX = x;
    if (maxWidth && align === 'center') cursorX = x + Math.max(0, (maxWidth - totalW) / 2);
    else if (maxWidth && align === 'right') cursorX = x + Math.max(0, maxWidth - totalW);

    for (const piece of line) {
      const colHex = piece.style.color || defaultColorHex;
      const w = measurePieceWidth(piece, fontSizePt);
      if (piece.kind === 'emoji') {
        const sprite = getEmojiSprite(piece.value);
        if (sprite) {
          try {
            doc.addImage(
              sprite.dataUrl,
              'PNG',
              cursorX,
              baselineY - fontMm * 0.8,
              emojiMm,
              emojiMm,
              sprite.alias,
              'FAST'
            );
          } catch {
            // Skip silently if image embed fails on unusual emoji
          }
        }
      } else {
        doc.setFont(theme.fontFamily, fontStyleFromInline(piece.style));
        doc.setFontSize(fontSizePt);
        doc.setTextColor(...hexToRgb(colHex));
        doc.text(piece.value, cursorX, baselineY);
      }

      // Draw crisp underline & strikethrough ("cutword") directly under/across styled runs
      if (piece.style.underline) {
        doc.setDrawColor(...hexToRgb(colHex));
        doc.setLineWidth(Math.max(0.16, fontMm * 0.062));
        const uY = baselineY + Math.max(0.28, fontMm * 0.14);
        doc.line(cursorX, uY, cursorX + w, uY);
      }
      if (piece.style.strike) {
        doc.setDrawColor(...hexToRgb(colHex));
        doc.setLineWidth(Math.max(0.18, fontMm * 0.07));
        const sY = baselineY - fontMm * 0.27;
        doc.line(cursorX, sY, cursorX + w, sY);
      }

      cursorX += w;
    }
  };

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

      // Entry Title (preserves emojis in titles!)
      const titleRaw = normalizeKeepEmoji(entry.title || 'Untitled page').trim() || 'Untitled page';
      const titleRuns: TextRun[] = [{ text: titleRaw, style: { ...DEFAULT_INLINE_STYLE, bold: true } }];
      const titleLines = wrapRichLines(titleRuns, contentW, fm.entryTitleSize);
      const titleStep = options.pageFormat === 'a6' ? 5.0 : options.pageFormat === 'a5' ? 6 : 7;
      ensureSpace(Math.max(1, titleLines.length) * (options.pageFormat === 'a6' ? 5.2 : 6.5), headerLabel);
      for (const tl of titleLines) {
        drawRichLine(tl, marginX, y, fm.entryTitleSize, theme.pageText);
        y += titleStep;
      }
      y += 2.6;

      // Mood, Weather & Tag pills (with vector mood face & inline emojis in weather/tags!)
      const pillItems: Array<{ label: string; mood?: number }> = [];
      if (options.includeMoodAndWeather && entry.mood && MOOD_META[entry.mood]) {
        pillItems.push({ label: MOOD_META[entry.mood].label, mood: Math.round(entry.mood) });
      }
      if (options.includeMoodAndWeather && entry.weather) {
        const wRaw = normalizeKeepEmoji(
          `${entry.weather.icon || ''} ${entry.weather.tempC}C ${entry.weather.label}${entry.weather.city ? ` - ${entry.weather.city}` : ''}`
        ).trim();
        if (wRaw) pillItems.push({ label: wRaw });
      }
      if (options.includeTags && entry.tags?.length) {
        for (const tg of entry.tags.slice(0, 5)) {
          const tRaw = normalizeKeepEmoji(tg.name).trim();
          if (tRaw) pillItems.push({ label: `#${tRaw}` });
        }
      }
      if (pillItems.length > 0) {
        let px = marginX;
        const pPt = options.pageFormat === 'a6' ? 6.6 : 7.5;
        const pH = options.pageFormat === 'a6' ? 4.3 : 4.8;
        for (const p of pillItems) {
          const pPieces = splitRunsToPieces([{ text: p.label, style: { ...DEFAULT_INLINE_STYLE } }]);
          const textW = pPieces.reduce((sum, pc) => sum + measurePieceWidth(pc, pPt), 0);
          const moodExtra = p.mood ? 4.0 : 0;
          const pw = textW + moodExtra + 5.5;
          if (px + pw > W - marginX) {
            px = marginX;
            y += pH + 1.4;
          }
          doc.setFillColor(...hexToRgb(theme.chipBg));
          doc.roundedRect(px, y - pH * 0.7, pw, pH, 1.5, 1.5, 'F');
          if (p.mood && MOOD_META[p.mood]) {
            drawVectorMoodFace(doc, px + 3.6, y - pH * 0.2, 1.35, p.mood);
          }
          drawRichLine(pPieces, px + 2.75 + moodExtra, y, pPt, theme.chipText);
          px += pw + 2.2;
        }
        y += 6.5;
      }

      // Thin divider beneath header
      doc.setDrawColor(...hexToRgb(theme.pageAccent));
      doc.setLineWidth(0.35);
      doc.line(marginX, y - 1.5, marginX + 20, y - 1.5);
      y += 4;

      // Body blocks (rich inline styles: bold, italic, underline, strikethrough, color & color emojis)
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
            const hPt = b.kind === 'h1' ? baseBodySize + 3 : baseBodySize + 1.5;
            const hStep = lineH + (b.kind === 'h1' ? 1.4 : 0.8);
            const wrapped = wrapRichLines(b.runs, contentW, hPt);
            ensureSpace(Math.max(1, wrapped.length) * hStep + 2, headerLabel);
            for (const wl of wrapped) {
              drawRichLine(wl, marginX, y, hPt, theme.pageText, contentW, b.align);
              y += hStep;
            }
            y += 2.2;
            continue;
          }
          if (b.kind === 'quote') {
            const wrapped = wrapRichLines(b.runs, contentW - 8, baseBodySize);
            const qH = Math.max(1, wrapped.length) * lineH + 1;
            ensureSpace(qH + 2, headerLabel);
            doc.setDrawColor(...hexToRgb(theme.pageAccent));
            doc.setLineWidth(0.7);
            doc.line(marginX + 2, y - 3, marginX + 2, y + qH - 4.5);
            for (const wl of wrapped) {
              drawRichLine(wl, marginX + 6, y, baseBodySize, theme.pageMuted, contentW - 8, b.align);
              y += lineH;
            }
            y += 2.8;
            continue;
          }
          if (b.kind === 'check') {
            const wrapped = wrapRichLines(b.runs, contentW - 7, baseBodySize);
            ensureSpace(Math.max(1, wrapped.length) * lineH + 1, headerLabel);
            doc.setDrawColor(...hexToRgb(theme.pageAccent));
            doc.setLineWidth(0.35);
            doc.rect(marginX, y - 3, 3.2, 3.2, 'S');
            if (b.checked) {
              doc.line(marginX + 0.6, y - 1.3, marginX + 1.4, y - 0.4);
              doc.line(marginX + 1.4, y - 0.4, marginX + 2.7, y - 2.3);
            }
            for (const wl of wrapped) {
              drawRichLine(wl, marginX + 5.5, y, baseBodySize, theme.pageText);
              y += lineH;
            }
            y += 1.8;
            continue;
          }
          if (b.kind === 'bullet' || b.kind === 'numbered') {
            const wrapped = wrapRichLines(b.runs, contentW - 7, baseBodySize);
            ensureSpace(Math.max(1, wrapped.length) * lineH + 1, headerLabel);
            if (b.kind === 'bullet') {
              doc.setFillColor(...hexToRgb(theme.pageAccent));
              doc.circle(marginX + 2.2, y - baseBodySize * 0.11, 0.72, 'F');
            } else {
              doc.setFont(theme.fontFamily, 'normal');
              doc.setFontSize(baseBodySize);
              doc.setTextColor(...hexToRgb(theme.pageText));
              doc.text(`${b.index || 1}.`, marginX + 1, y);
            }
            for (const wl of wrapped) {
              drawRichLine(wl, marginX + 6, y, baseBodySize, theme.pageText);
              y += lineH;
            }
            y += 1.4;
            continue;
          }

          // Paragraph
          const wrapped = wrapRichLines(b.runs, contentW, baseBodySize);
          for (const line of wrapped) {
            ensureSpace(lineH + 1, headerLabel);
            drawRichLine(line, marginX, y, baseBodySize, theme.pageText, contentW, b.align);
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
      doc.setFontSize(options.pageFormat === 'a6' ? 6.2 : 8);
      doc.setTextColor(...hexToRgb(theme.pageMuted));
      const num = options.includeCover ? p - 1 : p;
      const denom = options.includeCover ? totalPages - 1 : totalPages;
      doc.text(`${num} / ${denom}`, W / 2, fm.pageNumY, { align: 'center' });
    }
  }

  const safeSlug = titleClean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'velvet-journal';
  const filename = `${safeSlug}-${theme.id}-${new Date().toISOString().slice(0, 10)}.pdf`;
  if (isCapacitorAndroidPdf()) {
    const dataUri = doc.output('datauristring');
    const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;
    const saved = await NativePdfExport.savePdf({ filename, base64, openAfterSave: true });
    return { filename: saved.filename || filename, pageCount: totalPages, nonLatinWarning, savedPath: saved.savedPath };
  }
  doc.save(filename);
  return { filename, pageCount: totalPages, nonLatinWarning };
}

// Opens a themed print-ready HTML edition for full Unicode / emoji fidelity via system Print -> Save as PDF
export async function openPrintableDiaryEdition(entries: Entry[], options: DiaryPdfOptions): Promise<void> {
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
      const bodyText = e.bodyHtml && e.bodyHtml.trim()
        ? sanitizeEntryHtml(e.bodyHtml)
        : esc(e.body || '').replace(/\n/g, '<br>');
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
          <div class="kicker">${esc(theme.coverLabel || 'PERSONAL DIARY EDITION')}</div>
          <h1>${esc(options.title || 'My Velvet Journal')}</h1>
          ${options.subtitle ? `<p class="sub">${esc(options.subtitle)}</p>` : ''}
          <div class="cover-meta">${esc(spanLabel || String(new Date().getFullYear()))} • ${ordered.length} ${ordered.length === 1 ? 'Page' : 'Pages'}</div>
        </div>
      </section>`
    : '';

  // 2-page full-fit Mood Snapshot + Year Calendar with REAL Unicode emojis for Print Edition
  let overviewHtml = '';
  if (options.includeSummary) {
    const { years, dayMap } = buildCalendarIndex(ordered);
    const moodCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let moodTotal = 0;
    for (const e of ordered) {
      if (e.mood && e.mood >= 1 && e.mood <= 5) {
        moodCounts[Math.round(e.mood)] += 1;
        moodTotal += 1;
      }
    }
    const tagCounts = new Map<string, number>();
    if (options.includeTags) {
      for (const e of ordered) {
        for (const tg of e.tags || []) {
          tagCounts.set(tg.name, (tagCounts.get(tg.name) || 0) + 1);
        }
      }
    }
    const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

    const moodBarsHtml = [5, 4, 3, 2, 1]
      .map((m) => {
        const pct = moodTotal > 0 ? Math.round((moodCounts[m] / moodTotal) * 100) : 0;
        return `<div class="mood-row">
          <span class="mood-emoji">${MOOD_EMOJIS[m]}</span>
          <span class="mood-name">${esc(MOOD_META[m].label)}</span>
          <div class="mood-track"><div class="mood-fill" style="width:${pct}%;background:${MOOD_META[m].color};"></div></div>
          <span class="mood-pct">${pct}%</span>
        </div>`;
      })
      .join('');

    const legendHtml = [5, 4, 3, 2, 1]
      .map((m) => `<span class="leg-item">${MOOD_EMOJIS[m]} ${esc(MOOD_META[m].label)}</span>`)
      .join('');

    const buildHalfGrid = (year: number, startMonth: number) => {
      let cards = '';
      for (let i = 0; i < 6; i++) {
        const mIdx = startMonth + i;
        const firstDay = new Date(year, mIdx, 1).getDay();
        const daysInMonth = new Date(year, mIdx + 1, 0).getDate();
        let loggedDays = 0;
        const blanks = '<div></div>'.repeat(firstDay);
        let dayCells = '';
        for (let d = 1; d <= daysInMonth; d++) {
          const key = `${year}-${String(mIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const info = dayMap.get(key);
          if (info) loggedDays += 1;
          const mark =
            info && info.mood && MOOD_EMOJIS[info.mood]
              ? `<span class="cal-emoji">${MOOD_EMOJIS[info.mood]}</span>`
              : info
              ? `<span class="cal-ring"></span>`
              : `<span class="cal-dot"></span>`;
          dayCells += `<div class="cal-cell${info?.isFavorite ? ' fav' : ''}${info ? ' logged' : ''}">
            <span class="cal-num">${d}</span>${mark}
          </div>`;
        }
        const wd = CAL_WEEKDAYS.map((w) => `<div class="cal-wd">${w}</div>`).join('');
        cards += `<div class="cal-card">
          <div class="cal-card-head"><strong>${CAL_MONTHS[mIdx]}</strong><span>${loggedDays > 0 ? `${loggedDays}d` : '—'}</span></div>
          <div class="cal-grid">${wd}${blanks}${dayCells}</div>
        </div>`;
      }
      return `<div class="cal-half-grid">${cards}</div>`;
    };

    const tagsHtml = topTags.length
      ? `<div class="pills" style="margin:6px 0 8px;">${topTags
          .map(([n, c]) => `<span class="pill">${esc(n)} (${c})</span>`)
          .join('')}</div>`
      : '';

    const isA6 = options.pageFormat === 'a6';
    const exportedStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    overviewHtml = years
      .map((year, yIdx) => {
        const sheetA =
          yIdx === 0
            ? `<section class="sheet ov-sheet${options.includeCover ? ' break-before' : ''}">
                <div class="ov-top-row">
                  <div>
                    <h2 class="ov-title">About This Volume</h2>
                    <div class="accent-bar" style="margin:4px 0 0;"></div>
                  </div>
                  <span class="pill">${ordered.length} ${ordered.length === 1 ? 'Page' : 'Pages'}</span>
                </div>
                <div class="mood-box">
                  <div class="mood-box-title">Mood Snapshot${moodTotal === 0 ? ' <span class="muted-italic">No moods yet</span>' : ''}</div>
                  ${moodBarsHtml}
                </div>
                ${tagsHtml}
                <div class="cal-sec-head"><strong>${year} Year Calendar — Jan to Jun</strong><span>Mood shown under each date</span></div>
                ${buildHalfGrid(year, 0)}
                <div class="ov-footer">Exported privately from Velvet Journal on ${esc(exportedStr)}</div>
              </section>`
            : `<section class="sheet ov-sheet break-before">
                <div class="ov-top-row">
                  <div>
                    <h2 class="ov-title">${year} Calendar — Jan to Jun</h2>
                    <div class="accent-bar" style="margin:4px 0 0;"></div>
                  </div>
                  <div class="leg-row">${legendHtml}</div>
                </div>
                ${buildHalfGrid(year, 0)}
                <div class="ov-footer">${year} • Page 1 of 2</div>
              </section>`;
        const sheetB = `<section class="sheet ov-sheet break-before">
          <div class="ov-top-row">
            <div>
              <h2 class="ov-title">${year} Calendar — Jul to Dec</h2>
              <div class="accent-bar" style="margin:4px 0 0;"></div>
            </div>
            <div class="leg-row">${legendHtml}</div>
          </div>
          ${buildHalfGrid(year, 6)}
          <div class="ov-footer">${isA6 ? `${year} • Page 2 of 2` : `Exported privately from Velvet Journal on ${esc(exportedStr)}`}</div>
        </section>`;
        return sheetA + sheetB;
      })
      .join('');
  }

  const isA6Print = options.pageFormat === 'a6';
  const isA5Print = options.pageFormat === 'a5';
  const fullHtml = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(options.title || 'Velvet Journal')}</title>
    <style>
      @page { size: ${options.pageFormat.toUpperCase()} portrait; margin: 0; }
      * { box-sizing: border-box; }
      body { margin: 0; background: #222; font-family: ${fontCss}; color: ${theme.pageText}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .cover { width: 100%; height: 100vh; background: ${theme.coverBg}; color: ${theme.coverText}; display: flex; align-items: center; justify-content: center; page-break-after: always; padding: ${isA6Print ? '18px' : '36px'}; text-align: center; }
      .cover-inner { border: 2px solid ${theme.coverBorder}; padding: ${isA6Print ? '28px 18px' : '60px 36px'}; width: 100%; max-width: 560px; }
      .kicker { letter-spacing: 0.16em; font-size: ${isA6Print ? '9px' : '11px'}; color: ${theme.coverSub}; margin-bottom: ${isA6Print ? '10px' : '18px'}; }
      .cover h1 { font-size: ${isA6Print ? '20px' : '32px'}; margin: 0 0 10px; }
      .cover .sub { font-style: italic; color: ${theme.coverSub}; margin: 0 0 ${isA6Print ? '20px' : '36px'}; font-size: ${isA6Print ? '11px' : '14px'}; }
      .cover-meta { font-size: ${isA6Print ? '10px' : '12px'}; color: ${theme.coverSub}; }
      .sheet { background: ${theme.pageBg}; padding: ${isA6Print ? '14px 16px' : isA5Print ? '24px 28px' : '34px 40px'}; min-height: 100vh; }
      .ov-sheet { height: 100vh; display: flex; flex-direction: column; gap: ${isA6Print ? '6px' : isA5Print ? '10px' : '14px'}; overflow: hidden; }
      .break-before { page-break-before: always; }
      .ov-top-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .ov-title { font-size: ${isA6Print ? '13px' : isA5Print ? '18px' : '22px'}; margin: 0; }
      .mood-box { display: flex; flex-direction: column; gap: ${isA6Print ? '2px' : '5px'}; }
      .mood-box-title { font-size: ${isA6Print ? '9px' : '11px'}; font-weight: 700; margin-bottom: 2px; display: flex; justify-content: space-between; }
      .muted-italic { font-weight: 400; font-style: italic; color: ${theme.pageMuted}; }
      .mood-row { display: flex; align-items: center; gap: ${isA6Print ? '4px' : '8px'}; font-size: ${isA6Print ? '8px' : isA5Print ? '10px' : '11.5px'}; }
      .mood-emoji { width: ${isA6Print ? '11px' : '16px'}; text-align: center; }
      .mood-name { width: ${isA6Print ? '28px' : '42px'}; }
      .mood-track { flex: 1; height: ${isA6Print ? '5px' : isA5Print ? '8px' : '10px'}; border-radius: 99px; background: ${theme.chipBg}; overflow: hidden; }
      .mood-fill { height: 100%; border-radius: 99px; }
      .mood-pct { width: ${isA6Print ? '22px' : '34px'}; text-align: right; color: ${theme.pageMuted}; }
      .leg-row { display: flex; flex-wrap: wrap; gap: ${isA6Print ? '5px' : '10px'}; font-size: ${isA6Print ? '7.5px' : '10px'}; color: ${theme.pageMuted}; }
      .leg-item { white-space: nowrap; }
      .cal-sec-head { display: flex; justify-content: space-between; align-items: baseline; font-size: ${isA6Print ? '8.5px' : '11px'}; color: ${theme.pageText}; }
      .cal-sec-head span { font-size: ${isA6Print ? '7.5px' : '9.5px'}; font-style: italic; color: ${theme.pageMuted}; }
      .cal-half-grid { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(3, 1fr); gap: ${isA6Print ? '5px' : isA5Print ? '8px' : '12px'}; }
      .cal-card { border: 1px solid ${theme.pageBorder}; border-radius: ${isA6Print ? '4px' : '8px'}; padding: ${isA6Print ? '3px 4px' : isA5Print ? '6px 8px' : '10px 12px'}; display: flex; flex-direction: column; min-height: 0; }
      .cal-card-head { display: flex; justify-content: space-between; font-size: ${isA6Print ? '7.5px' : isA5Print ? '10px' : '12px'}; padding-bottom: 2px; border-bottom: 1px solid ${theme.pageLine}; margin-bottom: 2px; }
      .cal-card-head span { color: ${theme.pageAccent}; font-size: ${isA6Print ? '6.5px' : '9px'}; }
      .cal-grid { flex: 1; display: grid; grid-template-columns: repeat(7, 1fr); grid-template-rows: auto repeat(6, 1fr); align-items: center; text-align: center; }
      .cal-wd { font-size: ${isA6Print ? '6px' : isA5Print ? '7.5px' : '9px'}; font-weight: 700; color: ${theme.pageMuted}; }
      .cal-cell { display: flex; flex-direction: column; align-items: center; justify-content: center; border-radius: 4px; height: 100%; }
      .cal-cell.fav { background: ${theme.chipBg}; }
      .cal-num { font-size: ${isA6Print ? '6px' : isA5Print ? '8px' : '10px'}; line-height: 1.05; color: ${theme.pageMuted}; }
      .cal-cell.logged .cal-num { font-weight: 700; color: ${theme.pageText}; }
      .cal-emoji { font-size: ${isA6Print ? '6.5px' : isA5Print ? '10px' : '13px'}; line-height: 1.05; }
      .cal-ring { width: ${isA6Print ? '4px' : '7px'}; height: ${isA6Print ? '4px' : '7px'}; border-radius: 50%; border: 1px solid ${theme.pageAccent}; display: inline-block; margin-top: 1px; }
      .cal-dot { width: 2px; height: 2px; border-radius: 50%; background: ${theme.pageLine}; display: inline-block; margin-top: 2px; }
      .ov-footer { font-size: ${isA6Print ? '7px' : '9.5px'}; font-style: italic; color: ${theme.pageMuted}; text-align: center; }
      .meta { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: ${theme.pageAccent}; margin-bottom: 8px; }
      h2 { font-size: 21px; margin: 0 0 8px; }
      .pills { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
      .pill { background: ${theme.chipBg}; color: ${theme.chipText}; padding: 3px 9px; border-radius: 99px; font-size: ${isA6Print ? '8px' : '11px'}; }
      .accent-bar { width: 48px; height: 2px; background: ${theme.pageAccent}; margin: 10px 0 16px; }
      .body { font-size: 13px; line-height: 1.7; white-space: normal; }
      .body h1 { font-size: 19px; margin: 12px 0 6px; }
      .body h2, .body h3 { font-size: 15.5px; margin: 10px 0 4px; }
      .body blockquote { border-left: 3px solid ${theme.pageAccent}; margin: 8px 0; padding: 2px 0 2px 12px; font-style: italic; color: ${theme.pageMuted}; }
      .body ul, .body ol { padding-left: 20px; margin: 6px 0; }
      .body hr { border: none; border-top: 1px solid ${theme.pageBorder}; margin: 12px 0; }
      .body s, .body strike { text-decoration: line-through; }
      .body u { text-decoration: underline; }
      .body a { color: ${theme.pageAccent}; text-decoration: underline; }
      .body .vj-check-line { display: flex; align-items: flex-start; gap: 7px; margin: 3px 0; }
      .body .vj-check-line input[type="checkbox"] { margin-top: 4px; accent-color: ${theme.pageAccent}; }
    </style></head><body>${coverHtml}${overviewHtml}${pagesHtml}</body></html>`;

  if (isCapacitorAndroidPdf()) {
    await NativePdfExport.printHtml({ title: options.title || 'Velvet Journal', html: fullHtml });
    return;
  }

  const win = window.open('', '_blank', 'width=860,height=720');
  if (!win) {
    throw new Error('Popup blocked — allow popups to open the printable diary edition.');
  }
  win.document.write(fullHtml);
  win.document.close();
  win.focus();
  window.setTimeout(() => win.print(), 250);
}
