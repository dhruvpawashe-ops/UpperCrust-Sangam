// Chart.js in the Saarthi style: rounded gradient bars, thick rounded donuts with a centre figure and a clickable legend.
// Every chart takes onPick(index, label) for click-to-filter.
import {
  Chart as ChartJS, ArcElement, BarElement, CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { C, FADED, PALETTE } from '../../lib/theme';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend);
ChartJS.defaults.font.family = "'Manrope', system-ui, sans-serif";
ChartJS.defaults.font.size = 12;
ChartJS.defaults.color = C.muted;

export { FADED, PALETTE };
// Names kept for the charts already using them: GOLD is the main colour, INK the second.
export const GOLD = C.primary;
export const INK = C.accent;
export const GREEN = C.good;
export const RED = C.bad;
export const MUTED = C.line;

const tooltip = { backgroundColor: C.ink, titleColor: C.accentSoft, bodyColor: '#eef4fa', padding: 10, cornerRadius: 10, displayColors: false,
  titleFont: { weight: '600' }, bodyFont: { size: 13 } };
const pick = (onPick, labels) => (onPick ? { onClick: (_, els) => { if (els.length) onPick(els[0].index, labels[els[0].index]); },
  onHover: (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; } } : {});

// Solid hex colours become a soft vertical (or horizontal) gradient, like Saarthi's bars.
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
const gradient = (color, horizontal) => (ctx) => {
  const c = Array.isArray(color) ? color[ctx.dataIndex % color.length] : color;
  const { chart } = ctx; const area = chart.chartArea;
  if (typeof c !== 'string' || !c.startsWith('#') || c.length !== 7 || !area) return c;
  const g = horizontal ? chart.ctx.createLinearGradient(area.left, 0, area.right, 0) : chart.ctx.createLinearGradient(0, area.bottom, 0, area.top);
  g.addColorStop(0, rgba(c, 0.45)); g.addColorStop(1, rgba(c, 0.95));
  return g;
};

export function ChartCard({ title, sub, icon: Icon, tone = '', right, height = 240, children }) {
  return (
    <div className="cc">
      {(title || right) && (
        <div className="card-hd">
          {Icon && <span className={`chip-ico ${tone}`}><Icon /></span>}
          <div><div className="t">{title}</div>{sub && <div className="s">{sub}</div>}</div>
          {right && <div className="r">{right}</div>}
        </div>
      )}
      <div className="cc-wrap" style={{ height }}>{children}</div>
    </div>
  );
}

// Long category names are cut with an ellipsis (full name stays in the tooltip) so they never run off the card.
const shortLabel = (max) => function short(v) {
  const l = String(this.getLabelForValue(v) ?? '');
  return l.length > max ? `${l.slice(0, max - 1)}…` : l;
};
const phone = () => typeof window !== 'undefined' && window.innerWidth < 700;

// Ticks that round to the same text are shown once; a nearly flat line gets ±5% room so tiny moves don't look huge.
const uniqueTicks = (fmt) => (v, i, t) => { const s = fmt(v); return i > 0 && fmt(t[i - 1].value) === s ? '' : s; };
const flatRange = (vals) => {
  const n = vals.filter((v) => Number.isFinite(v));
  if (!n.length) return {};
  const lo = Math.min(...n); const hi = Math.max(...n); const pad = Math.abs(hi) * 0.05;
  return hi - lo < pad ? { min: lo - pad, max: hi + pad } : {};
};

export function BarChart({ labels, values, datasets, horizontal, format = (v) => v, onPick, colors, stacked }) {
  const ds = datasets || [{ data: values, backgroundColor: colors || GOLD }];
  const whole = ds.every((d) => d.data.every((v) => Number.isInteger(Number(v) || 0)));
  const valueTicks = { callback: uniqueTicks(format), maxRotation: 0, autoSkipPadding: 14, ...(whole ? { precision: 0 } : {}) };
  const catTicks = { autoSkip: false, font: { weight: '500' }, callback: shortLabel(phone() ? 14 : horizontal ? 24 : 12) };
  const radius = stacked ? 6 : 10;
  return (
    <Bar data={{ labels, datasets: ds.map((d) => ({ borderRadius: radius, borderSkipped: false, maxBarThickness: horizontal ? 22 : 46, categoryPercentage: 0.7,
      ...d, backgroundColor: gradient(d.backgroundColor || GOLD, horizontal) })) }}
      options={{
        maintainAspectRatio: false, indexAxis: horizontal ? 'y' : 'x', ...pick(onPick, labels),
        plugins: { legend: { display: ds.length > 1, position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'circle', padding: 14 } },
          tooltip: { ...tooltip, displayColors: ds.length > 1, callbacks: { label: (c) => `${ds.length > 1 ? `${c.dataset.label}: ` : ''}${format(c.raw)}` } } },
        scales: {
          x: { stacked, border: { display: false }, grid: { display: horizontal, color: 'rgba(30,70,110,.07)' }, ticks: horizontal ? valueTicks : { ...catTicks, maxRotation: 35 } },
          y: { stacked, border: { display: false }, grid: { display: !horizontal, color: 'rgba(30,70,110,.07)' }, ticks: horizontal ? catTicks : valueTicks },
        },
      }} />
  );
}

export function DonutChart({ labels, values, format = (v) => v, onPick, colors = PALETTE, legend = 'right', center }) {
  const total = values.reduce((s, v) => s + (Number(v) || 0), 0);
  const chart = (
    <div className="cc-wrap" style={{ height: '100%', minHeight: 150 }}>
      <Doughnut data={{ labels, datasets: [{ data: values, backgroundColor: colors, borderWidth: 0, borderRadius: 7, spacing: 4, hoverOffset: 6 }] }}
        options={{ maintainAspectRatio: false, cutout: '70%', ...pick(onPick, labels), layout: { padding: 6 },
          plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { label: (c) => `${c.label}: ${format(c.raw)}` } } } }} />
      {center && <div className="cc-center"><b>{center.value}</b><span>{center.label}</span></div>}
    </div>
  );
  if (!legend) return chart;
  return (
    <div className="donut-row">
      {chart}
      <ul className="legend">{labels.map((l, i) => (
        <li key={l} onClick={() => onPick?.(i, l)}><i style={{ background: colors[i % colors.length] }} />{l}
          <span className="v">{total ? `${Math.round((100 * values[i]) / total)}%` : format(values[i])}</span></li>))}</ul>
    </div>
  );
}

export function LineChart({ labels, series, format = (v) => v, rightFormat }) {
  const two = series.length > 1 && rightFormat;
  const leftVals = series.filter((_, i) => !(two && i)).flatMap((s) => s.data.map(Number));
  return (
    <Line data={{ labels, datasets: series.map((s, i) => {
      const c = s.color || (i ? INK : GOLD);
      return { label: s.label, data: s.data, borderColor: c, fill: i === 0, tension: 0.35, borderWidth: 2.5, yAxisID: two && i ? 'y1' : 'y',
        pointRadius: labels.length > 20 ? 0 : 4, pointBackgroundColor: '#fff', pointBorderWidth: 2,
        backgroundColor: (ctx) => { const a = ctx.chart.chartArea; if (!a || i) return 'transparent';
          const g = ctx.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom); g.addColorStop(0, rgba(c, 0.28)); g.addColorStop(1, rgba(c, 0)); return g; } };
    }) }}
      options={{
        maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: series.length > 1, position: 'bottom', labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: { ...tooltip, displayColors: true, callbacks: { label: (c) => `${c.dataset.label}: ${(two && c.datasetIndex ? rightFormat : format)(c.raw)}` } } },
        scales: {
          x: { border: { display: false }, grid: { display: false } },
          y: { border: { display: false }, grid: { color: 'rgba(30,70,110,.07)' }, ...flatRange(leftVals), ticks: { callback: uniqueTicks(format) } },
          ...(two ? { y1: { position: 'right', beginAtZero: true, suggestedMin: 0, border: { display: false }, grid: { display: false }, ticks: { callback: uniqueTicks(rightFormat) } } } : {}),
        },
      }} />
  );
}
