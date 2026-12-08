// Quick view of one salesperson: book, discipline, period performance and trend. Opened from any chart or table row.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Drawer } from '../ui/Overlay';
import Spinner from '../ui/Spinner';
import { ChartCard, LineChart } from '../ui/Charts';
import { Progress, Seg } from '../ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { ago, cr, fc, fdate, num, roleName } from '../../lib/formatters';
import { HORIZONS } from '../../lib/labels';

export default function RmDrawer({ rm, onClose }) {
  const nav = useNavigate();
  const [horizon, setHorizon] = useState('this_month');
  const { data, loading } = useApi(() => api.get('/api/performance', { userId: rm.id, horizon }), [rm.id, horizon]);
  return (
    <Drawer title={rm.full_name} sub={`${roleName(rm.role)}${rm.branch ? ` · ${rm.branch}` : ''}`} onClose={onClose}
      actions={<button className="btn btn-gold btn-sm" onClick={() => nav(`/clients?ownerId=${rm.id}`)}>Open book</button>}>
      {rm.aum !== undefined && (
        <div className="cards c4" style={{ marginBottom: 12 }}>
          <div className="kc gold"><div className="kc-lbl">AUM</div><div className="kc-val">{fc(rm.aum)}</div><div className="kc-sub">{num(rm.investors)} clients</div></div>
          <div className="kc grn"><div className="kc-lbl">Live SIP</div><div className="kc-val">{fc(rm.sip)}</div></div>
          <div className="kc"><div className="kc-lbl">Net sales FY</div><div className="kc-val">{fc(rm.net_sales_fy)}</div></div>
          <div className="kc amb"><div className="kc-lbl">Open actions</div><div className="kc-val">{num(rm.opp_open)}</div><div className="kc-sub">{num(rm.opp_overdue)} overdue</div></div>
        </div>
      )}
      {rm.q_clients !== undefined && (
        <div className="panel">
          <div className="panel-t">Discipline</div>
          <div className="small muted" style={{ margin: '6px 0 2px' }}>Quarterly reviews — {rm.q_met} of {rm.q_clients} clients met</div>
          <Progress value={rm.q_coverage} />
          <div className="small muted" style={{ margin: '8px 0 2px' }}>Discipline score (reviews, follow-ups, response)</div>
          <Progress value={rm.discipline} />
          <dl className="kv" style={{ marginTop: 10 }}>
            <dt>Interactions (30d)</dt><dd>{num(rm.activities_30d)} · {num(rm.meetings_30d)} meetings</dd>
            <dt>Converted (30d)</dt><dd>{num(rm.converted_30d)} actions</dd>
            <dt>Overdue tasks</dt><dd className={rm.tasks_overdue ? 'neg' : ''}>{num(rm.tasks_overdue)}</dd>
            <dt>Open leads</dt><dd>{num(rm.leads_open)}</dd>
            <dt>Last activity</dt><dd>{ago(rm.last_activity)}</dd>
          </dl>
        </div>
      )}
      <div style={{ margin: '4px 0 10px' }}><Seg options={HORIZONS} value={horizon} onChange={setHorizon} /></div>
      {loading || !data ? <Spinner /> : (<>
        <div className="small muted" style={{ marginBottom: 8 }}>{data.period.label}: {fdate(data.period.from)} – {fdate(data.period.to)}</div>
        <div className="tbl"><div className="tbl-inner"><table>
          <thead><tr><th>Measure</th><th style={{ textAlign: 'right' }}>Value</th><th style={{ textAlign: 'right' }}>Previous</th><th style={{ textAlign: 'right' }}>Team avg</th><th style={{ textAlign: 'right' }}>Rank</th></tr></thead>
          <tbody>{data.metrics.map((m) => (
            <tr key={m.metric}><td className="td-title"><div className="td-v">{m.label}</div></td>
              <td className="num-cell" data-label="Value" style={{ textAlign: 'right' }}><div className="td-v">{m.value === null ? '—' : m.money ? fc(m.value) : num(m.value)}</div></td>
              <td className="num-cell muted" data-label="Previous" style={{ textAlign: 'right' }}><div className="td-v">{m.previous === null ? '—' : m.money ? fc(m.previous) : num(m.previous)}</div></td>
              <td className="num-cell muted" data-label="Team avg" style={{ textAlign: 'right' }}><div className="td-v">{m.teamAvg === null ? '—' : m.money ? fc(m.teamAvg) : num(m.teamAvg)}</div></td>
              <td className="num-cell" data-label="Rank" style={{ textAlign: 'right' }}><div className="td-v">{m.rank ? `#${m.rank}/${m.of}` : '—'}</div></td></tr>))}</tbody>
        </table></div></div>
        {data.trend.length > 0 && (
          <ChartCard title="Book across NJ reports" height={180}>
            <LineChart labels={data.trend.map((t) => fdate(t.as_on_date))} series={[{ label: 'AUM (₹ Cr)', data: data.trend.map((t) => cr(t.aum)) }, { label: 'SIP (₹ L)', data: data.trend.map((t) => t.sip / 1e5) }]}
              format={(v) => `₹${Number(v).toFixed(0)} Cr`} rightFormat={(v) => `₹${Number(v).toFixed(1)} L`} />
          </ChartCard>
        )}
      </>)}
    </Drawer>
  );
}
