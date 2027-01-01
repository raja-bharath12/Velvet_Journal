const express = require('express');
const { db } = require('../db');
const { requireAuth, requireUnlocked } = require('../auth');
const { getLockedDateSet, getUnlockedDateSet } = require('../dayLock');

const router = express.Router();
router.use(requireAuth, requireUnlocked);

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MOOD_LABELS = { 1: 'Awful', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' };

function pad(n) {
  return String(n).padStart(2, '0');
}

function toDateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function computeStreaks(uniqueDatesSortedDesc, todayDateObj) {
  if (uniqueDatesSortedDesc.length === 0) return { current: 0, longest: 0 };
  const dateSet = new Set(uniqueDatesSortedDesc);
  let current = 0;
  const cursor = new Date(todayDateObj.getFullYear(), todayDateObj.getMonth(), todayDateObj.getDate());
  if (!dateSet.has(toDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (dateSet.has(toDateKey(cursor))) {
    current += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const asc = [...dateSet].sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < asc.length; i++) {
    const prev = new Date(`${asc[i - 1]}T00:00:00`);
    const curr = new Date(`${asc[i]}T00:00:00`);
    const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000);
    if (diffDays === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }
  return { current, longest };
}

router.get('/stats', (req, res) => {
  const now = new Date();
  const periodType = ['month', 'year', 'all'].includes(req.query.period) ? req.query.period : 'month';
  const year = Number.isInteger(Number(req.query.year)) ? Number(req.query.year) : now.getFullYear();
  const month =
    Number.isInteger(Number(req.query.month)) && Number(req.query.month) >= 1 && Number(req.query.month) <= 12
      ? Number(req.query.month)
      : now.getMonth() + 1;

  const allRows = db
    .prepare(`SELECT id, entry_date, mood FROM entries WHERE user_id = ? AND deleted_at IS NULL ORDER BY entry_date ASC`)
    .all(req.user.id);

  const lockedSet = getLockedDateSet(req.user.id);
  const unlockedSet = getUnlockedDateSet(req.session.id);
  const isRowLocked = (r) => {
    const k = String(r.entry_date).slice(0, 10);
    return lockedSet.has(k) && !unlockedSet.has(k);
  };

  // Build 365-day heatmap ending today (aligned to Sunday start for clean grid)
  // Entry count stays accurate; locked-day moods are withheld for privacy!
  const dayMap = new Map();
  for (const r of allRows) {
    const key = String(r.entry_date).slice(0, 10);
    const prev = dayMap.get(key) || { count: 0, moodSum: 0, moodCount: 0, lastMood: null };
    prev.count += 1;
    if (r.mood !== null && !isRowLocked(r)) {
      prev.moodSum += Number(r.mood);
      prev.moodCount += 1;
      prev.lastMood = Number(r.mood);
    }
    dayMap.set(key, prev);
  }

  const todayParam = typeof req.query.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.today) ? req.query.today : '';
  const endDay = todayParam
    ? new Date(`${todayParam}T00:00:00`)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startDay = new Date(endDay);
  startDay.setDate(startDay.getDate() - 364);
  startDay.setDate(startDay.getDate() - startDay.getDay()); // align to Sunday

  const heatmap = [];
  for (const d = new Date(startDay); d <= endDay; d.setDate(d.getDate() + 1)) {
    const key = toDateKey(d);
    const info = dayMap.get(key);
    heatmap.push({
      date: key,
      dayOfWeek: d.getDay(),
      count: info ? info.count : 0,
      avgMood: info && info.moodCount > 0 ? Number((info.moodSum / info.moodCount).toFixed(2)) : null,
    });
  }

  // Filter rows for period
  let periodRows = allRows;
  let periodLabel = 'All time';
  let totalDays = Math.max(1, dayMap.size);

  if (periodType === 'month') {
    const prefix = `${year}-${pad(month)}`;
    periodRows = allRows.filter((r) => String(r.entry_date).startsWith(prefix));
    periodLabel = `${MONTH_NAMES[month - 1]} ${year}`;
    totalDays = new Date(year, month, 0).getDate();
  } else if (periodType === 'year') {
    const prefix = `${year}-`;
    periodRows = allRows.filter((r) => String(r.entry_date).startsWith(prefix));
    periodLabel = String(year);
    totalDays = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
  } else {
    if (allRows.length > 0) {
      const first = new Date(`${String(allRows[0].entry_date).slice(0, 10)}T00:00:00`);
      totalDays = Math.max(1, Math.round((endDay.getTime() - first.getTime()) / 86400000) + 1);
    }
  }

  const periodDaysSet = new Set(periodRows.map((r) => String(r.entry_date).slice(0, 10)));
  const unlockedPeriodRows = periodRows.filter((r) => !isRowLocked(r));

  // Tag breakdown for period via JOIN (never hits SQLite's 32,766 IN-variable limit!)
  let tagBreakdown = [];
  if (unlockedPeriodRows.length > 0) {
    let tagSql = `
      SELECT t.id, t.name, t.color, e.entry_date
      FROM entry_tags et
      INNER JOIN tags t ON t.id = et.tag_id
      INNER JOIN entries e ON e.id = et.entry_id
      WHERE t.user_id = ? AND e.user_id = ? AND e.deleted_at IS NULL
    `;
    const tagParams = [req.user.id, req.user.id];
    if (periodType === 'month') {
      tagSql += ` AND substr(e.entry_date, 1, 7) = ?`;
      tagParams.push(`${year}-${pad(month)}`);
    } else if (periodType === 'year') {
      tagSql += ` AND substr(e.entry_date, 1, 4) = ?`;
      tagParams.push(String(year));
    }
    const tagCounts = new Map();
    for (const row of db.prepare(tagSql).all(...tagParams)) {
      const dk = String(row.entry_date).slice(0, 10);
      if (lockedSet.has(dk) && !unlockedSet.has(dk)) continue;
      const prev = tagCounts.get(row.id) || { id: row.id, name: row.name, color: row.color, count: 0 };
      prev.count += 1;
      tagCounts.set(row.id, prev);
    }
    tagBreakdown = [...tagCounts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  // Mood distribution & average
  const moodCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let moodTotal = 0;
  let moodSum = 0;
  for (const r of unlockedPeriodRows) {
    if (r.mood !== null) {
      const m = Math.min(5, Math.max(1, Math.round(Number(r.mood))));
      moodCounts[m] += 1;
      moodTotal += 1;
      moodSum += m;
    }
  }

  const moodDistribution = [1, 2, 3, 4, 5].map((m) => ({
    mood: m,
    label: MOOD_LABELS[m],
    count: moodCounts[m],
    percent: moodTotal > 0 ? Math.round((moodCounts[m] / moodTotal) * 100) : 0,
  }));

  const averageMood = moodTotal > 0 ? Number((moodSum / moodTotal).toFixed(2)) : null;
  const averageMoodRounded = averageMood !== null ? Math.min(5, Math.max(1, Math.round(averageMood))) : null;

  // Mood trend series
  const trendMap = new Map();
  for (const r of unlockedPeriodRows) {
    if (r.mood === null) continue;
    const key = periodType === 'month'
      ? String(r.entry_date).slice(0, 10)
      : String(r.entry_date).slice(0, 7);
    const prev = trendMap.get(key) || { sum: 0, count: 0 };
    prev.sum += Number(r.mood);
    prev.count += 1;
    trendMap.set(key, prev);
  }

  const moodTrend = [...trendMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, val]) => ({
      date: key,
      label:
        periodType === 'month'
          ? String(Number(key.slice(8, 10)))
          : `${MONTH_NAMES[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`,
      mood: Number((val.sum / val.count).toFixed(2)),
      count: val.count,
    }));

  // Year in dots for selected year
  const dotsYear = year;
  const yearInDots = [];
  for (let m = 0; m < 12; m++) {
    const dim = new Date(dotsYear, m + 1, 0).getDate();
    const days = [];
    for (let d = 1; d <= dim; d++) {
      const key = `${dotsYear}-${pad(m + 1)}-${pad(d)}`;
      const info = dayMap.get(key);
      days.push({
        date: key,
        day: d,
        count: info ? info.count : 0,
        avgMood: info && info.moodCount > 0 ? Math.round(info.moodSum / info.moodCount) : null,
      });
    }
    yearInDots.push({ month: m + 1, name: MONTH_NAMES[m], days });
  }

  const uniqueDatesDesc = [...dayMap.keys()].sort((a, b) => b.localeCompare(a));
  const streaks = computeStreaks(uniqueDatesDesc, endDay);

  // Build 7-day circular activity strip ending today
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const weekStrip = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(endDay);
    d.setDate(endDay.getDate() - i);
    const key = toDateKey(d);
    const info = dayMap.get(key);
    weekStrip.push({
      date: key,
      dayNum: d.getDate(),
      dayLabel: DAY_SHORT[d.getDay()],
      isToday: i === 0,
      count: info ? info.count : 0,
      avgMood: info && info.moodCount > 0 ? Math.round(info.moodSum / info.moodCount) : null,
    });
  }

  return res.json({
    heatmap,
    weekStrip,
    period: {
      type: periodType,
      year,
      month,
      label: periodLabel,
      entriesCount: periodRows.length,
      daysWithEntries: periodDaysSet.size,
      totalDays,
    },
    tagBreakdown,
    moodTrend,
    moodDistribution,
    moodTotal,
    averageMood,
    averageMoodRounded,
    averageMoodLabel: averageMoodRounded ? MOOD_LABELS[averageMoodRounded] : 'No moods',
    streaks,
    totalEntriesAllTime: allRows.length,
    yearInDots: { year: dotsYear, months: yearInDots },
  });
});

module.exports = router;
