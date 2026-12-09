'use client';

import { useMemo, type ReactNode } from 'react';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
} from 'recharts';
import type { MonthlyRow, SplitRow, BailmentRow } from '@/app/actions/sales-dashboard';
import { FAMILY_COLORS, FAMILY_COLOR_DEFAULT, GOLD, MONTH_LABELS, fmtDollar, fmtBottles, KpiCard, ChartTip } from './utils';
import { addMonths, formatMonth, monthRange } from '@/lib/date-utils';

// ─── Types ────────────────────────────────────────────────────────────────────

export type Channel = 'all' | 'retail' | 'wholesale';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function pctVsLY(cur: number, ly: number): { label: string; up: boolean } | null {
  if (!ly) return null;
  const p = ((cur - ly) / ly) * 100;
  return { label: `${p >= 0 ? '+' : ''}${p.toFixed(1)}% vs LY`, up: p >= 0 };
}

const WHOLESALE_COLOR = '#4B5D73';

interface RwMonth { ra: number; rb: number; wa: number; wb: number; hb: number; oth: number }
interface RwPoint {
  month: string;
  retail: number | null;
  wholesale: number | null;
  cur: RwMonth | null;
  lyTotal: number | null;
}

const fmtUsd = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const fmtBtl = (n: number) => `${n.toLocaleString('en-US')} btl`;

function RwTip({ active, payload, year }: { active?: boolean; payload?: { payload: RwPoint }[]; year: number }) {
  const p = payload?.[0]?.payload;
  if (!active || !p || !p.cur) return null;
  const c = p.cur;
  const total = c.ra + c.wa;
  const bottles = c.rb + c.wb;
  const rPct = total > 0 ? (c.ra / total) * 100 : 0;
  const diff = p.lyTotal !== null ? total - p.lyTotal : null;
  const diffPct = p.lyTotal ? (diff! / p.lyTotal) * 100 : null;
  const row = (label: ReactNode, amt: string, sub?: string) => (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="font-mono text-white text-right">
        <span className="font-semibold">{amt}</span>
        {sub && <>{' '}<span className="text-white/50 ml-1">{sub}</span></>}
      </span>
    </div>
  );
  return (
    <div className="rounded-lg border border-zinc-700 bg-[#1C1C1C] px-3 py-2 shadow-xl w-[208px] text-[11px] leading-snug space-y-1">
      <p className="text-white/60 font-medium border-b border-zinc-700 pb-1">{p.month} {year}</p>
      {row(<span style={{ color: GOLD }}>Retail</span>, fmtUsd(c.ra), fmtBtl(c.rb))}
      <div className="pl-3 text-[10px] text-white/50 space-y-0.5">
        <div className="flex justify-between gap-3"><span>High Bank shops</span><span className="font-mono">{fmtUsd(c.hb)}</span></div>
        <div className="flex justify-between gap-3"><span>Other agencies</span><span className="font-mono">{fmtUsd(c.oth)}</span></div>
      </div>
      {row(<span style={{ color: '#8FA3BA' }}>Wholesale</span>, fmtUsd(c.wa), fmtBtl(c.wb))}
      <div className="border-t border-zinc-700 pt-1 space-y-1">
        {row(<span className="text-white/80 font-medium">Total</span>, fmtUsd(total), fmtBtl(bottles))}
        {row(<span className="text-white/60">Split</span>, total > 0 ? `${rPct.toFixed(0)}% / ${(100 - rPct).toFixed(0)}%` : '—')}
        <div className="flex justify-between gap-3">
          <span className="text-white/60">vs {p.month} {year - 1}</span>
          {diff === null ? (
            <span className="font-mono text-white/50">—</span>
          ) : (
            <span className={`font-mono font-semibold ${diff >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {diff >= 0 ? '+' : '−'}{fmtUsd(Math.abs(diff))}
              {diffPct !== null && ` (${diffPct >= 0 ? '+' : '−'}${Math.abs(diffPct).toFixed(1)}%)`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface SectionRevenueProps {
  monthly: MonthlyRow[];
  splitRows: SplitRow[];
  bailmentMonthly: BailmentRow[];
  selectedFamilies: string[];
  channel: Channel;
  dateFrom: string;
  dateTo: string;
  currentYear: number;
  maxCurrentYearMonth: string; // '03' → count YTD only through March
  lastUpdated: string | null;
}

// ─── Main component ───────────────────────────────────────────────────────────

export function SectionRevenue({
  monthly, splitRows, bailmentMonthly, selectedFamilies, channel, dateFrom, dateTo,
  currentYear, maxCurrentYearMonth, lastUpdated,
}: SectionRevenueProps) {
  const inFam = (bf: string) => selectedFamilies.length === 0 || selectedFamilies.includes(bf);

  const getRevenue = (r: MonthlyRow) =>
    channel === 'retail' ? r.retail_amount
    : channel === 'wholesale' ? r.wholesale_amount
    : r.retail_amount + r.wholesale_amount;

  const getBottles = (r: MonthlyRow) =>
    channel === 'retail' ? r.retail_bottles
    : channel === 'wholesale' ? r.wholesale_bottles
    : r.retail_bottles + r.wholesale_bottles;

  // ── YTD KPIs ───────────────────────────────────────────────────────────────
  const kpis = useMemo(() => {
    const accum = (yr: number) =>
      monthly
        .filter(r => {
          const y = +r.month.slice(0, 4);
          const m = r.month.slice(5, 7);
          return y === yr && m <= maxCurrentYearMonth && inFam(r.brand_family);
        })
        .reduce((a, r) => ({ rev: a.rev + getRevenue(r), bot: a.bot + getBottles(r) }), { rev: 0, bot: 0 });
    const cur = accum(currentYear);
    const ly = accum(currentYear - 1);
    return {
      rev: cur.rev,
      bot: cur.bot,
      revBadge: pctVsLY(cur.rev, ly.rev),
      botBadge: pctVsLY(cur.bot, ly.bot),
      avgPerBtl: cur.bot > 0 ? cur.rev / cur.bot : 0,
      lyAvgPerBtl: ly.bot > 0 ? ly.rev / ly.bot : 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthly, selectedFamilies, channel, currentYear, maxCurrentYearMonth]);

  // ── Monthly YoY chart ──────────────────────────────────────────────────────
  const yoyData = useMemo(() => {
    const base = monthly.filter(r => inFam(r.brand_family));
    const sums = new Map<string, number>();
    for (const r of base) sums.set(r.month, (sums.get(r.month) ?? 0) + getRevenue(r));
    const y0 = String(currentYear);
    const y1 = String(currentYear - 1);
    const y2 = String(currentYear - 2);
    return MONTH_LABELS.map((lbl, i) => {
      const mm = String(i + 1).padStart(2, '0');
      return {
        month: lbl,
        [y0]: sums.get(`${y0}-${mm}`) ?? null,
        [y1]: sums.get(`${y1}-${mm}`) ?? null,
        [y2]: sums.get(`${y2}-${mm}`) ?? null,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthly, selectedFamilies, channel, currentYear]);

  // ── Retail vs Wholesale stacked chart ─────────────────────────────────────
  // Same source, family filter and channel filter as the YoY chart above, so
  // retail + wholesale for a month always equals that chart's bar.
  const rwData = useMemo(() => {
    const showR = channel !== 'wholesale';
    const showW = channel !== 'retail';
    const y0s = String(currentYear);
    const y1s = String(currentYear - 1);
    const acc = new Map<string, RwMonth>();
    const get = (m: string) => {
      let a = acc.get(m);
      if (!a) { a = { ra: 0, rb: 0, wa: 0, wb: 0, hb: 0, oth: 0 }; acc.set(m, a); }
      return a;
    };
    for (const r of monthly) {
      if (!(r.month.startsWith(y0s) || r.month.startsWith(y1s)) || !inFam(r.brand_family)) continue;
      const a = get(r.month);
      if (showR) { a.ra += r.retail_amount; a.rb += r.retail_bottles; }
      if (showW) { a.wa += r.wholesale_amount; a.wb += r.wholesale_bottles; }
    }
    if (showR) {
      for (const r of splitRows) {
        if (!acc.has(r.month) || !inFam(r.brand_family)) continue;
        const a = acc.get(r.month)!;
        if (r.is_hb_agency) a.hb += r.retail_amount;
        else a.oth += r.retail_amount;
      }
    }
    return MONTH_LABELS.map((lbl, i): RwPoint => {
      const mm = String(i + 1).padStart(2, '0');
      const cur = acc.get(`${y0s}-${mm}`) ?? null;
      const ly = acc.get(`${y1s}-${mm}`) ?? null;
      return {
        month: lbl,
        retail: cur ? cur.ra : null,
        wholesale: cur ? cur.wa : null,
        cur,
        lyTotal: ly ? ly.ra + ly.wa : null,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthly, splitRows, selectedFamilies, channel, currentYear]);

  // ── Family donut ──────────────────────────────────────────────────────────
  const familyDonut = useMemo(() => {
    const fmap = new Map<string, number>();
    for (const r of monthly) {
      if (r.month < dateFrom || r.month > dateTo || !inFam(r.brand_family)) continue;
      fmap.set(r.brand_family, (fmap.get(r.brand_family) ?? 0) + getRevenue(r));
    }
    return [...fmap.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthly, selectedFamilies, channel, dateFrom, dateTo]);
  const donutTotal = familyDonut.reduce((s, r) => s + r.value, 0);

  // ── 12-month rolling trend ─────────────────────────────────────────────────
  const rollingTrend = useMemo(() => {
    const months12 = monthRange(addMonths(dateTo, -11), dateTo);
    const base = monthly.filter(r => inFam(r.brand_family));
    const sums = new Map<string, number>();
    for (const r of base) sums.set(r.month, (sums.get(r.month) ?? 0) + getRevenue(r));
    return months12.map(m => ({
      month: formatMonth(m, { month: 'short', year: '2-digit' }),
      revenue: sums.get(m) ?? null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthly, selectedFamilies, channel, dateTo]);

  // ── Split donuts ───────────────────────────────────────────────────────────

  // Donut A: Total Retail vs Wholesale revenue in period
  const channelSplitDonut = useMemo(() => {
    let retail = 0, wholesale = 0;
    for (const r of monthly) {
      if (r.month < dateFrom || r.month > dateTo || !inFam(r.brand_family)) continue;
      retail    += r.retail_amount;
      wholesale += r.wholesale_amount;
    }
    return [
      { name: 'Retail',    value: retail,    color: GOLD },
      { name: 'Wholesale', value: wholesale,  color: '#3b82f6' },
    ].filter(d => d.value > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthly, selectedFamilies, dateFrom, dateTo]);

  // Donut B: Retail — HB agencies vs other retailers
  const retailHbDonut = useMemo(() => {
    let hb = 0, outside = 0;
    for (const r of splitRows) {
      if (r.month < dateFrom || r.month > dateTo || !inFam(r.brand_family)) continue;
      if (r.is_hb_agency) hb      += r.retail_amount;
      else                 outside += r.retail_amount;
    }
    return [
      { name: 'HB Locations',   value: hb,      color: GOLD },
      { name: 'Other Retailers', value: outside, color: '#64748b' },
    ].filter(d => d.value > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [splitRows, selectedFamilies, dateFrom, dateTo]);


  // ── Bailment YoY chart data ───────────────────────────────────────────────
  const bailmentYoy = useMemo(() => {
    const byMonth = new Map<string, number>(bailmentMonthly.map(r => [r.month, r.amount]));
    const y0s = String(currentYear);
    const y1s = String(currentYear - 1);
    return MONTH_LABELS.map((lbl, i) => {
      const mm = String(i + 1).padStart(2, '0');
      return {
        month: lbl,
        [y0s]: byMonth.get(`${y0s}-${mm}`) ?? null,
        [y1s]: byMonth.get(`${y1s}-${mm}`) ?? null,
      };
    });
  }, [bailmentMonthly, currentYear]);

  // ── Bailment YTD comparison ───────────────────────────────────────────────
  const bailmentYtd = useMemo(() => {
    // Find max month in current year that has data
    const cyRows = bailmentMonthly.filter(r => r.month.startsWith(String(currentYear)));
    if (cyRows.length === 0) return null;
    const maxMm = cyRows.map(r => r.month.slice(5, 7)).sort().pop()!;

    const sumYear = (yr: number) =>
      bailmentMonthly
        .filter(r => r.month.startsWith(String(yr)) && r.month.slice(5, 7) <= maxMm)
        .reduce((s, r) => s + r.amount, 0);

    const cur = sumYear(currentYear);
    const ly  = sumYear(currentYear - 1);
    const diff = cur - ly;
    const pct  = ly > 0 ? (diff / ly) * 100 : null;
    return { cur, ly, diff, pct, thru: maxMm };
  }, [bailmentMonthly, currentYear]);

  const y0 = String(currentYear);
  const y1 = String(currentYear - 1);
  const y2 = String(currentYear - 2);

  return (
    <div className="space-y-4">
      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label={`YTD ${currentYear} Revenue`}
          value={fmtDollar(kpis.rev)}
          badge={kpis.revBadge}
          sub={`Thru ${formatMonth(`${currentYear}-${maxCurrentYearMonth}`, { month: 'long' })}`}
        />
        <KpiCard
          label={`YTD ${currentYear} Bottles`}
          value={fmtBottles(kpis.bot)}
          badge={kpis.botBadge}
        />
        <KpiCard
          label="Avg Revenue / Bottle"
          value={kpis.avgPerBtl > 0 ? fmtDollar(kpis.avgPerBtl) : '—'}
          sub={`LY: ${kpis.lyAvgPerBtl > 0 ? fmtDollar(kpis.lyAvgPerBtl) : '—'}`}
        />
        <KpiCard
          label="Data Through"
          value={
            lastUpdated
              ? formatMonth(lastUpdated, { month: 'short', year: 'numeric' })
              : '—'
          }
          sub="Most recent month loaded"
        />
      </div>

      {/* YoY bar chart + Family donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
        {/* YoY ComposedChart */}
        <div className="rounded-xl border border bg-card p-4">
          <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground mb-3 font-medium">
            Monthly Revenue — Year over Year
          </h3>
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={yoyData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
              <XAxis dataKey="month" tick={{ fill: '#666666', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={fmtDollar}
                tick={{ fill: '#666666', fontSize: 9 }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip
                content={(props) => (
                  <ChartTip
                    active={props.active}
                    payload={props.payload as []}
                    label={String(props.label)}
                    fmt={fmtDollar}
                  />
                )}
              />
              <Bar dataKey={y0} name={y0} fill={GOLD} fillOpacity={0.85} radius={[3, 3, 0, 0]} maxBarSize={30} />
              <Line
                dataKey={y1}
                name={y1}
                stroke="#64748b"
                strokeWidth={2}
                dot={false}
                strokeDasharray="5 3"
                connectNulls
              />
              <Line
                dataKey={y2}
                name={y2}
                stroke="#3f3f46"
                strokeWidth={1.5}
                dot={false}
                strokeDasharray="2 4"
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="flex items-center gap-5 mt-2 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm inline-block" style={{ background: GOLD }} />
              {y0}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-5 h-0 border-t-2 border-dashed border-slate-500" />
              {y1}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-5 h-0 border-t-2 border-dashed border-muted-foreground" />
              {y2}
            </span>
          </div>
        </div>

        {/* Retail vs Wholesale stacked bars */}
        <div className="rounded-xl border border bg-card p-4">
          <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground mb-3 font-medium">
            Monthly Revenue: Retail vs Wholesale
          </h3>
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={rwData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
              <XAxis dataKey="month" tick={{ fill: '#666666', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={fmtDollar}
                tick={{ fill: '#666666', fontSize: 9 }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip
                cursor={{ fill: 'rgba(120,120,120,0.08)' }}
                content={(props) => (
                  <RwTip
                    active={props.active}
                    payload={props.payload as unknown as { payload: RwPoint }[]}
                    year={currentYear}
                  />
                )}
              />
              <Bar dataKey="retail" name="Retail" stackId="rw" fill={GOLD} fillOpacity={0.85} maxBarSize={30} />
              <Bar dataKey="wholesale" name="Wholesale" stackId="rw" fill={WHOLESALE_COLOR} fillOpacity={0.9} radius={[3, 3, 0, 0]} maxBarSize={30} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="flex items-center gap-5 mt-2 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm inline-block" style={{ background: GOLD }} />
              Retail
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm inline-block" style={{ background: WHOLESALE_COLOR }} />
              Wholesale
            </span>
          </div>
        </div>
        </div>

        {/* Family donut */}
        <div className="rounded-xl border border bg-card p-4 flex flex-col lg:self-start">
          <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2 font-medium">
            Revenue by Brand Family
          </h3>
          <div className="relative flex-1 flex items-center justify-center" style={{ minHeight: 168 }}>
            <ResponsiveContainer width="100%" height={168}>
              <PieChart>
                <Pie
                  data={familyDonut}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={74}
                  paddingAngle={2}
                  startAngle={90}
                  endAngle={-270}
                >
                  {familyDonut.map((e) => (
                    <Cell
                      key={e.name}
                      fill={FAMILY_COLORS[e.name] ?? FAMILY_COLOR_DEFAULT}
                      fillOpacity={0.9}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v: number) => fmtDollar(v)}
                  contentStyle={{ background: '#1C1C1C', border: '1px solid #3f3f46', borderRadius: 8, fontSize: 11 }}
                  itemStyle={{ color: '#e4e4e7' }}
                  labelStyle={{ color: '#666666' }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-lg font-bold text-foreground font-serif leading-none">
                {fmtDollar(donutTotal)}
              </span>
              <span className="text-[9px] uppercase tracking-widest text-muted-foreground mt-0.5">total</span>
            </div>
          </div>
          {/* Legend */}
          <div className="space-y-1 mt-2">
            {familyDonut.slice(0, 6).map(({ name, value }) => (
              <div key={name} className="flex items-center gap-2 text-xs">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ background: FAMILY_COLORS[name] ?? FAMILY_COLOR_DEFAULT }}
                />
                <span className="flex-1 truncate text-muted-foreground">{name}</span>
                <span className="font-mono text-foreground">{fmtDollar(value)}</span>
                <span className="font-mono text-muted-foreground w-9 text-right">
                  {donutTotal > 0 ? ((value / donutTotal) * 100).toFixed(0) : 0}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Bailment — Year over Year ──────────────────────────────────────── */}
      <div className="space-y-3">
        {/* YTD comparison card + chart side-by-side on large screens */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* YTD KPI card */}
          <div className="rounded-xl border border bg-card px-5 py-4 flex flex-col gap-2 justify-center">
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
              YTD Bailment {currentYear}
            </span>
            <span className="text-3xl font-serif font-bold text-foreground leading-none">
              {bailmentYtd ? fmtDollar(bailmentYtd.cur) : '—'}
            </span>
            {bailmentYtd && (
              <>
                <span className="text-xs text-muted-foreground">
                  vs LY: {fmtDollar(bailmentYtd.ly)}
                </span>
                <span className={`text-sm font-mono font-semibold ${bailmentYtd.diff >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {bailmentYtd.diff >= 0 ? '+' : ''}{fmtDollar(bailmentYtd.diff)}
                  {bailmentYtd.pct !== null && (
                    <span className="ml-1 font-normal text-xs">
                      ({bailmentYtd.pct >= 0 ? '+' : ''}{bailmentYtd.pct.toFixed(2)}%)
                    </span>
                  )}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  Jan–{new Date(currentYear, parseInt(bailmentYtd.thru, 10) - 1, 1)
                    .toLocaleDateString('en-US', { month: 'short' })} {currentYear} vs {currentYear - 1}
                </span>
              </>
            )}
          </div>

          {/* Bailment YoY chart */}
          <div className="lg:col-span-3 rounded-xl border border bg-card p-4">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
                Bailment — Year over Year
              </h3>
              <div className="flex items-center gap-5 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm inline-block" style={{ background: GOLD }} />
                  {y0}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-5 h-0 border-t-2 border-dashed border-slate-500" />
                  {y1}
                </span>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <ComposedChart data={bailmentYoy} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: '#666666', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={fmtDollar}
                  tick={{ fill: '#666666', fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip
                  content={(props) => (
                    <ChartTip
                      active={props.active}
                      payload={props.payload as []}
                      label={String(props.label)}
                      fmt={fmtDollar}
                    />
                  )}
                />
                <Bar dataKey={y0} name={y0} fill={GOLD} fillOpacity={0.85} radius={[3, 3, 0, 0]} maxBarSize={30} isAnimationActive={false} />
                <Line dataKey={y1} name={y1} stroke="#64748b" strokeWidth={2} dot={false} strokeDasharray="5 3" connectNulls isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 12-month rolling trend */}
      <div className="rounded-xl border border bg-card p-4">
        <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground mb-3 font-medium">
          12-Month Rolling Revenue Trend
        </h3>
        <ResponsiveContainer width="100%" height={120}>
          <LineChart data={rollingTrend} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fill: '#666666', fontSize: 9 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={fmtDollar}
              tick={{ fill: '#666666', fontSize: 9 }}
              axisLine={false}
              tickLine={false}
              width={52}
            />
            <Tooltip
              content={(props) => (
                <ChartTip
                  active={props.active}
                  payload={props.payload as []}
                  label={String(props.label)}
                  fmt={fmtDollar}
                />
              )}
            />
            <Line
              dataKey="revenue"
              name="Revenue"
              stroke={GOLD}
              strokeWidth={2.5}
              dot={{ r: 2.5, fill: GOLD }}
              activeDot={{ r: 5, fill: GOLD }}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Revenue split donuts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[
          { title: 'Wholesale vs Retail', data: channelSplitDonut },
          { title: 'Retail — HB vs Outside', data: retailHbDonut },
        ].map(({ title, data }) => {
          const total = data.reduce((s, d) => s + d.value, 0);
          return (
            <div key={title} className="rounded-xl border border bg-card p-4 flex flex-col">
              <h3 className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2 font-medium">
                {title}
              </h3>
              {total === 0 ? (
                <p className="flex-1 flex items-center justify-center text-xs text-muted-foreground py-8">
                  No data for selected range
                </p>
              ) : (
                <>
                  <div className="relative flex items-center justify-center" style={{ height: 148 }}>
                    <ResponsiveContainer width="100%" height={148}>
                      <PieChart>
                        <Pie
                          data={data}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={66}
                          paddingAngle={2}
                          startAngle={90}
                          endAngle={-270}
                          isAnimationActive={false}
                        >
                          {data.map((d) => (
                            <Cell key={d.name} fill={d.color} fillOpacity={0.88} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(v: number) => fmtDollar(v)}
                          contentStyle={{ background: '#1C1C1C', border: '1px solid #3f3f46', borderRadius: 8, fontSize: 11 }}
                          itemStyle={{ color: '#e4e4e7' }}
                          labelStyle={{ color: '#666666' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-base font-bold text-foreground font-serif leading-none">
                        {fmtDollar(total)}
                      </span>
                      <span className="text-[9px] uppercase tracking-widest text-muted-foreground mt-0.5">total</span>
                    </div>
                  </div>
                  <div className="space-y-1 mt-2">
                    {data.map(({ name, value, color }) => (
                      <div key={name} className="flex items-center gap-2 text-xs">
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ background: color }} />
                        <span className="flex-1 truncate text-muted-foreground">{name}</span>
                        <span className="font-mono text-foreground">{fmtDollar(value)}</span>
                        <span className="font-mono text-muted-foreground w-9 text-right">
                          {total > 0 ? ((value / total) * 100).toFixed(0) : 0}%
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
