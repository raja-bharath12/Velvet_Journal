import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { MOOD_META, t } from '../constants';
import type { Settings, StatsResponse } from '../types';
import { MoodIcon } from './MoodIcon';

interface ExploreViewProps {
  stats: StatsResponse | null;
  period: 'month' | 'year' | 'all';
  year: number;
  month: number;
  settings: Settings;
  onChangePeriod: (period: 'month' | 'year' | 'all', year: number, month: number) => void;
  onJumpToDate: (dateKey: string) => void;
  onJumpToTag: (tagId: string) => void;
}

const WEEK_LABELS = ['', '', 'Tue', '', 'Thu', '', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const ExploreView: React.FC<ExploreViewProps> = ({
  stats,
  period,
  year,
  month,
  settings,
  onChangePeriod,
  onJumpToDate,
  onJumpToTag,
}) => {
  const [showDotsModal, setShowDotsModal] = useState(false);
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
              <div className="stat-card-label">Total entries</div>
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
              <div className="stat-card-label">Entries</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-value">{stats ? `${stats.period.daysWithEntries}/${stats.period.totalDays}` : '0/30'}</div>
              <div className="stat-card-label">Days with entries</div>
            </div>
          </div>

          <div>
            <h3 className="explore-sub-title">Tags</h3>
            {!stats || stats.tagBreakdown.length === 0 ? (
              <p className="settings-desc">You have no entries tagged for this period</p>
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
              <h3 className="explore-sub-title">Mood</h3>
              <div className="mood-charts-grid">
                <div className="chart-card">
                  <div>
                    <h3>Mood trend</h3>
                    <p className="chart-card-sub">Track your mood over time</p>
                  </div>
                  {trendChart.coords.length === 0 ? (
                    <p className="settings-desc" style={{ padding: '38px 0', textAlign: 'center' }}>
                      Add a mood to an entry in this period to see your trend line.
                    </p>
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
                        {trendChart.areaD && <path d={trendChart.areaD} fill="url(#moodAreaGrad)" />}
                        {trendChart.lineD && <path d={trendChart.lineD} fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
                        {trendChart.coords.map((c) => (
                          <g key={c.date} style={{ cursor: 'pointer' }} onMouseEnter={() => setHoverPoint({ label: c.label, mood: c.mood, date: c.date })} onMouseLeave={() => setHoverPoint(null)} onClick={() => period === 'month' && onJumpToDate(c.date)}>
                            <circle cx={c.x} cy={c.y} r={8} fill="transparent" />
                            <circle cx={c.x} cy={c.y} r={4} fill="var(--accent)" stroke="var(--bg-card)" strokeWidth="1.5" />
                          </g>
                        ))}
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
                    <p className="chart-card-sub">How your entries split across moods</p>
                  </div>
                  <div className="donut-wrap">
                    <div className="donut-svg-box">
                      <svg viewBox="0 0 124 124" style={{ width: '100%', height: '100%' }}>
                        <circle cx="62" cy="62" r="49" fill="none" stroke="var(--heatmap-empty)" strokeWidth="12" />
                        {donutSegments.map((seg) => seg.count > 0 && (
                          <circle key={seg.mood} cx="62" cy="62" r="49" fill="none" stroke={seg.color} strokeWidth="12" strokeDasharray={seg.dasharray} strokeDashoffset={seg.dashoffset} transform="rotate(-90 62 62)" />
                        ))}
                      </svg>
                      <div className="donut-center">
                        <MoodIcon mood={stats?.averageMoodRounded || 3} styleIndex={stats?.averageMoodRounded ? settings.moodStyle : 0} size={32} />
                        <span>{stats?.averageMoodLabel || 'No moods'}</span>
                      </div>
                    </div>
                    <div className="donut-legend">
                      {(stats?.moodDistribution || [1, 2, 3, 4, 5].map((m) => ({ mood: m, label: MOOD_META[m].label, count: 0, percent: 0 }))).map((row) => (
                        <div key={row.mood} className="donut-legend-row">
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

          <div className="year-dots-btn-wrap">
            <button type="button" className="btn" onClick={() => setShowDotsModal(true)}>
              Year in dots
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
