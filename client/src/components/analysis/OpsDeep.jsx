// Ops dashboard, lower half: raised against resolved week by week, how long each request type really takes, how long
// tickets sit waiting on each RM, when requests arrive, and how each ops person is rated.
import Spinner from '../ui/Spinner';
import DataTable from '../ui/DataTable';
import HeatGrid from '../ui/HeatGrid';
import { ChartCard, BarChart, LineChart, GOLD, GREEN, RED } from '../ui/Charts';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fdate, num, pct } from '../../lib/formatters';

const hrs = (h) => (h === null || h === undefined ? '—' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']];
const HOURS = Array.from({ length: 13 }, (_, i) => [i + 8, `${(i + 8) % 12 || 12}${i + 8 < 12 ? 'a' : 'p'}`]);

export default function OpsDeep() {
  const { data: d } = useApi(() => api.get('/api/analytics/ops-deep'), []);
  if (!d) return <Spinner />;
  const L = d.weeks.map((w) => fdate(w.w).replace(/ \d{4}$/, ''));
  const heatAt = (day, h) => d.heat.filter((x) => x.d === day && (h === 20 ? x.h >= 20 || x.h < 8 : x.h === h)).reduce((s, x) => s + x.n, 0);
  return (<>
    <h3 className="sec-hdr" style={{ marginTop: 18 }}>Deeper look</h3>
    <div className="g2">
      <ChartCard title="Tickets raised against resolved" sub={`Week by week, last ${d.weeks.length} weeks`} height={250}>
        <BarChart labels={L} format={num} datasets={[{ label: 'Raised', data: d.weeks.map((w) => w.raised), backgroundColor: GOLD },
          { label: 'Resolved', data: d.weeks.map((w) => w.resolved), backgroundColor: GREEN }]} />
      </ChartCard>
      <ChartCard title="Backlog building up" sub="Raised − resolved, added up week by week. A rising line means ops is falling behind." height={250}>
        <LineChart labels={L} format={num} series={[{ label: 'Backlog change', color: RED,
          data: d.weeks.reduce((a, w) => [...a, (a.at(-1) || 0) + w.raised - w.resolved], []) }]} />
      </ChartCard>
    </div>
    <ChartCard title="When requests come in" sub="Tickets raised in the last 90 days, by day and hour (IST). Staff the busy cells." height="auto">
      <HeatGrid rows={DAYS} cols={HOURS} value={heatAt} format={num} hue={28} />
    </ChartCard>
      <DataTable title="How long each request type takes" sub="Resolved in the last 180 days. Typical = half are done faster; slowest 10% take longer than the last column."
        rows={d.types} empty="No resolved tickets yet." initialSort={{ key: 'n', dir: 'desc' }}
        cols={[{ key: 'name', label: 'Type', sort: true, render: (r) => <b>{r.name}</b> }, { key: 'n', label: 'Resolved', align: 'r', sort: true },
          { key: 'p50', label: 'Typical', align: 'r', sort: true, render: (r) => hrs(r.p50) }, { key: 'p90', label: 'Slowest 10%', align: 'r', sort: true, render: (r) => hrs(r.p90) },
          { key: 'breach_pct', label: 'Missed SLA', align: 'r', sort: true, render: (r) => <span className={r.breach_pct > 15 ? 'neg' : ''}>{pct(r.breach_pct, 0)}</span> },
          { key: 'reopen_pct', label: 'Reopened', align: 'r', sort: true, render: (r) => pct(r.reopen_pct, 0) }]} />
    <div className="g2">
      <DataTable title="Tickets waiting on RMs" sub="Time tickets sat in “waiting on RM” before the RM replied, last 180 days"
        rows={d.waiting} empty="No ticket has waited on an RM yet." initialSort={{ key: 'avg_h', dir: 'desc' }}
        cols={[{ key: 'rm', label: 'RM', sort: true, render: (r) => <b>{r.rm}</b> }, { key: 'spells', label: 'Times', align: 'r', sort: true },
          { key: 'avg_h', label: 'Average wait', align: 'r', sort: true, render: (r) => <span className={r.avg_h > 24 ? 'neg' : ''}>{hrs(r.avg_h)}</span> },
          { key: 'waiting_now', label: 'Waiting now', align: 'r', sort: true, render: (r) => (r.waiting_now ? <b className="neg">{r.waiting_now}</b> : 0) }]} />
    <DataTable title="Ratings by ops person" sub="Ratings RMs gave on closed tickets, last 180 days" rows={d.ratings} empty="No ratings yet."
      cols={[{ key: 'name', label: 'Name', sort: true, render: (r) => <b>{r.name}</b> }, { key: 'n', label: 'Ratings', align: 'r', sort: true },
        { key: 'avg', label: 'Average', align: 'r', sort: true, render: (r) => <b className={r.avg < 3.5 ? 'neg' : 'pos'}>{r.avg.toFixed(1)} / 5</b> },
        { key: 'low', label: '1 or 2 stars', align: 'r', sort: true, render: (r) => (r.low ? <span className="neg">{r.low}</span> : 0) }]} />
    </div>
  </>);
}
