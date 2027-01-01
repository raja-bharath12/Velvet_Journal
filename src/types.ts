export interface User {
  id: string;
  email: string | null;
  name: string;
  gender: string;
  age: string;
  avatarColor: string;
  avatarUrl: string | null;
  googleLinked: boolean;
  googleEmail: string | null;
  googlePicture?: string | null;
  googleDriveConnected?: boolean;
  googleDriveEmail?: string | null;
  pinEnabled: boolean;
  dayLockEnabled?: boolean;
  pastEditLockEnabled?: boolean;
  pastEditUnlocked?: boolean;
  lockedDates?: string[];
  unlockedDates?: string[];
  webauthnEnabled: boolean;
  isGuest: boolean;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type LightTheme = 'light' | 'paper' | 'lavender' | 'steel';
export type DarkTheme = 'dark' | 'black' | 'dim' | 'midnight';
export type ThemeColor =
  | 'orchid'
  | 'pink'
  | 'magenta'
  | 'red'
  | 'orange'
  | 'blue'
  | 'violet'
  | 'sky'
  | 'green'
  | 'lime';

export interface Settings {
  themeMode: ThemeMode;
  lightTheme: LightTheme;
  darkTheme: DarkTheme;
  themeColor: ThemeColor;
  dailyReminder: boolean;
  reminderTime: string;
  language: string;
  rtlText: boolean;
  fontFamily: string;
  fontSize: number;
  lineSpacing: number;
  entryOrder: 'newest' | 'oldest' | 'updated';
  showImagesInFeed: boolean;
  showTimeOnCard: boolean;
  showDayOfWeek: boolean;
  showTagsOnCard: boolean;
  showOnThisDay: boolean;
  moreOnThisDay: boolean;
  alwaysShowTitle: boolean;
  checkSpelling: boolean;
  trackMood: boolean;
  moodStyle: number;
  showTags: boolean;
  calendarView: 'month' | 'week' | 'year';
  openCalendarOnStartup: boolean;
  firstDayOfWeek: 'auto' | 'sunday' | 'monday' | 'saturday';
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  entryCount?: number;
  createdAt: string;
}

export interface Attachment {
  id: string;
  entryId: string;
  url: string;
  filename: string;
  originalName: string;
  mimeType: string;
  kind?: 'image' | 'audio';
  size: number;
  createdAt: string;
}

export interface WeatherInfo {
  tempC: number;
  label: string;
  icon: string;
  city: string;
  humidity?: number;
  windKmh?: number;
  country?: string;
  source?: string;
}

export interface HistoricalEvent {
  year: number;
  text: string;
  title: string;
  url: string;
}

export interface GeocodeCity {
  name: string;
  admin1: string;
  country: string;
  lat: number;
  lon: number;
  label: string;
}

export interface StorageStats {
  dbBytes: number;
  uploadsBytes: number;
  totalEntries: number;
  trashedEntries: number;
  totalTags: number;
  totalImages: number;
  totalAudio: number;
  lastEntryUpdatedAt: string | null;
}

export interface Entry {
  id: string;
  title: string;
  body: string;
  bodyHtml?: string;
  mood: number | null;
  weather?: WeatherInfo | null;
  entryDate: string;
  isPinned: boolean;
  isFavorite: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tags: Tag[];
  attachments: Attachment[];
  isDayLocked?: boolean;
  reason?: string;
}

export interface GalleryImage {
  id: string;
  entryId: string;
  url: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  entryTitle: string;
  entryDate: string;
  mood: number | null;
}

export interface SessionInfo {
  id: string;
  deviceLabel: string;
  isCurrent: boolean;
  isLocked: boolean;
  createdAt: string;
  lastActiveAt: string;
  expiresAt?: string;
}

export interface AuditLog {
  id: string;
  action: string;
  detail: string;
  ip: string;
  createdAt: string;
}

export interface GoogleAuthStatus {
  configured: boolean;
  redirectUri: string;
  scopes: string[];
  driveScope?: string;
  missingKeys: string[];
}

export interface DriveStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  scope: string;
  redirectUri: string;
}

export type DriveSyncPhase =
  | 'disconnected'
  | 'vault_locked'
  | 'needs_setup'
  | 'idle'
  | 'syncing'
  | 'offline_pending'
  | 'quota_full'
  | 'reconnect_required'
  | 'error';

export interface DriveSyncState {
  phase: DriveSyncPhase;
  lastSyncedAt: string | null;
  pendingShards: number;
  pendingMedia: number;
  remoteBytes: number;
  message: string | null;
  email: string | null;
}

export interface MailStatus {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  missingKeys: string[];
}

export interface DayLockStatus {
  hasPassword: boolean;
  lockedDates: string[];
  unlockedDates: string[];
  mail: MailStatus;
  recoveryEmail: string;
  hasRecoveryEmail: boolean;
}

export interface WeekStripDay {
  date: string;
  dayNum: number;
  dayLabel: string;
  isToday: boolean;
  count: number;
  avgMood: number | null;
}

export interface StatsResponse {
  heatmap: Array<{
    date: string;
    dayOfWeek: number;
    count: number;
    avgMood: number | null;
  }>;
  weekStrip?: WeekStripDay[];
  period: {
    type: 'month' | 'year' | 'all';
    year: number;
    month: number;
    label: string;
    entriesCount: number;
    daysWithEntries: number;
    totalDays: number;
  };
  tagBreakdown: Array<{
    id: string;
    name: string;
    color: string;
    count: number;
  }>;
  moodTrend: Array<{
    date: string;
    label: string;
    mood: number;
    count: number;
  }>;
  moodDistribution: Array<{
    mood: number;
    label: string;
    count: number;
    percent: number;
  }>;
  moodTotal: number;
  averageMood: number | null;
  averageMoodRounded: number | null;
  averageMoodLabel: string;
  streaks: { current: number; longest: number };
  totalEntriesAllTime: number;
  yearInDots: {
    year: number;
    months: Array<{
      month: number;
      name: string;
      days: Array<{ date: string; day: number; count: number; avgMood: number | null }>;
    }>;
  };
}

export interface Idea {
  id: string;
  category: string;
  message: string;
  rating: number | null;
  createdAt: string;
}

export type ActiveView = 'entries' | 'calendar' | 'explore' | 'gallery' | 'deleted' | 'tag';

export type SettingsSection =
  | 'appearance'
  | 'notifications'
  | 'security'
  | 'language'
  | 'formatting'
  | 'entries'
  | 'mood'
  | 'tags'
  | 'calendar'
  | 'data'
  | 'whats-new'
  | 'contact'
  | 'mobile'
  | 'about'
  | 'rate'
  | 'profile';
