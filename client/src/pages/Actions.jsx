// Action centre: every system-generated and manual action, filterable by clicking the chart or KPIs.
import { useState } from 'react';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable, { Pager } from '../components/ui/DataTable';
import { ChartCard, BarChart, FADED, PALETTE } from '../components/ui/Charts';
import { Dot, Select, Tier } from '../components/ui/bits';
import InvestorDrawer from '../components/domain/InvestorDrawer';
import LogActivity from '../components/domain/LogActivity';
import { isAlert, words } from '../components/domain/actionWords';
import CloseAction from '../components/domain/CloseAction';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { dueIn, fc, num } from '../lib/formatters';
import { oppType } from '../lib/labels';

const sum = (d, kind) => d.byType.filter((t) => t.kind === kind).reduce((s, t) => s + t.n, 0);

export default function Actions() {
  const { isManager, salesPeople } = useAuth();
  const [f, set] = useFilters({ page: '1' });
  const [drawer, setDrawer] = useState(null);
  const [modal, setModal] = useState(null);
  const { data, loading, reload } = useApi(() => api.get('/api/opportunities', { ...f, pageSize: 50 }), [JSON.stringify(f)]);
  const active = (k, v) => f[k] === v;

  return (
    <AppShell title="Action centre" subtitle="What to do next for every client — generated from the NJ report, reviews and alerts">
      {!data ? <Spinner /> : (<>
        <div className="cards">
          <KPICard label="Open actions" value={num(data.total)} sub={fc(data.value)} variant="gold" onClick={() => set({ kind: undefined, overdue: undefined, untouched: undefined, priority: undefined, type: undefined })} active={!f.kind && !f.overdue && !f.untouched && !f.type && !f.priority} />
          <KPICard label="Sales" value={num(sum(data, 'sales'))} sub="SIP, top-ups, ELSS, cross-sell" onClick={() => set({ kind: active('kind', 'sales') ? undefined : 'sales' })} active={active('kind', 'sales')} />
          <KPICard label="Alerts" value={num(sum(data, 'alert'))} sub="SIP stopped, redemptions" variant="red" onClick={() => set({ kind: active('kind', 'alert') ? undefined : 'alert' })} active={active('kind', 'alert')} />
          <KPICard label="Overdue" value={num(data.overdue)} sub="Past due date" variant="amb" onClick={() => set({ overdue: f.overdue ? undefined : 'true' })} active={!!f.overdue} />
          <KPICard label="Untouched" value={num(data.untouched)} sub="No one has called yet" onClick={() => set({ untouched: f.untouched ? undefined : 'true' })} active={!!f.untouched} />
        </div>
        <ChartCard title="Open actions by type — click a bar to filter, click again to clear" height={Math.max(160, data.byType.length * 26)}>
          <BarChart horizontal labels={data.byType.map((t) => oppType(t.type))} format={num}
            datasets={[{ label: 'Actions', data: data.byType.map((t) => t.n), backgroundColor: data.byType.map((t, i) => (f.type && f.type !== t.type ? FADED : PALETTE[i % PALETTE.length])) }]}
            onPick={(i) => set({ type: f.type === data.byType[i].type ? undefined : data.byType[i].type })} />
        </ChartCard>
        <div className="toolbar">
          <Select value={f.priority} onChange={(v) => set({ priority: v })} blank="Any priority" options={[['1', 'Priority 1 — urgent'], ['2', 'Priority 2'], ['3', 'Priority 3']]} />
          {isManager() && <Select value={f.ownerId} onChange={(v) => set({ ownerId: v })} blank="All RMs" options={salesPeople.map((u) => [u.id, u.full_name])} />}
          <Select value={f.status} onChange={(v) => set({ status: v })} options={[['open', 'Open'], ['closed', 'Closed']]} />
          {f.type && <span className="tag want">{oppType(f.type)} <span className="link" style={{ marginLeft: 6 }} onClick={() => set({ type: undefined })}>✕</span></span>}
          {loading && <span className="small muted">Loading…</span>}
        </div>
        <DataTable rows={data.rows} onRowClick={(r) => setDrawer(r.investor_id)} empty="No actions match these filters."
          cols={[
            { key: 'priority', label: '', render: (r) => <Dot p={r.priority} />, width: 18 },
            { key: 'investor', label: 'Investor', sort: true, render: (r) => <><b>{r.investor}</b> <Tier t={r.tier} /><div className="small muted">{r.owner || 'House account'}</div></> },
            { key: 'type', label: 'Action', render: (r) => <><div>{r.title}</div><div className="small muted">{oppType(r.type)}{r.detail ? ` · ${r.detail.slice(0, 90)}` : ''}</div></> },
            { key: 'potential_value', label: 'Potential', align: 'r', sort: true, render: (r) => fc(r.potential_value) },
            { key: 'total_aum', label: 'AUM', align: 'r', sort: true, render: (r) => fc(r.total_aum) },
            { key: 'due_date', label: 'Due', sort: true, render: (r) => (r.status === 'open' || r.status === 'in_progress' ? <span className={dueIn(r.due_date).tone}>{dueIn(r.due_date).text}</span> : r.closed_reason || r.status) },
            { key: 'x', label: '', render: (r) => (['open', 'in_progress'].includes(r.status) ? (
              <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                <button className="btn btn-ghost btn-xs" onClick={() => setModal({ kind: 'log', opp: r })}>Log</button>
                <button className="btn btn-green btn-xs" onClick={() => setModal({ kind: 'converted', opp: r })}>{words(r, 'converted').button}</button>
                {isAlert(r) ? <button className="btn btn-ghost btn-xs" onClick={() => setModal({ kind: 'dismissed', opp: r })}>{words(r, 'dismissed').button}</button>
                  : <>
                    <button className="btn btn-ghost btn-xs" onClick={() => setModal({ kind: 'lost', opp: r })}>Lost</button>
                    <button className="btn btn-ghost btn-xs" title="Not relevant" onClick={() => setModal({ kind: 'dismissed', opp: r })}>✕</button>
                  </>}
              </div>) : null) },
          ]}
          footer={<Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: String(p) }, { keepPage: true })} />} />
      </>)}
      {drawer && <InvestorDrawer id={drawer} onClose={() => setDrawer(null)} onChanged={reload} />}
      {modal?.kind === 'log' && <LogActivity investor={{ id: modal.opp.investor_id, name: modal.opp.investor }} opportunity={modal.opp} onClose={() => setModal(null)} onSaved={reload} />}
      {modal && modal.kind !== 'log' && <CloseAction opp={modal.opp} status={modal.kind} onClose={() => setModal(null)} onSaved={reload} />}
    </AppShell>
  );
}
