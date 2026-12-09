// Every RM against every measure on one screen. Each cell is shaded by where that RM stands among the team:
// green = top quarter, red = bottom quarter. Click a name to open that RM's review meeting.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Eye } from 'lucide-react';
import Spinner from '../../components/ui/Spinner';
import { api, exportExcel } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../lib/auth';
import { fdate, num } from '../../lib/formatters';
import { GROUPS, MEASURES, rankOn } from '../../lib/measures';

const HEALTH = ['health_score', 'Book health score', (v) => (v == null ? '—' : num(v)), 'Book'];
const shade = (p) => (p == null ? '' : p <= 0.25 ? 'h-top' : p >= 0.75 ? 'h-low' : p <= 0.5 ? 'h-mid1' : 'h-mid2');

export default function Grid() {
  const nav = useNavigate();
  const { can } = useAuth();
  const { data } = useApi(() => api.get('/api/cockpit/grid'), []);
  const [group, setGroup] = useState('All');
  const [sort, setSort] = useState({ key: 'aum', lower: false });
  const cols = useMemo(() => [HEALTH, ...MEASURES].filter((m) => group === 'All' || m[3] === group), [group]);
  const ranks = useMemo(() => {
    if (!data) return {};
    const out = {};
    for (const r of data.rows) out[r.id] = Object.fromEntries([HEALTH, ...MEASURES].map(([k]) => [k, rankOn(data.rows, k, r.id)]));
    return out;
  }, [data]);
  const rows = useMemo(() => (data ? [...data.rows].sort((a, b) => {
    if (sort.key === 'full_name') return a.full_name.localeCompare(b.full_name);
    const x = a[sort.key]; const y = b[sort.key];
    if (x == null || y == null) return x == null ? 1 : -1;
    return sort.lower ? x - y : y - x;
  }) : []), [data, sort]);
  if (!data) return <Spinner />;

  // How many measures each RM is in the top / bottom quarter on — a quick read of who needs a conversation.
  const tally = (id) => {
    const rs = Object.values(ranks[id] || {});
    return { top: rs.filter((x) => x.pctile != null && x.pctile <= 0.25).length, low: rs.filter((x) => x.pctile != null && x.pctile >= 0.75).length };
  };
  const toExcel = () => exportExcel('RM grid', ['RM', 'Branch', ...cols.map((c) => c[1])],
    rows.map((r) => [r.full_name, r.branch, ...cols.map((c) => r[c[0]])]));

  return (
    <>
      <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="tabs sub">
          {['All', ...GROUPS].map((g) => <button key={g} className={`tab${group === g ? ' active' : ''}`} onClick={() => setGroup(g)}>{g}</button>)}
        </div>
        <div className="heat-legend small" style={{ marginLeft: 'auto' }}>
          <span className="hk h-top">Top quarter</span><span className="hk h-mid1">Above middle</span><span className="hk h-mid2">Below middle</span><span className="hk h-low">Bottom quarter</span>
        </div>
        <button className="btn btn-sm" onClick={toExcel}>Excel</button>
      </div>
      <div className="small muted" style={{ margin: '0 0 10px' }}>NJ report of {fdate(data.asOn)} · {rows.length} RMs · click a column to sort · click a name for their review meeting</div>
      <div className="tbl heat-wrap"><div className="tbl-inner" style={{ maxHeight: '70vh' }}>
        <table className="heat">
          <thead><tr>
            <th className="heat-name" onClick={() => setSort({ key: 'full_name' })}>RM</th>
            <th title="Measures in the top / bottom quarter" style={{ minWidth: 64 }}>Lead / trail</th>
            {cols.map(([k, l, , , lower]) => (
              <th key={k} onClick={() => setSort({ key: k, lower: !!lower })} className={sort.key === k ? 'on' : ''}>{l}{lower ? ' ↓' : ''}</th>))}
          </tr></thead>
          <tbody>
            {rows.map((r) => {
              const t = tally(r.id);
              return (
                <tr key={r.id}>
                  <td className="heat-name">
                    <div className="heat-who">
                      <div><button className="link" onClick={() => nav(`/review/${r.id}`)}><b>{r.full_name}</b></button>
                        <div className="small muted">{r.branch}</div></div>
                      <div className="heat-acts">
                      {can('meetings.manage') && <button className="btn btn-ghost btn-sm" title="Review meeting" onClick={() => nav(`/review/${r.id}`)}><CalendarClock /></button>}
                        <button className="btn btn-ghost btn-sm" title="See their growth page" onClick={() => nav(`/growth?userId=${r.id}`)}><Eye /></button>
                      </div>
                    </div>
                  </td>
                  <td className="num small"><span className="pos">{t.top}</span> / <span className="neg">{t.low}</span></td>
                  {cols.map(([k, , fmt]) => {
                    const rk = ranks[r.id]?.[k];
                    return <td key={k} className={`num ${shade(rk?.pctile)}`} title={rk?.rank ? `#${rk.rank} of ${rk.of}` : 'No figure'}>{fmt(r[k])}</td>;
                  })}
                </tr>);
            })}
          </tbody>
        </table>
      </div></div>
    </>
  );
}
