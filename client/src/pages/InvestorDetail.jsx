// Investor 360: everything known about one client, built up over every NJ report, call and quarterly review.
import { CalendarCheck, FileText, LifeBuoy, ListChecks, PhoneCall } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, LineChart } from '../components/ui/Charts';
import { Dot, Empty, Status, Tabs, Tier } from '../components/ui/bits';
import LogActivity from '../components/domain/LogActivity';
import TaskModal from '../components/domain/TaskModal';
import TicketModal from '../components/domain/TicketModal';
import CloseAction from '../components/domain/CloseAction';
import { isAlert, words } from '../components/domain/actionWords';
import ProfileForm from '../components/domain/ProfileForm';
import Holdings from '../components/domain/Holdings';
import Brief from '../components/domain/Brief';
import NjProfile from '../components/domain/NjProfile';
import ClientSips from '../components/domain/ClientSips';
import WhatsApp from '../components/ui/WhatsApp';
import { DRAFTS } from '../lib/messages';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { ago, dueIn, fc, fdate, fdt, label, MODES, num, pct } from '../lib/formatters';
import { EVENTS, oppType } from '../lib/labels';

export default function InvestorDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { can } = useAuth();
  const [tab, setTab] = useState('overview');
  const [modal, setModal] = useState(null);
  const { data, loading, reload, error } = useApi(() => api.get(`/api/investors/${id}`), [id]);
  if (error) return <AppShell title="Investor"><div className="notice red">{error.message}</div></AppShell>;
  if (loading || !data) return <AppShell title="Investor"><Spinner /></AppShell>;
  const i = data.investor;
  const open = data.opportunities.filter((o) => ['open', 'in_progress'].includes(o.status));
  const hist = data.history;

  return (
    <AppShell title={i.name} subtitle={`${i.household} · ${i.rm_name || 'House account'} · NJ client since ${fdate(i.nj_start_date)}${i.in_latest_feed ? '' : ' · not in latest NJ report'}`}
      actions={<>
        {can('sales.work') && <button className="btn btn-gold btn-sm" onClick={() => nav(`/reviews/new/${id}`)}><CalendarCheck />Record review</button>}
        {can('sales.work') && <button className="btn btn-ghost btn-sm" onClick={() => setModal({ k: 'log' })}><PhoneCall />Log call</button>}
        <button className="btn btn-ghost btn-sm" onClick={() => nav(`/clients/${id}/card`)}><FileText />Wealth card</button>
        {can('sales.work') && <WhatsApp small={false} mobile={i.mobile} text={DRAFTS.general(i)} />}
      </>}>
      <div className="cards">
        <KPICard label="AUM" value={fc(i.total_aum)} sub={`MF ${fc(i.mf_aum)} · equity ${pct(i.equity_pct, 0)}`} variant="gold" />
        <KPICard label="Live SIP" value={fc(i.live_sip)} sub={`Top-up ${fc(i.topup_sip)} · ELSS ${fc(i.elss_sip)}`} variant="grn" />
        <KPICard label="XIRR" value={pct(i.xirr, 1)} sub={`as of ${fdate(i.xirr_as_on)}`} variant={i.xirr !== null && i.xirr < 8 ? 'red' : ''} />
        <KPICard label="Invested" value={fc(i.net_investment)} sub={`Net sales FY ${fc(i.net_sales_fy)}`} />
        <KPICard label="Unrealised gain" value={fc(i.mf_aum - i.total_investment)} sub={`on ${fc(i.total_investment)} invested`} variant="amb" />
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Tier t={i.tier} />
        {(i.tags || []).map((t) => <span key={t} className="tag">{t}</span>)}
        <span className="small muted">Last contact {ago(i.last_contacted_at)} · last review {i.last_review_at ? fdate(i.last_review_at) : 'never'}</span>
        <span style={{ marginLeft: 'auto' }} />
        <button className="btn btn-ghost btn-xs" onClick={() => setModal({ k: 'task' })}><ListChecks />New task</button>
        {can('tickets.raise') && <button className="btn btn-ghost btn-xs" onClick={() => setModal({ k: 'ticket' })}><LifeBuoy />Raise ticket</button>}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[['overview', 'Overview'], ['wealth', `Wealth · ${data.holdings.filter((h) => h.status === 'active').length}`], ['sips', 'SIPs'], ['actions', `Actions · ${open.length}`], ['interactions', `Interactions · ${data.activities.length}`],
        ['reviews', `Reviews · ${data.reviews.length}`], ['service', `Tasks & requests · ${data.tasks.length + data.tickets.length}`], ['profile', 'Profile']]} />
      <div style={{ marginTop: 12 }}>
        {tab === 'overview' && can('sales.work') && <Brief data={data} />}
        {tab === 'wealth' && <Holdings investor={i} holdings={data.holdings} onChanged={reload} />}
        {tab === 'sips' && <ClientSips investor={i} />}
        {tab === 'overview' && (
          <div className="g21">
            <div className="stack">
              {hist.length < 2 ? <div className="panel"><div className="panel-t">AUM and SIP trend</div><div className="small muted">Builds up as each new NJ report is uploaded — one report loaded so far.</div></div> : (
                <ChartCard title="AUM and SIP across NJ reports" height={220}>
                  <LineChart labels={hist.map((h) => fdate(h.as_on_date))} series={[{ label: 'AUM (₹ L)', data: hist.map((h) => h.total_aum / 1e5) }, { label: 'SIP (₹ K)', data: hist.map((h) => h.live_sip / 1e3) }]}
                    format={(v) => `₹${Number(v).toFixed(1)} L`} rightFormat={(v) => `₹${Number(v).toFixed(1)} K`} />
                </ChartCard>
              )}
              <div className="panel">
                <div className="panel-t">Changes seen in NJ reports</div>
                {data.events.length === 0 ? <Empty>No changes yet — they appear when a new NJ report shows a difference.</Empty> : (
                  <ul className="items">{data.events.map((e, k) => (
                    <li key={k}><span className={EVENTS[e.event_type]?.[1]} style={{ minWidth: 130 }}>{EVENTS[e.event_type]?.[0] || label(e.event_type)}</span>
                      <div className="grow small muted">{fdate(e.as_on_date)}</div><span className="num">{e.amount ? fc(e.amount) : ''}</span></li>))}</ul>
                )}
              </div>
            </div>
            <div className="stack">
              <NjProfile i={i} />
              <div className="panel">
                <div className="panel-t" style={{ display: 'flex' }}>Family · {data.household.length}<span className="link" style={{ marginLeft: 'auto', fontSize: 11 }} onClick={() => nav(`/households/${i.household_id}`)}>Family view →</span></div>
                <ul className="items">{data.household.map((m) => (
                  <li key={m.id} className={m.id === i.id ? '' : 'click'} onClick={() => m.id !== i.id && nav(`/clients/${m.id}`)}>
                    <div className="grow"><div className="t">{m.name} <Tier t={m.tier} /></div><div className="s">SIP {fc(m.live_sip)}</div></div><span className="num">{fc(m.total_aum)}</span></li>))}</ul>
              </div>
              <div className="panel">
                <div className="panel-t">Other products (from reviews)</div>
                <div className="chips" style={{ marginTop: 6 }}>{data.products.map((p) => (
                  <span key={p.code} className={`tag ${p.holds ? 'has' : p.interested ? 'want' : ''}`} title={p.as_of ? `as of ${fdate(p.as_of)}` : 'Not asked yet'}>
                    {p.holds ? '✓ ' : p.interested ? '★ ' : p.holds === false ? '✗ ' : '? '}{p.name}</span>))}</div>
                <div className="small muted" style={{ marginTop: 6 }}>✓ holds · ★ interested · ✗ doesn't have · ? not asked yet</div>
              </div>
            </div>
          </div>
        )}
        {tab === 'actions' && (
          <DataTable rows={data.opportunities} empty="No actions yet."
            cols={[
              { key: 'priority', label: '', render: (o) => <Dot p={o.priority} /> },
              { key: 'type', label: 'Action', render: (o) => <><div>{oppType(o.type)}</div><div className="small muted">{o.title}</div></> },
              { key: 'potential_value', label: 'Potential', align: 'r', render: (o) => fc(o.potential_value) },
              { key: 'status', label: 'Status', render: (o) => <Status s={o.status} /> },
              { key: 'due_date', label: 'Due / closed', render: (o) => (['open', 'in_progress'].includes(o.status) ? <span className={dueIn(o.due_date).tone}>{dueIn(o.due_date).text}</span> : <span className="small">{fdate(o.closed_at)} {o.closed_reason}</span>) },
              { key: 'x', label: '', render: (o) => (['open', 'in_progress'].includes(o.status) && can('sales.work') ? (
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="btn btn-ghost btn-xs" onClick={() => setModal({ k: 'log', opp: o })}>Log</button>
                  <button className="btn btn-green btn-xs" onClick={() => setModal({ k: 'converted', opp: { ...o, investor: i.name } })}>{words(o, 'converted').button}</button>
                  {isAlert(o) ? <button className="btn btn-ghost btn-xs" onClick={() => setModal({ k: 'dismissed', opp: { ...o, investor: i.name } })}>{words(o, 'dismissed').button}</button>
                    : <button className="btn btn-ghost btn-xs" onClick={() => setModal({ k: 'lost', opp: { ...o, investor: i.name } })}>Lost</button>}
                </div>) : null) },
            ]} />
        )}
        {tab === 'interactions' && (
          <div className="panel">{data.activities.length === 0 ? <Empty>No interactions logged yet.</Empty> : (
            <ul className="timeline">{data.activities.map((a) => (
              <li key={a.id}><b>{a.subject}</b> <span className="small muted">· {label(a.type)}{a.outcome ? ` · ${label(a.outcome)}` : ''}{a.amount_committed ? ` · ${fc(a.amount_committed)} committed` : ''}</span>
                {a.notes && <div style={{ whiteSpace: 'pre-wrap', margin: '3px 0' }}>{a.notes}</div>}<div className="small muted">{a.by} · {fdt(a.occurred_at)}</div></li>))}</ul>)}
          </div>
        )}
        {tab === 'reviews' && (
          <DataTable rows={data.reviews} onRowClick={(r) => nav(`/reviews/${r.id}`)} empty="No quarterly review yet. Meet the client and record it — the history builds here for whoever handles them next."
            cols={[
              { key: 'quarter', label: 'Quarter' }, { key: 'meeting_date', label: 'Met on', render: (r) => fdate(r.meeting_date) },
              { key: 'mode', label: 'How', render: (r) => MODES[r.mode] }, { key: 'rm_name', label: 'By' },
              { key: 'satisfaction', label: 'Satisfaction', render: (r) => (r.satisfaction ? '★'.repeat(r.satisfaction) : '—') },
              { key: 'answers', label: 'Discussed', render: (r) => <span className="small">{String(r.answers?.discussion || '').slice(0, 90)}</span> },
              { key: 'verification', label: 'Check', render: (r) => <Status s={r.verification} /> },
              { key: 'via', label: '', render: (r) => (r.via_family ? <span className="small muted">via {r.primary_investor}</span> : null) },
            ]} />
        )}
        {tab === 'service' && (
          <div className="g2">
            <DataTable title="Tasks" rows={data.tasks} empty="No tasks."
              cols={[{ key: 'title', label: 'Task' }, { key: 'assignee', label: 'Owner' }, { key: 'status', label: 'Status', render: (t) => <Status s={t.status} /> }, { key: 'due_at', label: 'Due', render: (t) => fdate(t.due_at) }]} />
            <DataTable title="Tickets" rows={data.tickets} onRowClick={(t) => nav(`/requests/${t.id}`)} empty="No tickets."
              cols={[{ key: 'number', label: '#' }, { key: 'subject', label: 'Request', render: (t) => <><div>{t.subject}</div><div className="small muted">{t.category}</div></> }, { key: 'status', label: 'Status', render: (t) => <Status s={t.status} /> }]} />
          </div>
        )}
        {tab === 'profile' && (can('investors.edit') ? <ProfileForm inv={i} onSaved={reload} /> : <div className="notice">You can view but not edit client profiles.</div>)}
      </div>
      {modal?.k === 'log' && <LogActivity investor={i} opportunity={modal.opp} onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.k === 'task' && <TaskModal investor={i} onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.k === 'ticket' && <TicketModal investor={i} onClose={() => setModal(null)} onSaved={reload} />}
      {['converted', 'lost', 'dismissed'].includes(modal?.k) && <CloseAction opp={modal.opp} status={modal.k} onClose={() => setModal(null)} onSaved={reload} />}
    </AppShell>
  );
}
