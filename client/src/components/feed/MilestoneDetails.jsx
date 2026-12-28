// Admin only: what is behind a milestone post — the clients, amounts and figures that made it.
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, fdt, inr, num, pct } from '../../lib/formatters';
import { Drawer } from '../ui/Overlay';

const monthLabel = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function show(type, v, row) {
  if (v === null || v === undefined || v === '') return '—';
  if (type === 'money') return inr(v);
  if (type === 'date') return fdate(v);
  if (type === 'month') return monthLabel(v);
  if (type === 'pct') return pct(v, 0);
  if (type === 'num') return num(v);
  if (type === 'auto') return row?.money ? inr(v) : num(v);
  return v;
}

export default function MilestoneDetails({ id, onClose }) {
  const { data, error, loading } = useApi(() => api.get(`/api/feed/${id}/details`), [id]);
  return (
    <Drawer title="Behind this milestone" sub={data ? `${data.person ? `${data.person} · ` : ''}posted ${fdt(data.posted)}` : null} onClose={onClose}>
      {loading && <div className="muted">Loading…</div>}
      {error && <div className="notice red">{error.message || 'Could not load the details'}</div>}
      {data && (<>
        <p className="msd-title">{data.title}</p>
        {data.summary.length > 0 && (
          <div className="msd-sum">{data.summary.map(([k, v, t]) => <div key={k}><span>{k}</span><b>{t === 'money' ? fc(v) : show(t, v)}</b></div>)}</div>)}
        {data.rows.length > 0 ? (
          <div className="msd-wrap">
            <table className="msd-tbl">
              <thead><tr>{data.columns.map((c) => <th key={c.key} className={['money', 'num', 'pct', 'auto'].includes(c.type) ? 'r' : ''}>{c.label}</th>)}</tr></thead>
              <tbody>{data.rows.map((r, i) => (
                <tr key={r.investor_id || i}>{data.columns.map((c) => (
                  <td key={c.key} className={['money', 'num', 'pct', 'auto'].includes(c.type) ? 'r' : ''}>
                    {c.type === 'client' && r.investor_id ? <Link to={`/clients/${r.investor_id}`} onClick={onClose}>{r[c.key]}</Link> : show(c.type, r[c.key], r)}
                  </td>))}</tr>))}</tbody>
            </table>
          </div>) : data.columns.length > 0 && <div className="muted">No rows found for this one any more. The upload behind it may have been undone.</div>}
        {data.note && <p className="small muted msd-note">{data.note}</p>}
      </>)}
    </Drawer>
  );
}
