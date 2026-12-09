// Monthly targets per RM. Managers type a number in any cell to set it; progress is computed live.
import { useState } from 'react';
import toast from 'react-hot-toast';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { ChartCard, BarChart, GREEN, GOLD, RED } from '../components/ui/Charts';
import { Progress, Select } from '../components/ui/bits';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fc, fdate, num, todayIST } from '../lib/formatters';

const MONEY = ['net_sales', 'lumpsum', 'sip_gross', 'aum_growth'];

function Cell({ row, m, month, can, onSaved, label }) {
  const [v, setV] = useState(m.target ?? '');
  const save = async () => {
    if (String(v) === String(m.target ?? '')) return;
    try {
      if (v === '' && m.targetId) await api.del(`/api/targets/${m.targetId}`);
      else if (v !== '') await api.put('/api/targets', { userId: row.userId, month, metric: m.metric, targetValue: Number(v) });
      toast.success('Target saved'); onSaved();
    } catch (e) { toast.error(e.message); }
  };
  const fmt = (x) => (MONEY.includes(m.metric) ? fc(x) : num(x));
  return (
    <td style={{ minWidth: 130 }} data-label={label}><div className="td-v">
      {can ? <input type="number" min="0" value={v} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} placeholder="Set target" className="tgt-inp" />
        : <span className="num">{m.target === null ? '—' : fmt(m.target)}</span>}
      <div className="small muted" style={{ margin: '2px 0' }}>{fmt(m.actual)}</div>
      {m.target !== null && <Progress value={m.pct} />}
    </div></td>
  );
}

export default function Targets() {
  const { can } = useAuth();
  const [f, set] = useFilters({ month: todayIST().slice(0, 7), metric: 'net_sales' });
  const { data, reload } = useApi(() => api.get('/api/targets', { month: f.month }), [f.month]);
  const manage = can('targets.manage');
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i + 1); return d.toISOString().slice(0, 7); });
  const chart = data ? data.rows.map((r) => ({ name: r.name, m: r.metrics.find((x) => x.metric === f.metric) })).filter((x) => x.m.target !== null) : [];
  return (
    <AppShell title="Targets" subtitle={data ? `Month starting ${fdate(data.periodStart)}${manage ? ' · type in a cell to set a target, clear it to remove' : ''}` : ''}>
      <div className="toolbar">
        <Select value={f.month} onChange={(v) => set({ month: v })} options={months.map((m) => [m, new Date(`${m}-01`).toLocaleString('en-IN', { month: 'long', year: 'numeric' })])} />
        {data && <Select value={f.metric} onChange={(v) => set({ metric: v })} options={Object.entries(data.metrics)} />}
      </div>
      {!data ? <Spinner /> : (<>
        {chart.length > 0 ? (
          <ChartCard title={`Achievement — ${data.metrics[f.metric]} (% of target)`} height={Math.max(180, chart.length * 24)}>
            <BarChart horizontal labels={chart.map((x) => x.name)} values={chart.map((x) => Math.round(x.m.pct ?? 0))} format={(v) => `${v}%`}
              colors={chart.map((x) => (x.m.pct >= 100 ? GREEN : x.m.pct < 35 ? RED : GOLD))} />
          </ChartCard>
        ) : <div className="notice">No {data.metrics[f.metric].toLowerCase()} targets set for this month{manage ? ' — set them in the table below.' : '.'}</div>}
        <div className="tbl"><div className="tbl-inner"><table>
          <thead><tr><th className="tgt-name">RM</th>{Object.values(data.metrics).map((l) => <th key={l}>{l}</th>)}</tr></thead>
          <tbody>{data.rows.map((r) => (
            <tr key={r.userId}><td className="td-title tgt-name"><div className="td-v"><b>{r.name}</b></div></td>{r.metrics.map((m) => <Cell key={`${r.userId}${m.metric}${f.month}${m.target}`} row={r} m={m} month={f.month} can={manage} onSaved={reload} label={data.metrics[m.metric]} />)}</tr>))}</tbody>
        </table></div></div>
      </>)}
    </AppShell>
  );
}
