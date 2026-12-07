// Chart.js wrapper with the Sangam palette. Destroys old charts on re-render.
const live = new Map();
export const PALETTE = { gold: '#a37e20', goldFill: 'rgba(138,104,20,.65)', ink: '#302c22', sage: '#1a6e3a', ox: '#b83228', line: 'rgba(0,0,0,.05)', muted: '#7a7060' };

export function chart(canvas, config) {
  if (!window.Chart || !canvas) return;
  live.get(canvas)?.destroy();
  const Chart = window.Chart;
  Chart.defaults.font.family = "'DM Sans', system-ui, sans-serif";
  Chart.defaults.font.size = 10;
  Chart.defaults.color = PALETTE.muted;
  const c = new Chart(canvas, {
    ...config,
    options: {
      maintainAspectRatio: false, responsive: true, animation: false,
      plugins: { legend: { display: config.data.datasets.length > 1, position: 'bottom' } },
      scales: config.type === 'doughnut' ? undefined : {
        x: { grid: { display: false } },
        y: { grid: { color: PALETTE.line }, ticks: { callback: config.yFormat || ((v) => v) } },
      },
      ...(config.options || {}),
    },
  });
  live.set(canvas, c);
}
