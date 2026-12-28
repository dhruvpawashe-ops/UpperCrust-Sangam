// Tickets: work the ones sent to you, follow the ones you raised. Every ticket has an owner and an SLA.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, BarChart, DonutChart, PALETTE } from '../components/ui/Charts';
import { Hourglass, Inbox, Layers, Send } from 'lucide-react';
import { Pri, Seg, Select, Status, Tabs } from '../components/ui/bits';
import TicketModal from '../components/domain/TicketModal';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { ago, dueIn, label, num } from '../lib/formatters';
import { TICKET_ACTIVE } from '../lib/labels';

export default function Tickets() {
  const nav = useNavigate();
  const { can } = useAuth();
  const [f, set] = useFilters({ view: 'active', box: 'mine' });
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(false);
  const query = { ...f, box: undefined, mine: f.box === 'mine' || undefined, raisedByMe: f.box === 'raised' || undefined, waitingOnMe: f.box === 'waiting' || undefined };
  const { data, reload } = useApi(() => api.get('/api/tickets', query), [JSON.stringify(f)]);
  const cats = useApi(() => api.get('/api/tickets/categories'), []);
  const all = data || [];
  const rows = q ? all.filter((t) => `${t.number} ${t.subject} ${t.investor || ''}`.toLowerCase().includes(q.toLowerCase())) : all;
  const count = (key) => Object.entries(all.reduce((m, t) => ({ ...m, [t[key]]: (m[t[key]] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const byStatus = count('status'); const byCat = count('category').slice(0, 10);
  const breached = all.filter((t) => t.sla_breached || t.overdue).length;

  return (
    <AppShell title="Tickets" subtitle="Raise a ticket to operations or any colleague"
      actions={can('tickets.raise') && <button className="btn btn-gold btn-sm" onClick={() => setModal(true)}>+ Raise ticket</button>}>
      <Tabs sub value={f.box} onChange={(v) => set({ box: v })} tabs={[['mine', 'For me', Inbox], ['waiting', 'Waiting on me', Hourglass], ['raised', 'Raised by me', Send], ['all', 'Everything I can see', Layers]]} />
      <div className="toolbar" style={{ marginTop: 12 }}>
        <Seg options={[['active', 'Active'], ['closed', 'Closed'], ['all', 'All']]} value={f.view} onChange={(v) => set({ view: v, status: undefined })} />

        <Select value={f.categoryId} onChange={(v) => set({ categoryId: v })} blank="All types" options={(cats.data || []).map((c) => [String(c.id), c.name])} />
        <input type="search" placeholder="Search number, subject, client…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} />
        {f.status && <span className="tag want">{label(f.status)} <span className="link" onClick={() => set({ status: undefined })}>✕</span></span>}
      </div>
      {!data ? <Spinner /> : (<>
        <div className="cards c4">
          <KPICard label="In this view" value={num(all.length)} variant="gold" onClick={() => set({ breached: undefined, status: undefined })} active={!f.breached && !f.status} />
          <KPICard label="Past SLA" value={num(breached)} variant="red" onClick={() => set({ breached: f.breached ? undefined : 'true' })} active={!!f.breached} />
          <KPICard label="Unassigned" value={num(all.filter((t) => !t.assignee && TICKET_ACTIVE.includes(t.status)).length)} variant="amb" />
          <KPICard label="Waiting on client / RM / AMC" value={num(all.filter((t) => ['pending_client', 'pending_rm', 'pending_amc'].includes(t.status)).length)} sub="Clock paused for client and RM" />
        </div>
        {all.length > 0 && (
          <div className="g12" style={{ marginBottom: 14 }}>
            <ChartCard title="By status · click to filter" height={200}>
              <DonutChart labels={byStatus.map(([s]) => label(s))} values={byStatus.map(([, n]) => n)} format={num} onPick={(i) => set({ status: byStatus[i][0] })} />
            </ChartCard>
            <ChartCard title="By type · click to filter" height={200}>
              <BarChart horizontal labels={byCat.map(([c]) => c)} values={byCat.map(([, n]) => n)} format={num} colors={byCat.map((_, i) => PALETTE[i % PALETTE.length])}
                onPick={(i) => { const c = (cats.data || []).find((x) => x.name === byCat[i][0]); if (c) set({ categoryId: String(c.id) }); }} />
            </ChartCard>
          </div>
        )}
        <DataTable rows={rows} onRowClick={(t) => nav(`/requests/${t.id}`)} empty={f.box === 'mine' ? 'Nothing waiting for you.' : f.box === 'waiting' ? 'Operations aren’t waiting on you for anything.' : 'No tickets here.'}
          cols={[
            { key: 'number', label: '#', sort: true, render: (t) => <b>{t.number}</b> },
            { key: 'subject', label: 'Request', render: (t) => <><div>{t.subject}</div><div className="small muted">{t.category}</div></> },
            { key: 'raised_by_name', label: 'From', render: (t) => <>{t.raised_by_name}<div className="small muted">{t.investor || ''}</div></> },
            { key: 'priority', label: 'Priority', render: (t) => <Pri p={t.priority} /> },
            { key: 'status', label: 'Status', render: (t) => <Status s={t.status} /> },
            { key: 'assignee', label: 'With', render: (t) => t.assignee || <span className="amb">Unassigned</span> },
            { key: 'due_at', label: 'SLA', sort: true, render: (t) => (TICKET_ACTIVE.includes(t.status) ? <span className={t.sla_breached ? 'neg' : dueIn(t.due_at).tone}>{t.sla_breached ? 'Breached' : dueIn(t.due_at).text}</span> : <span className="small muted">{ago(t.resolved_at)}</span>) },
          ]} />
      </>)}
      {modal && <TicketModal onClose={() => setModal(false)} onSaved={(t) => nav(`/requests/${t.id}`)} />}
    </AppShell>
  );
}
