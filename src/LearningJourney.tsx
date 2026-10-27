import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, CalendarDays, Clock3, Flame, X } from 'lucide-react';
import { addDays, addMonths, comparison, dailyTotals, dayKey, duration, formatMinutes, heatLevel, mergeIntervals, periodNext, periodStart, type Period } from './journey';
import type { useJourney } from './useJourney';
import './learningJourney.css';

type Props = ReturnType<typeof useJourney> & { quote: string };
export default function LearningJourney({ config, intervals, error, tracking, quote }: Props) {
  const tooltipId = useId();
  const [tooltip, setTooltip] = useState<{ date: string; x: number; y: number; below: boolean } | null>(null);
  const [period, setPeriod] = useState<Period>('week');
  const [anchor, setAnchor] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [trendDay, setTrendDay] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    const hide = () => setTooltip(null);
    window.addEventListener('scroll', hide, true); window.addEventListener('resize', hide);
    return () => { window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide); };
  }, []);
  const zone = config?.timeZone ?? 'Asia/Shanghai';
  const today = dayKey(now, zone), firstDay = config ? dayKey(config.startedAt, zone) : today;
  const totals = useMemo(() => dailyTotals(intervals, zone, now), [intervals, zone, now]);
  const merged = useMemo(() => mergeIntervals(intervals, now), [intervals, now]);
  const startKey = periodStart(anchor ?? today, period), nextKey = periodNext(startKey, period, 1);
  const range = comparison(startKey, period, now, zone);
  const total = duration(merged, range.start, range.end), previous = duration(merged, range.previousStart, range.previousEnd);
  const comparable = !!config && config.startedAt <= range.previousStart;
  const dates: string[] = [];
  for (let date = startKey; date < nextKey; date = addDays(date, 1)) dates.push(date);
  const cumulativeDays = Object.values(totals).filter(ms => ms > 0).length;
  const activeDays = dates.filter(date => (totals[date] ?? 0) > 0).length;
  const previousActive = new Set(merged.filter(i => i.end > range.previousStart && i.start < range.previousEnd).flatMap(i => {
    const keys = []; for (let date = dayKey(Math.max(i.start, range.previousStart), zone); date <= dayKey(Math.min(i.end, range.previousEnd) - 1, zone); date = addDays(date, 1)) keys.push(date); return keys;
  })).size;
  let streak = 0, cursor = (totals[today] ?? 0) > 0 ? today : addDays(today, -1);
  while ((totals[cursor] ?? 0) > 0) { streak++; cursor = addDays(cursor, -1); }
  const delta = !comparable ? '暂无可比数据' : previous === 0 ? total === 0 ? '与上期相比无变化' : `较上期新增 ${formatMinutes(total)} 分钟` : `${total >= previous ? '增加' : '减少'} ${Math.abs((total - previous) / previous * 100).toFixed(1)}%`;
  const max = Math.max(15, ...dates.map(date => (totals[date] ?? 0) / 60000));
  const heatStart = addDays(addMonths(today, -12), 1);
  const weekday = (new Date(`${heatStart}T12:00:00Z`).getUTCDay() + 6) % 7;
  const gridStart = addDays(heatStart, -weekday);
  const weeks: string[][] = [];
  for (let date = gridStart; date <= today; date = addDays(date, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(date, i)));
  function dateText(key: string) { return key.replaceAll('-', '.'); }
  function timestampText(timestamp: number) { return new Intl.DateTimeFormat('zh-CN', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(timestamp); }
  function status(date: string) { return date > today ? '未来日期' : date === today ? '进行中' : date < firstDay ? '未记录' : date === firstDay ? '开始记录日，数据可能不足一天' : '已记录'; }
  function label(date: string) { return `${dateText(date)}，${status(date)}${date < firstDay || date > today ? '' : `，${formatMinutes(totals[date] ?? 0)} 分钟`}`; }
  function showTooltip(date: string, button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect(), below = rect.top < 110;
    setTooltip({ date, x: Math.max(120, Math.min(window.innerWidth - 120, rect.left + rect.width / 2)), y: below ? rect.bottom + 12 : rect.top - 12, below });
  }
  if (!config) return <div className="empty-state" role="status">{error || '正在打开学习历程…'}</div>;
  return <div className="lj-page">
    <header className="lj-header"><div><span className="eyebrow">LEARNING JOURNEY</span><div className="lj-title-line"><h1>学习历程</h1><p className="lj-title-quote" aria-live="polite">{quote}</p></div></div><span className={`lj-status ${tracking ? 'is-active' : ''}`}><i />{tracking ? '正在记录' : '本地记录'}</span></header>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <section className="lj-overview" aria-label="学习概况">
      <div className="lj-section-head"><h2>学习概况</h2><div className="lj-switch" role="group" aria-label="统计周期">{(['week', 'month'] as const).map(value => <button key={value} aria-pressed={period === value} className={period === value ? 'active' : ''} onClick={() => { setPeriod(value); setAnchor(null); setTrendDay(null); }}>{value === 'week' ? '周' : '月'}</button>)}</div></div>
      <div className="lj-period"><div><strong>{range.current ? period === 'week' ? '本周' : '本月' : period === 'week' ? '历史周' : '历史月'}</strong><span>{dateText(startKey)} — {dateText(addDays(nextKey, -1))}{range.current && ' · 截至当前'}</span></div><nav aria-label="浏览统计周期"><button className="icon-button" aria-label="上一周期" disabled={startKey <= periodStart(firstDay, period)} onClick={() => { setAnchor(periodNext(startKey, period, -1)); setTrendDay(null); }}><ArrowLeft size={15} /></button><button className="text-button" disabled={range.current} onClick={() => { setAnchor(null); setTrendDay(null); }}>回到本{period === 'week' ? '周' : '月'}</button><button className="icon-button" aria-label="下一周期" disabled={range.current} onClick={() => { setAnchor(nextKey); setTrendDay(null); }}><ArrowRight size={15} /></button></nav></div>
      <div className="lj-stats">
        <div className="lj-stat" tabIndex={0}><span><Clock3 size={15} />{range.current ? period === 'week' ? '本周' : '本月' : '所选周期'}有效学习时长</span><div><strong>{formatMinutes(total)}</strong><span>分钟</span></div><p>{delta}</p></div>
        <div className="lj-stat" tabIndex={0}><span><CalendarDays size={15} />累计活跃天数</span><div><strong>{cumulativeDays}</strong><span>天</span></div><p>自 {dateText(firstDay)} 起累计</p></div>
        <div className="lj-stat" tabIndex={0}><span><Flame size={15} />当前连续活跃</span><div><strong>{streak}</strong><span>天</span></div><p>今日未活跃时，从昨日向前衔接</p></div>
      </div>
      <details className="lj-comparison"><summary>同期对比与数据范围</summary><div><p>本期：{timestampText(range.start)} — {timestampText(range.end)}<br />对比：{timestampText(range.previousStart)} — {timestampText(range.previousEnd)}</p><p>所选周期活跃 {activeDays} 天{comparable ? `，较上期${activeDays >= previousActive ? '多' : '少'} ${Math.abs(activeDays - previousActive)} 天。` : '；对比数据不足。'}累计活跃天数与当前连续活跃按全部记录计算，不随周期切换。</p>{range.unequal && <p>上月不存在对应日号，使用上月完整月份，两段日期范围不同。</p>}{!comparable && <p>对比期早于开始记录时间，暂无可比数据。</p>}{range.start < config.startedAt && <p>本期包含未采集时间，仅展示已记录的投入。</p>}</div></details>
    </section>
    <section className="lj-trend" aria-label="学习趋势"><div className="lj-section-head"><div><h2>学习趋势</h2><p>{period === 'week' ? '每周' : '每月'}视图 · 按日查看有效学习时长</p></div><span className="lj-unit">分钟 / 日</span></div>
      <div className="lj-chart"><div className="lj-axis"><span>{Math.ceil(max)}</span><span>{Math.ceil(max / 2)}</span><span>0</span></div><div className="lj-bars">{dates.map((date, index) => <div className="lj-bar-column" key={date}><button className={`lj-bar-track ${date < firstDay ? 'is-unknown' : ''} ${date > today ? 'is-future' : ''} ${date === today ? 'is-today' : ''} ${trendDay === date ? 'is-chosen' : ''}`} disabled={date > today} aria-label={label(date)} aria-pressed={trendDay === date} onFocus={() => setTrendDay(date)} onClick={() => setTrendDay(date)}><span style={{ height: `${Math.min(100, (totals[date] ?? 0) / 60000 / max * 100)}%` }} />{date < firstDay && <i>—</i>}</button><span className="lj-date-label">{period === 'week' ? ['一', '二', '三', '四', '五', '六', '日'][index] : Number(date.slice(8))}</span></div>)}</div></div>
      <div className="lj-trend-caption" aria-live="polite">{trendDay ? label(trendDay) : `所选周期活跃 ${activeDays} 天。点击柱形查看时长；今日进行中，未来日期不计入。`}</div>
    </section>
    <section className="lj-calendar" aria-label="活跃热力图"><div className="lj-section-head"><div><h2>积累的日子</h2><p>{dateText(heatStart)} — {dateText(today)} · 近 12 个月</p></div><span className="lj-unit">每日主动使用时长</span></div>
      <div className="lj-calendar-scroll"><div className="lj-heatmap"><div className="lj-weekdays"><span>一</span><span>三</span><span>五</span><span>日</span></div><div className="lj-weeks" onKeyDown={event => {
        if (event.key === 'Escape') { setTooltip(null); return; }
        const moves: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
        if (!(event.key in moves)) return;
        const cells = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
        const index = cells.indexOf(event.target as HTMLButtonElement);
        if (index < 0) return;
        event.preventDefault(); cells[Math.max(0, Math.min(cells.length - 1, index + moves[event.key]))]?.focus();
      }}>{weeks.map((week, index) => <div className="lj-week" key={week[0]}><span className="lj-month">{(index === 0 && Number(heatStart.slice(8)) <= 15) || week.some(date => date.slice(8) === '01') ? `${Number((week.find(date => date.slice(8) === '01') ?? heatStart).slice(5, 7))}月` : ''}</span>{week.map(date => date < heatStart || date > today ? <span className="lj-blank" key={date} /> : <button key={date} className={`lj-cell ${date < firstDay ? 'lj-unknown' : `lj-level-${heatLevel(totals[date] ?? 0)}`} ${selected === date ? 'selected' : ''}`} aria-label={label(date)} aria-describedby={tooltip?.date === date ? tooltipId : undefined}
        onPointerEnter={event => { if (event.pointerType === 'mouse') showTooltip(date, event.currentTarget); }}
        onPointerLeave={event => { if (document.activeElement !== event.currentTarget) setTooltip(null); }}
        onFocus={event => showTooltip(date, event.currentTarget)} onBlur={() => setTooltip(null)} aria-pressed={selected === date} tabIndex={date === (selected ?? today) ? 0 : -1} onClick={() => setSelected(selected === date ? null : date)} />)}</div>)}</div></div></div>
      <div className="lj-legend"><span>分钟</span>{['0', '>0–<15', '15–<30', '30–<60', '≥60'].map((text, index) => <span key={text}><i className={`lj-level-${index}`} />{text}</span>)}<span><i className="lj-unknown" />未记录</span></div>
      {selected && <div className="lj-day" role="region" aria-label="当日统计"><CalendarDays size={20} /><div><h3>{dateText(selected)}</h3><p>{selected < firstDay ? '该日数据暂不可用，尚未开始记录。' : (totals[selected] ?? 0) > 0 ? `有效学习 ${formatMinutes(totals[selected])} 分钟 · 活跃日` : '当天暂无学习记录'}</p><span>{status(selected)}</span></div><button className="icon-button" aria-label="关闭当日统计" onClick={() => setSelected(null)}><X size={17} /></button></div>}
    </section>
    {tooltip && createPortal(<div id={tooltipId} role="tooltip" className={`lj-tooltip ${tooltip.below ? 'below' : ''}`} style={{ left: tooltip.x, top: tooltip.y }}><span className="lj-tooltip-date">{dateText(tooltip.date)}</span>{tooltip.date < firstDay ? <strong>尚未开始记录</strong> : <strong>{formatMinutes(totals[tooltip.date] ?? 0)}<span> 分钟</span></strong>}<span className="lj-tooltip-status"><i className={tooltip.date < firstDay ? 'lj-unknown' : `lj-level-${heatLevel(totals[tooltip.date] ?? 0)}`} />{tooltip.date < firstDay ? '暂无数据' : (totals[tooltip.date] ?? 0) > 0 ? '留下了一点积累' : '当天暂无学习记录'}{tooltip.date === today ? ' · 今日进行中' : ''}</span></div>, document.body)}
  </div>;
}
