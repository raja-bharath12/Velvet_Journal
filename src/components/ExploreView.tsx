import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { MOOD_META, t } from '../constants';
import type { Entry, Settings, StatsResponse } from '../types';
import { MoodIcon } from './MoodIcon';

interface ExploreViewProps {
  stats: StatsResponse | null;
  entries?: Entry[];
  period: 'month' | 'year' | 'all';
  year: number;
  month: number;
  settings: Settings;
  onChangePeriod: (period: 'month' | 'year' | 'all', year: number, month: number) => void;
  onJumpToDate: (dateKey: string) => void;
  onJumpToTag: (tagId: string) => void;
  onNotify?: (msg: string, isError?: boolean) => void;
}

const WEEK_LABELS = ['', '', 'Tue', '', 'Thu', '', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const ExploreView: React.FC<ExploreViewProps> = ({
  stats,
  entries = [],
  period,
  year,
  month,
  settings,
  onChangePeriod,
  onJumpToDate,
  onJumpToTag,
  onNotify,
}) => {
  const [showDotsModal, setShowDotsModal] = useState(false);

  const exportYearInReviewCard = () => {
    if (!stats) return;
    try {
      const targetYear = stats.yearInDots?.year || year;
      const yearEntries = entries.filter((e) => e.entryDate.slice(0, 4) === String(targetYear) && !e.isDayLocked && !e.isEntryLocked);
      const totalWords = yearEntries.reduce((sum, e) => {
        const w = String(e.body || '').trim();
        return sum + (w ? w.split(/\s+/).length : 0);
      }, 0);

      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#9e43f0';
      const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
      grad.addColorStop(0, '#120f1a');
      grad.addColorStop(0.55, '#1d1630');
      grad.addColorStop(1, '#120f1a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1350);

      // Subtle top glow
      const glow = ctx.createRadialGradient(880, 180, 30, 880, 180, 520);
      glow.addColorStop(0, `${accent}44`);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 1080, 1350);

      ctx.fillStyle = accent;
      ctx.font = '700 32px Inter, Segoe UI, sans-serif';
      ctx.fillText('VELVET JOURNAL', 84, 118);

      ctx.fillStyle = '#f6f3fb';
      ctx.font = '800 84px Inter, Segoe UI, sans-serif';
      ctx.fillText(`${targetYear}`, 84, 215);
      ctx.font = '600 44px Inter, Segoe UI, sans-serif';
      ctx.fillStyle = '#beb6cf';
      ctx.fillText('Year in Review', 84, 272);

      // 4 summary cards (zero private diary text!)
      const cards = [
        { label: 'Pages written', value: String(yearEntries.length || stats.period.entriesCount || stats.totalEntriesAllTime) },
        { label: 'Words captured', value: totalWords.toLocaleString() },
        { label: 'Current streak', value: `${stats.streaks.current}d` },
        { label: 'Best streak', value: `${stats.streaks.longest}d` },
      ];
      cards.forEach((c, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = 84 + col * 476;
        const y = 340 + row * 190;
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.beginPath();
        ctx.roundRect(x, y, 436, 156, 24);
        ctx.fill();
        ctx.fillStyle = '#f6f3fb';
        ctx.font = '800 58px Inter, Segoe UI, sans-serif';
        ctx.fillText(c.value, x + 36, y + 84);
        ctx.fillStyle = '#beb6cf';
        ctx.font = '500 26px Inter, Segoe UI, sans-serif';
        ctx.fillText(c.label, x + 36, y + 124);
      });

      // Mood breakdown
      ctx.fillStyle = '#f6f3fb';
      ctx.font = '700 34px Inter, Segoe UI, sans-serif';
      ctx.fillText(`Mood summary (${stats.averageMoodLabel || 'Balanced'})`, 84, 790);
      const dist = stats.moodDistribution || [];
      dist.forEach((d, idx) => {
        const y = 842 + idx * 54;
        ctx.fillStyle = '#beb6cf';
        ctx.font = '500 25px Inter, Segoe UI, sans-serif';
        ctx.fillText(d.label, 84, y + 24);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.roundRect(260, y + 4, 620, 24, 12);
        ctx.fill();
        const barW = Math.max(0, Math.round((d.percent / 100) * 620));
        if (barW > 0) {
          ctx.fillStyle = MOOD_META[d.mood]?.color || accent;
          ctx.beginPath();
          ctx.roundRect(260, y + 4, barW, 24, 12);
          ctx.fill();
        }
        ctx.fillStyle = '#f6f3fb';
        ctx.font = '600 24px Inter, Segoe UI, sans-serif';
        ctx.fillText(`${d.percent}%`, 906, y + 24);
      });

      // Top tags
      const topTags = (stats.tagBreakdown || []).slice(0, 5);
      if (topTags.length > 0) {
        ctx.fillStyle = '#f6f3fb';
        ctx.font = '700 34px Inter, Segoe UI, sans-serif';
        ctx.fillText('Top tags', 84, 1175);
        let tx = 84;
        topTags.forEach((tg) => {
          const text = `#${tg.name} (${tg.count})`;
          ctx.font = '600 25px Inter, Segoe UI, sans-serif';
          const tw = ctx.measureText(text).width + 44;
          if (tx + tw > 996) return;
          ctx.fillStyle = `${tg.color}33`;
          ctx.strokeStyle = tg.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(tx, 1200, tw, 50, 25);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f6f3fb';
          ctx.fillText(text, tx + 22, 1234);
          tx += tw + 16;
        });
      }

      ctx.fillStyle = '#8a80a0';
      ctx.font = '500 22px Inter, Segoe UI, sans-serif';
      ctx.fillText('Private summary card — no diary text included', 84, 1304);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `velvet-journal-year-in-review-${targetYear}.png`;
      a.click();
      onNotify?.(`Saved Year in Review ${targetYear} card!`);
    } catch {
      onNotify?.('Could not generate Year in Review card', true);
    }
  };
  const [hoverPoint, setHoverPoint] = useState<{ label: string; mood: number; date: string } | null>(null);
  const nowLocal = new Date();
  const todayKey = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;

  const stepPeriod = (delta: number) => {
    if (period === 'all') return;
    if (period === 'year') {
      onChangePeriod('year', year + delta, month);
      return;
    }
    const next = new Date(year, month - 1 + delta, 1);
    onChangePeriod('month', next.getFullYear(), next.getMonth() + 1);
  };

  // Compute month labels across heatmap columns
  const heatmapMonths = useMemo(() => {
    const cells = stats?.heatmap || [];
    if (!cells.length) return [];
    const offset = cells[0].dayOfWeek || 0;
    const totalCols = Math.ceil((cells.length + offset) / 7);
    const labels: Array<{ col: number; label: string }> = [];
    let lastM = -1;
    cells.forEach((c, idx) => {
      const m = Number(c.date.slice(5, 7));
      const col = Math.floor((idx + offset) / 7);
      if (m !== lastM && c.date.slice(8, 10) <= '07' && col < totalCols - 2) {
        labels.push({ col, label: MONTH_SHORT[m - 1] });
        lastM = m;
      }
    });
    return labels;
  }, [stats?.heatmap]);

  const trendChart = useMemo(() => {
    const pts = stats?.moodTrend || [];
    const w = 320;
    const h = 165;
    const padL = 32;
    const padR = 14;
    const padT = 14;
    const padB = 24;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const yForMood = (m: number) => padT + ((5 - m) / 4) * innerH;
    const xForIdx = (i: number) => (pts.length <= 1 ? padL + innerW / 2 : padL + (i / (pts.length - 1)) * innerW);
    const coords = pts.map((p, i) => ({ ...p, x: xForIdx(i), y: yForMood(p.mood) }));
    const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const areaD = coords.length > 0 ? `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${(h - padB).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(h - padB).toFixed(1)} Z` : '';
    return { w, h, padL, padR, padT, padB, coords, lineD, areaD, yForMood };
  }, [stats?.moodTrend]);

  const donutSegments = useMemo(() => {
    const dist = stats?.moodDistribution || [];
    const total = stats?.moodTotal || 0;
    const r = 49;
    const circ = 2 * Math.PI * r;
    let acc = 0;
    return dist.map((d) => {
      const frac = total > 0 ? d.count / total : 0;
      const len = frac * circ;
      const seg = { ...d, color: MOOD_META[d.mood].color, dasharray: `${len} ${circ - len}`, dashoffset: -acc };
      acc += len;
      return seg;
    });
  }, [stats?.moodDistribution, stats?.moodTotal]);

  const heatmapStartOffset = stats?.heatmap[0]?.dayOfWeek || 0;

  return (
    <div className="main-surface">
      <div className="main-header">
        <div className="main-header-left">
          <h1>{t(settings.language, 'explore')}</h1>
        </div>
      </div>

      <div className="explore-scroll">
        <div className="explore-inner">
          {/* NEW: Activity 7 Circular Day Pills Strip (matches uploaded extra UI!) */}
          <div className="explore-section-header">
            <h2>Activity</h2>
          </div>

          <div className="week-strip-row">
            {(stats?.weekStrip || []).map((day) => (
              <button
                key={day.date}
                type="button"
                className="week-strip-item"
                onClick={() => day.count > 0 && onJumpToDate(day.date)}
                title={`${day.date}: ${day.count} entries`}
              >
                <span className={`week-strip-circle ${day.isToday ? 'today' : ''} ${day.count > 0 ? 'active' : ''}`}>
                  {day.dayNum}
                </span>
                <span className="week-strip-label">{day.dayLabel}</span>
                <span
                  className="week-strip-dot"
                  style={{
                    background: day.avgMood
                      ? MOOD_META[day.avgMood]?.color
                      : day.count > 0
                      ? 'var(--accent)'
                      : 'transparent',
                  }}
                />
              </button>
            ))}
          </div>

          {/* 3-Card Summary Row: Total entries / Current streak / Best streak */}
          <div className="stats-cards-three">
            <div className="stat-card">
              <div className="stat-card-value">{stats?.totalEntriesAllTime ?? 0}</div>
              <div className="stat-card-label">Total pages</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-value">{stats?.streaks.current ?? 0}</div>
              <div className="stat-card-label">Current streak</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-value">{stats?.streaks.longest ?? 0}</div>
              <div className="stat-card-label">Best streak</div>
            </div>
          </div>

          {/* Month-labeled Contribution Heatmap */}
          <div className="heatmap-card">
            <div className="heatmap-months-row">
              {heatmapMonths.map((hm) => (
                <span key={`${hm.label}-${hm.col}`} style={{ left: `${hm.col * 14 + 34}px` }}>
                  {hm.label}
                </span>
              ))}
            </div>
            <div className="heatmap-layout">
              <div className="heatmap-labels">
                {WEEK_LABELS.map((lbl, idx) => (
                  <span key={idx}>{lbl}</span>
                ))}
              </div>
              <div className="heatmap-grid">
                {Array.from({ length: heatmapStartOffset }, (_, i) => (
                  <span key={`pad-${i}`} style={{ width: 11, height: 11 }} />
                ))}
                {(stats?.heatmap || []).map((cell) => {
                  const lvl = cell.count === 0 ? '' : cell.count === 1 ? 'lvl-1' : cell.count === 2 ? 'lvl-2' : 'lvl-3';
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      className={`heatmap-cell ${lvl} ${cell.date === todayKey ? 'is-today' : ''}`}
                      title={`${cell.date}: ${cell.count} entr${cell.count === 1 ? 'y' : 'ies'}`}
                      onClick={() => cell.count > 0 && onJumpToDate(cell.date)}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Statistics Section */}
          <div className="explore-section-header">
            <h2>Statistics</h2>
            <select
              className="pd-select"
              value={period}
              onChange={(e) => onChangePeriod(e.target.value as 'month' | 'year' | 'all', year, month)}
            >
              <option value="month">Month</option>
              <option value="year">Year</option>
              <option value="all">All time</option>
            </select>
          </div>

          <div className="explore-period-nav">
            <button type="button" className="period-chevron" disabled={period === 'all'} onClick={() => stepPeriod(-1)}>
              <ChevronLeft size={20} />
            </button>
            <span>{stats?.period.label || '—'}</span>
            <button type="button" className="period-chevron" disabled={period === 'all'} onClick={() => stepPeriod(1)}>
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="stats-cards-row">
            <div className="stat-card">
              <div className="stat-card-value">{stats?.period.entriesCount ?? 0}</div>
              <div className="stat-card-label">Pages</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-value">{stats ? `${stats.period.daysWithEntries}/${stats.period.totalDays}` : '0/30'}</div>
              <div className="stat-card-label">Days with pages</div>
            </div>
          </div>

          <div>
            <h3 className="explore-sub-title">Tags</h3>
            {!stats || stats.tagBreakdown.length === 0 ? (
              <p className="settings-desc">You have no pages tagged for this period</p>
            ) : (
              <div className="tag-stat-list">
                {stats.tagBreakdown.map((tg) => (
                  <button key={tg.id} type="button" className="tag-stat-pill" onClick={() => onJumpToTag(tg.id)}>
                    <span className="nav-tag-dot" style={{ background: tg.color }} />
                    <span>{tg.name}</span>
                    <strong style={{ color: 'var(--accent)' }}>{tg.count}</strong>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 100% Unlocked Mood Analytics */}
          {settings.trackMood && (
            <div>
              <div className="explore-section-header" style={{ marginBottom: 10 }}>
                <h3 className="explore-sub-title" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  Mood
                  <span className="live-chart-pill" title="Updates automatically when you add, change, lock, or delete moods">
                    <span className="live-chart-dot" aria-hidden="true" />
                    Live
                  </span>
                </h3>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {stats?.moodTotal ?? 0} mood{(stats?.moodTotal ?? 0) === 1 ? '' : 's'} in {stats?.period.label || period}
                </span>
              </div>
              <div className="mood-charts-grid">
                <div className="chart-card">
                  <div>
                    <h3>Mood trend</h3>
                    <p className="chart-card-sub">Track your mood over time</p>
                  </div>
                  {trendChart.coords.length === 0 ? (
                    <div className="chart-empty-box">
                      <p className="settings-desc" style={{ margin: 0, textAlign: 'center' }}>
                        No unlocked moods recorded in <strong>{stats?.period.label || 'this period'}</strong>.
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                        {period === 'month' && (
                          <button type="button" className="btn btn-sm" onClick={() => stepPeriod(-1)}>
                            Previous month
                          </button>
                        )}
                        {period !== 'all' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => onChangePeriod('all', year, month)}
                          >
                            View all time
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ position: 'relative' }}>
                      <svg viewBox={`0 0 ${trendChart.w} ${trendChart.h}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
                        <defs>
                          <linearGradient id="moodAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.3" />
                            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>
                        {[1, 2, 3, 4, 5].map((lvl) => {
                          const y = trendChart.yForMood(lvl);
                          return (
                            <g key={lvl}>
                              <line x1={trendChart.padL} x2={trendChart.w - trendChart.padR} y1={y} y2={y} stroke="var(--border-subtle)" strokeDasharray="3 3" />
                              <circle cx={14} cy={y} r={5.5} fill={MOOD_META[lvl].color} opacity={0.9} />
                            </g>
                          );
                        })}
                        {trendChart.coords.length > 1 && trendChart.areaD && (
                          <path d={trendChart.areaD} fill="url(#moodAreaGrad)" />
                        )}
                        {trendChart.coords.length > 1 && trendChart.lineD && (
                          <path d={trendChart.lineD} fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                        )}
                        {trendChart.coords.map((c) => (
                          <g
                            key={c.date}
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoverPoint({ label: c.label, mood: c.mood, date: c.date })}
                            onMouseLeave={() => setHoverPoint(null)}
                            onClick={() => {
                              setHoverPoint({ label: c.label, mood: c.mood, date: c.date });
                              if (period === 'month') onJumpToDate(c.date);
                            }}
                          >
                            <circle cx={c.x} cy={c.y} r={10} fill="transparent" />
                            {trendChart.coords.length === 1 && (
                              <circle cx={c.x} cy={c.y} r={9} fill="var(--accent)" opacity="0.2" />
                            )}
                            <circle cx={c.x} cy={c.y} r={trendChart.coords.length === 1 ? 5.5 : 4} fill="var(--accent)" stroke="var(--bg-card)" strokeWidth="1.5" />
                            <title>{`${c.date}: ${c.mood.toFixed(1)}/5`}</title>
                          </g>
                        ))}
                        {trendChart.coords.length === 1 && (
                          <text
                            x={trendChart.coords[0].x}
                            y={Math.max(12, trendChart.coords[0].y - 12)}
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight="600"
                            fill="var(--text-primary)"
                          >
                            {trendChart.coords[0].mood.toFixed(1)}/5
                          </text>
                        )}
                        {trendChart.coords.map((c, idx) => {
                          const stride = Math.max(1, Math.ceil(trendChart.coords.length / 6));
                          if (idx % stride !== 0 && idx !== trendChart.coords.length - 1) return null;
                          return (
                            <text key={`lbl-${c.date}`} x={c.x} y={trendChart.h - 6} textAnchor="middle" fontSize="10" fill="var(--text-muted)">
                              {c.label}
                            </text>
                          );
                        })}
                      </svg>
                      {hoverPoint && (
                        <div style={{ position: 'absolute', top: 4, right: 8, fontSize: 11.5, padding: '3px 8px', borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-strong)' }}>
                          {hoverPoint.date}: <strong>{hoverPoint.mood.toFixed(1)}/5</strong>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="chart-card">
                  <div>
                    <h3>Mood distribution</h3>
                    <p className="chart-card-sub">How your pages split across moods</p>
                  </div>
                  <div className="donut-wrap">
                    <div className="donut-svg-box">
                      <svg viewBox="0 0 124 124" style={{ width: '100%', height: '100%' }}>
                        <circle cx="62" cy="62" r="49" fill="none" stroke="var(--heatmap-empty)" strokeWidth="12" />
                        {donutSegments.map((seg) => seg.count > 0 && (
                          <circle
                            key={seg.mood}
                            cx="62"
                            cy="62"
                            r="49"
                            fill="none"
                            stroke={seg.color}
                            strokeWidth="12"
                            strokeDasharray={seg.dasharray}
                            strokeDashoffset={seg.dashoffset}
                            transform="rotate(-90 62 62)"
                          >
                            <title>{`${seg.label}: ${seg.count} (${seg.percent}%)`}</title>
                          </circle>
                        ))}
                      </svg>
                      <div className="donut-center">
                        <MoodIcon mood={stats?.averageMoodRounded || 3} styleIndex={stats?.averageMoodRounded ? settings.moodStyle : 0} size={32} />
                        <span>{stats?.averageMoodLabel || 'No moods'}</span>
                      </div>
                    </div>
                    <div className="donut-legend">
                      {(stats?.moodDistribution || [1, 2, 3, 4, 5].map((m) => ({ mood: m, label: MOOD_META[m].label, count: 0, percent: 0 }))).map((row) => (
                        <div key={row.mood} className="donut-legend-row" title={`${row.count} page${row.count === 1 ? '' : 's'}`}>
                          <span className="donut-legend-left">
                            <MoodIcon mood={row.mood} styleIndex={settings.moodStyle} size={17} />
                            <span>{row.label}</span>
                          </span>
                          <span>{row.percent}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="year-dots-btn-wrap" style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={() => setShowDotsModal(true)}>
              Year in dots
            </button>
            <button type="button" className="btn btn-primary" disabled={!stats} onClick={exportYearInReviewCard}>
              <Download size={15} /> Share Year in Review card
            </button>
          </div>
        </div>
      </div>

      {showDotsModal && stats && (
        <div className="modal-backdrop" onClick={() => setShowDotsModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="explore-section-header">
              <h2>Year in dots — {stats.yearInDots.year}</h2>
              <button type="button" className="icon-btn" onClick={() => setShowDotsModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="yind-grid">
              {stats.yearInDots.months.map((m) => (
                <div key={m.month} className="yind-month">
                  <h4>{m.name}</h4>
                  <div className="yind-dots">
                    {m.days.map((d) => {
                      const bg = d.avgMood !== null ? MOOD_META[d.avgMood]?.color : d.count > 0 ? 'var(--accent)' : undefined;
                      return (
                        <button
                          key={d.date}
                          type="button"
                          className="yind-dot"
                          style={bg ? { background: bg } : undefined}
                          title={`${d.date}: ${d.count} entries`}
                          onClick={() => {
                            if (d.count > 0) {
                              setShowDotsModal(false);
                              onJumpToDate(d.date);
                            }
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
