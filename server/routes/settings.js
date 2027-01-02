const express = require('express');
const { db, getSettings } = require('../db');
const { requireAuth, requireUnlocked } = require('../auth');

const router = express.Router();
router.use(requireAuth, requireUnlocked);

const ALLOWED_THEMES_LIGHT = new Set(['light', 'paper', 'lavender', 'steel']);
const ALLOWED_THEMES_DARK = new Set(['dark', 'black', 'dim', 'midnight']);
const ALLOWED_MODES = new Set(['system', 'light', 'dark']);
const ALLOWED_COLORS = new Set([
  'orchid', 'pink', 'magenta', 'red', 'orange',
  'blue', 'violet', 'sky', 'green', 'lime',
]);
const ALLOWED_ORDERS = new Set(['newest', 'oldest', 'updated']);
const ALLOWED_CAL_VIEWS = new Set(['month', 'week', 'year']);
const ALLOWED_FIRST_DAY = new Set(['auto', 'sunday', 'monday', 'saturday']);

router.get('/settings', (req, res) => {
  return res.json({ settings: getSettings(req.user.id) });
});

router.patch('/settings', (req, res) => {
  const b = req.body || {};
  const updates = [];
  const params = [];

  const setBool = (key, col) => {
    if (typeof b[key] === 'boolean') {
      updates.push(`${col} = ?`);
      params.push(b[key] ? 1 : 0);
    }
  };

  if (ALLOWED_MODES.has(b.themeMode)) {
    updates.push('theme_mode = ?');
    params.push(b.themeMode);
  }
  if (ALLOWED_THEMES_LIGHT.has(b.lightTheme)) {
    updates.push('light_theme = ?');
    params.push(b.lightTheme);
  }
  if (ALLOWED_THEMES_DARK.has(b.darkTheme)) {
    updates.push('dark_theme = ?');
    params.push(b.darkTheme);
  }
  if (ALLOWED_COLORS.has(b.themeColor)) {
    updates.push('theme_color = ?');
    params.push(b.themeColor);
  }
  setBool('dailyReminder', 'daily_reminder');
  if (typeof b.reminderTime === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(b.reminderTime)) {
    updates.push('reminder_time = ?');
    params.push(b.reminderTime);
  }
  if (typeof b.language === 'string' && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(b.language)) {
    updates.push('language = ?');
    params.push(b.language);
  }
  setBool('rtlText', 'rtl_text');
  if (typeof b.fontFamily === 'string' && b.fontFamily.trim().length > 0 && b.fontFamily.length <= 60) {
    updates.push('font_family = ?');
    params.push(b.fontFamily.trim());
  }
  if (typeof b.fontSize === 'number' && b.fontSize >= 12 && b.fontSize <= 28) {
    updates.push('font_size = ?');
    params.push(Math.round(b.fontSize));
  }
  if (typeof b.lineSpacing === 'number' && b.lineSpacing >= 1.1 && b.lineSpacing <= 2.4) {
    updates.push('line_spacing = ?');
    params.push(Number(b.lineSpacing.toFixed(2)));
  }
  if (ALLOWED_ORDERS.has(b.entryOrder)) {
    updates.push('entry_order = ?');
    params.push(b.entryOrder);
  }
  setBool('showImagesInFeed', 'show_images_in_feed');
  setBool('showTimeOnCard', 'show_time_on_card');
  setBool('showDayOfWeek', 'show_day_of_week');
  setBool('showTagsOnCard', 'show_tags_on_card');
  setBool('showOnThisDay', 'show_on_this_day');
  setBool('moreOnThisDay', 'more_on_this_day');
  setBool('alwaysShowTitle', 'always_show_title');
  setBool('checkSpelling', 'check_spelling');
  setBool('trackMood', 'track_mood');
  if (typeof b.moodStyle === 'number' && b.moodStyle >= 0 && b.moodStyle <= 5) {
    updates.push('mood_style = ?');
    params.push(Math.round(b.moodStyle));
  }
  setBool('showTags', 'show_tags');
  if (ALLOWED_CAL_VIEWS.has(b.calendarView)) {
    updates.push('calendar_view = ?');
    params.push(b.calendarView);
  }
  setBool('openCalendarOnStartup', 'open_calendar_on_startup');
  if (ALLOWED_FIRST_DAY.has(b.firstDayOfWeek)) {
    updates.push('first_day_of_week = ?');
    params.push(b.firstDayOfWeek);
  }

  if (updates.length > 0) {
    params.push(req.user.id);
    db.prepare(`UPDATE settings SET ${updates.join(', ')} WHERE user_id = ?`).run(...params);
  }

  return res.json({ settings: getSettings(req.user.id) });
});

router.post('/settings/reset-formatting', (req, res) => {
  db.prepare(`
    UPDATE settings
    SET font_family = 'Plus Jakarta Sans', font_size = 16, line_spacing = 1.55
    WHERE user_id = ?
  `).run(req.user.id);
  return res.json({ settings: getSettings(req.user.id) });
});

module.exports = router;
