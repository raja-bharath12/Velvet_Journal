import type { DarkTheme, LightTheme, ThemeColor } from './types';

export const APP_NAME = 'Velvet Journal';

export const LIGHT_THEMES: Array<{ id: LightTheme; label: string; bg: string; card: string; line: string }> = [
  { id: 'light', label: 'Light', bg: '#f6f6fa', card: '#ffffff', line: '#c7c7d4' },
  { id: 'paper', label: 'Paper', bg: '#f0e6d2', card: '#fcf7ec', line: '#c9b898' },
  { id: 'lavender', label: 'Lavender', bg: '#ebe3f8', card: '#f8f4fe', line: '#baa9da' },
  { id: 'steel', label: 'Steel', bg: '#e4ecf4', card: '#f4f8fc', line: '#adc0d4' },
];

export const DARK_THEMES: Array<{ id: DarkTheme; label: string; bg: string; card: string; line: string }> = [
  { id: 'dark', label: 'Dark', bg: '#15121d', card: '#221d2d', line: '#514763' },
  { id: 'black', label: 'Black', bg: '#000000', card: '#111111', line: '#383838' },
  { id: 'dim', label: 'Dim', bg: '#1b2029', card: '#262d3a', line: '#4d5669' },
  { id: 'midnight', label: 'Midnight', bg: '#0a1224', card: '#14203b', line: '#31446b' },
];

export const THEME_COLORS: Array<{ id: ThemeColor; label: string; hex: string; hover: string; soft: string }> = [
  { id: 'violet', label: 'Violet', hex: '#9e43f0', hover: '#b262f8', soft: 'rgba(158, 67, 240, 0.18)' },
  { id: 'orchid', label: 'Orchid', hex: '#c842e2', hover: '#d962f0', soft: 'rgba(200, 66, 226, 0.18)' },
  { id: 'pink', label: 'Pink', hex: '#ec5ea8', hover: '#f478b9', soft: 'rgba(236, 94, 168, 0.18)' },
  { id: 'magenta', label: 'Magenta', hex: '#e12673', hover: '#ee468b', soft: 'rgba(225, 38, 115, 0.18)' },
  { id: 'red', label: 'Red', hex: '#e53935', hover: '#ef5350', soft: 'rgba(229, 57, 53, 0.18)' },
  { id: 'orange', label: 'Orange', hex: '#ec6b13', hover: '#f58438', soft: 'rgba(236, 107, 19, 0.18)' },
  { id: 'blue', label: 'Blue', hex: '#3b6df0', hover: '#5884f5', soft: 'rgba(59, 109, 240, 0.18)' },
  { id: 'sky', label: 'Sky', hex: '#1490dc', hover: '#34a7ed', soft: 'rgba(20, 144, 220, 0.18)' },
  { id: 'green', label: 'Green', hex: '#0d9a55', hover: '#20b56c', soft: 'rgba(13, 154, 85, 0.18)' },
  { id: 'lime', label: 'Lime', hex: '#63a818', hover: '#7bc22b', soft: 'rgba(99, 168, 24, 0.18)' },
];

export const TAG_COLORS = [
  '#5d5d66', '#724658', '#754d33', '#525f39', '#8f372e', '#a3510f',
  '#966e00', '#6d6b00', '#486e09', '#0d7e39', '#0c7356', '#0b6e7a',
  '#15728c', '#2656a3', '#4e46a3', '#713ea8', '#8c3d82', '#9c3059',
];

export const FONTS = [
  { name: 'Plus Jakarta Sans', stack: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif" },
  { name: 'Inter', stack: "'Inter', system-ui, sans-serif" },
  { name: 'Newsreader', stack: "'Newsreader', Georgia, serif" },
  { name: 'Roboto', stack: "'Roboto', system-ui, sans-serif" },
  { name: 'Source Sans 3', stack: "'Source Sans 3', system-ui, sans-serif" },
  { name: 'Nunito', stack: "'Nunito', system-ui, sans-serif" },
  { name: 'Lora', stack: "'Lora', Georgia, serif" },
  { name: 'Merriweather', stack: "'Merriweather', Georgia, serif" },
  { name: 'Playfair Display', stack: "'Playfair Display', Georgia, serif" },
  { name: 'Caveat', stack: "'Caveat', cursive" },
  { name: 'JetBrains Mono', stack: "'JetBrains Mono', monospace" },
];

export const FONT_SIZES = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24];
export const LINE_SPACINGS = [1.2, 1.4, 1.55, 1.7, 1.85, 2.0];

export const MOOD_META: Record<number, { label: string; color: string }> = {
  1: { label: 'Awful', color: '#e53935' },
  2: { label: 'Low', color: '#3b82f6' },
  3: { label: 'Okay', color: '#8e8e98' },
  4: { label: 'Good', color: '#7cb342' },
  5: { label: 'Great', color: '#1b9e3e' },
};

export const DAILY_PROMPTS = [
  'What small moment today made you pause and smile?',
  'If you could give your future self one reminder from today, what would it be?',
  'What took the most energy today, and what restored it?',
  'Describe today in three words — then unpack why.',
  'Who are you grateful for right now, and why?',
  'What is one thing you are ready to let go of this week?',
  'What did you learn about yourself today?',
];

export const EDITOR_TEXT_COLORS = [
  { label: 'Default', value: '' },
  { label: 'Violet', value: '#c084fc' },
  { label: 'Pink', value: '#f472b6' },
  { label: 'Amber', value: '#fbbf24' },
  { label: 'Emerald', value: '#34d399' },
  { label: 'Sky', value: '#38bdf8' },
  { label: 'Rose', value: '#fb7185' },
];

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ar', label: 'العربية' },
  { code: 'pt', label: 'Português' },
  { code: 'ja', label: '日本語' },
  { code: 'ru', label: 'Русский' },
  { code: 'zh', label: '中文' },
];

const UI_STRINGS: Record<string, Record<string, string>> = {
  en: {
    search: 'Search',
    entries: 'Pages',
    favorites: 'Favorites',
    calendar: 'Calendar',
    explore: 'Explore',
    gallery: 'Gallery',
    tags: 'Tags',
    createTag: 'Create tag',
    deleted: 'Deleted',
    suggestIdea: 'Suggest an idea',
    settings: 'Settings',
    newEntry: 'New page',
    pickEntry: 'Pick a page',
    noImages: 'No images yet',
    noImagesDesc: 'All the images from your pages will appear here',
    saved: 'Saved',
    saving: 'Saving…',
  },
  es: { search: 'Buscar', entries: 'Entradas', calendar: 'Calendario', explore: 'Explorar', gallery: 'Galería', tags: 'Etiquetas', createTag: 'Crear etiqueta', deleted: 'Eliminados', suggestIdea: 'Sugerir idea', settings: 'Ajustes', newEntry: 'Nueva entrada', pickEntry: 'Elige una entrada', noImages: 'Sin imágenes aún', noImagesDesc: 'Todas las imágenes aparecerán aquí', saved: 'Guardado', saving: 'Guardando…' },
  fr: { search: 'Rechercher', entries: 'Entrées', calendar: 'Calendrier', explore: 'Explorer', gallery: 'Galerie', tags: 'Tags', createTag: 'Créer un tag', deleted: 'Corbeille', suggestIdea: 'Suggérer une idée', settings: 'Paramètres', newEntry: 'Nouvelle entrée', pickEntry: 'Choisir une entrée', noImages: 'Aucune image', noImagesDesc: 'Toutes vos images apparaîtront ici', saved: 'Enregistré', saving: 'Enregistrement…' },
  de: { search: 'Suchen', entries: 'Einträge', calendar: 'Kalender', explore: 'Entdecken', gallery: 'Galerie', tags: 'Tags', createTag: 'Tag erstellen', deleted: 'Gelöscht', suggestIdea: 'Idee vorschlagen', settings: 'Einstellungen', newEntry: 'Neuer Eintrag', pickEntry: 'Eintrag wählen', noImages: 'Noch keine Bilder', noImagesDesc: 'Alle Bilder erscheinen hier', saved: 'Gespeichert', saving: 'Speichern…' },
  hi: { search: 'खोजें', entries: 'प्रविष्टियाँ', calendar: 'कैलेंडर', explore: 'एक्सप्लोर', gallery: 'गैलरी', tags: 'टैग', createTag: 'टैग बनाएँ', deleted: 'हटाए गए', suggestIdea: 'सुझाव दें', settings: 'सेटिंग्स', newEntry: 'नई प्रविष्टि', pickEntry: 'प्रविष्टि चुनें', noImages: 'अभी कोई चित्र नहीं', noImagesDesc: 'आपकी प्रविष्टियों के सभी चित्र यहाँ दिखेंगे', saved: 'सहेजा गया', saving: 'सहेज रहा है…' },
  ar: { search: 'بحث', entries: 'اليوميات', calendar: 'التقويم', explore: 'استكشاف', gallery: 'المعرض', tags: 'الوسوم', createTag: 'إنشاء وسم', deleted: 'المحذوفات', suggestIdea: 'اقترح فكرة', settings: 'الإعدادات', newEntry: 'تدوينة جديدة', pickEntry: 'اختر تدوينة', noImages: 'لا توجد صور بعد', noImagesDesc: 'ستظهر صورك هنا', saved: 'تم الحفظ', saving: 'جارٍ الحفظ…' },
  pt: { search: 'Pesquisar', entries: 'Entradas', calendar: 'Calendário', explore: 'Explorar', gallery: 'Galeria', tags: 'Tags', createTag: 'Criar tag', deleted: 'Excluídos', suggestIdea: 'Sugerir ideia', settings: 'Configurações', newEntry: 'Nova entrada', pickEntry: 'Escolha uma entrada', noImages: 'Sem imagens ainda', noImagesDesc: 'Suas imagens aparecerão aqui', saved: 'Salvo', saving: 'Salvando…' },
  ja: { search: '検索', entries: 'エントリー', calendar: 'カレンダー', explore: '探索', gallery: 'ギャラリー', tags: 'タグ', createTag: 'タグを作成', deleted: 'ゴミ箱', suggestIdea: 'アイデア提案', settings: '設定', newEntry: '新規エントリー', pickEntry: 'エントリーを選択', noImages: '画像がありません', noImagesDesc: 'エントリーの画像がここに表示されます', saved: '保存済み', saving: '保存中…' },
  ru: { search: 'Поиск', entries: 'Записи', calendar: 'Календарь', explore: 'Обзор', gallery: 'Галерея', tags: 'Теги', createTag: 'Создать тег', deleted: 'Удалённые', suggestIdea: 'Предложить идею', settings: 'Настройки', newEntry: 'Новая запись', pickEntry: 'Выберите запись', noImages: 'Пока нет фото', noImagesDesc: 'Все изображения появятся здесь', saved: 'Сохранено', saving: 'Сохранение…' },
  zh: { search: '搜索', entries: '日记', calendar: '日历', explore: '探索', gallery: '图库', tags: '标签', createTag: '创建标签', deleted: '已删除', suggestIdea: '提出建议', settings: '设置', newEntry: '新建日记', pickEntry: '选择一篇日记', noImages: '暂无图片', noImagesDesc: '所有图片都会显示在这里', saved: '已保存', saving: '保存中…' },
};

export function t(lang: string, key: string): string {
  return UI_STRINGS[lang]?.[key] || UI_STRINGS.en[key] || key;
}

export function getFontStack(fontName: string): string {
  return FONTS.find((f) => f.name === fontName)?.stack || `'Plus Jakarta Sans', system-ui, sans-serif`;
}

export const WHATS_NEW = [
  {
    version: '2.2.0 — Biometric Lock, Year in Review & Hardened Security',
    date: '2027',
    items: [
      'Fast device-bound WebAuthn Fingerprint / Face / Windows Hello unlock with optional auto-prompt and native offline Android BiometricPrompt plugin.',
      'One-tap entry templates (Morning check-in, 3 Gratitudes, Evening reflection) and writing streak pill on the Entries header.',
      'Exportable Year in Review PNG card inside Explore (no private diary text included).',
      'Live Saved / Saving / Offline status indicator with automatic local draft recovery.',
      'Left/right swipe navigation inside Settings and between Entries, Calendar, and Explore on mobile.',
      'Dynamic mobile status & bottom bar theme colors, real PWA daily reminder notifications, and desktop shortcuts (Ctrl+K, Ctrl+N / Alt+N, Ctrl+L).',
      'Full security audit fixes: strict allowlist HTML sanitizer, CSRF/header hardening, code-split bundle, and password-confirmed account deletion.',
    ],
  },
  {
    version: '2.1.0 — Velvet Journal Cross-Platform Edition',
    date: '2027',
    items: [
      'New original brand, Velvet Journal, with custom gradient aura themes and Plus Jakarta Sans / Newsreader typography.',
      'Full Rich Text Editor toolbar: Bold, Italic, Underline, Strikethrough, Headings, Lists, Checklists, Alignment, Text Colors, Links, Dividers, Undo/Redo, Duplicate, Export, and live Speech-to-Text.',
      'Voice Notes recording & inline audio playback stored right inside your diary entries.',
      'Calendar Split-View with circular mood rings and quick action buttons (New entry, Add mood, Voice note).',
      'Explore 7-day circular Activity strip, Total entries / Current streak / Best streak row, and Month-labeled heatmap.',
      'Android APK (standalone offline-capable via Capacitor), Windows PC Desktop (Electron), and Microsoft Store MSIX packaging ready.',
    ],
  },
];

export const AVATAR_COLORS = [
  '#9e43f0', '#c842e2', '#3b6df0', '#1490dc', '#0d9a55',
  '#63a818', '#ec6b13', '#e53935', '#e12673', '#ec5ea8',
];
