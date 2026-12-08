// Quick view of an investor without leaving the list: book, trend, open actions, cross-sell and one-click logging.
import { CalendarCheck, LifeBuoy, ListChecks, PhoneCall } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Drawer } from '../ui/Overlay';
import Spinner from '../ui/Spinner';
import { ChartCard, LineChart } from '../ui/Charts';
import { Dot, Tier } from '../ui/bits';
import LogActivity from './LogActivity';
import TaskModal from './TaskModal';
import TicketModal from './TicketModal';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/useApi';
import { ago, cr, fc, fdate, num, pct } from '../../lib/formatters';
import { oppType } from '../../lib/labels';

export default function InvestorDrawer({ id, onClose, onChanged }) {
  const nav = useNavigate();
  const { can } = useAuth();
  const [modal, setModal] = useState(null);
  const { data, loading, reload } = useApi(() => api.get(`/api/investors/${id}`), [id]);
  const done = () => { reload(); onChanged?.(); };
  if (loading || !data) return <Drawer title="Loading…" onClose={onClose}><Spinner /></Drawer>;
  const i = data.investor;
  const open = data.opportunities.filter((o) => ['open', 'in_progress'].includes(o.status));
  return (
    <Drawer title={i.name} sub={`${i.household} · ${i.rm_name || 'House account'} · with NJ ${num(i.nj_age_years)} yrs`} onClose={onClose}
      actions={<button className="btn btn-gold btn-sm" onClick={() => nav(`/clients/${id}`)}>Full profile</button>}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <Tier t={i.tier} />
        {can('sales.work') && <button className="btn btn-ghost btn-xs" onClick={() => setModal('log')}><PhoneCall />Log call</button>}
        {can('sales.work') && <button className="btn btn-ghost btn-xs" onClick={() => nav(`/reviews/new/${id}`)}><CalendarCheck />Record review</button>}
        <button className="btn btn-ghost btn-xs" onClick={() => setModal('task')}><ListChecks />Task</button>
        {can('tickets.raise') && <button className="btn btn-ghost btn-xs" onClick={() => setModal('ticket')}><LifeBuoy />Raise ticket</button>}
      </div>
      <div className="cards c4" style={{ marginBottom: 12 }}>
        <div className="kc gold"><div className="kc-lbl">AUM</div><div className="kc-val">{fc(i.total_aum)}</div><div className="kc-sub">Equity {pct(i.equity_pct, 0)}</div></div>
        <div className="kc grn"><div className="kc-lbl">Live SIP</div><div className="kc-val">{fc(i.live_sip)}</div></div>
        <div className="kc"><div className="kc-lbl">XIRR</div><div className="kc-val">{pct(i.xirr, 1)}</div><div className="kc-sub">Net sales FY {fc(i.net_sales_fy)}</div></div>
        <div className="kc amb"><div className="kc-lbl">Gain</div><div className="kc-val">{fc(i.mf_aum - i.total_investment)}</div><div className="kc-sub">on {fc(i.total_investment)}</div></div>
      </div>
      {data.history.length > 1 && (
        <ChartCard title="AUM across NJ reports" height={150}>
          <LineChart labels={data.history.map((h) => fdate(h.as_on_date))} series={[{ label: 'AUM', data: data.history.map((h) => cr(h.total_aum)) }]} format={(v) => `₹${Number(v).toFixed(2)} Cr`} />
        </ChartCard>
      )}
      <div className="panel">
        <div className="panel-t">Open actions · {open.length}</div>
        {open.length === 0 ? <div className="small muted">None.</div> : <ul className="items">{open.map((o) => (
          <li key={o.id}><Dot p={o.priority} /><div className="grow"><div className="t">{oppType(o.type)}</div><div className="s">{o.title}</div></div><span className="num">{fc(o.potential_value)}</span></li>))}</ul>}
      </div>
      <div className="panel">
        <div className="panel-t">Other products</div>
        <div className="chips" style={{ marginTop: 6 }}>{data.products.map((p) => (
          <span key={p.code} className={`tag ${p.holds ? 'has' : p.interested ? 'want' : ''}`} title={p.as_of ? `as of ${fdate(p.as_of)}` : 'Not asked yet'}>
            {p.holds ? '✓ ' : p.interested ? '★ ' : p.holds === false ? '✗ ' : '? '}{p.name}</span>))}</div>
      </div>
      <div className="panel">
        <div className="panel-t">Recent interactions</div>
        <div className="panel-sub">Last contacted {ago(i.last_contacted_at)} · last review {i.last_review_at ? fdate(i.last_review_at) : 'never'}</div>
        <ul className="timeline">{data.activities.slice(0, 5).map((a) => (
          <li key={a.id}><b>{a.subject}</b><div className="small muted">{a.type} · {a.outcome || ''} · {a.by} · {ago(a.occurred_at)}</div></li>))}</ul>
      </div>
      {modal === 'log' && <LogActivity investor={i} onClose={() => setModal(null)} onSaved={done} />}
      {modal === 'task' && <TaskModal investor={i} onClose={() => setModal(null)} onSaved={done} />}
      {modal === 'ticket' && <TicketModal investor={i} onClose={() => setModal(null)} onSaved={done} />}
    </Drawer>
  );
}
