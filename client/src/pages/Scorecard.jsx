// Team scorecard: every RM side by side. Charts and rows open the RM quick view.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, BarChart, GOLD, GREEN, RED } from '../components/ui/Charts';
import { Progress, Tabs } from '../components/ui/bits';
import RmDrawer from '../components/domain/RmDrawer';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { ago, cr, fc, num, pct, roleName } from '../lib/formatters';

export default function Scorecard() {
  const nav = useNavigate();
  const [rm, setRm] = useState(null);
  const [tab, setTab] = useState('book');
  const { data } = useApi(() => Promise.all([api.get('/api/analytics/leaderboard'), api.get('/api/analytics/concentration')]), []);
  if (!data) return <AppShell title="Team scorecard"><Spinner /></AppShell>;
  const [lb, conc] = data;
  const rows = lb.rows.filter((r) => ['rm', 'branch_manager'].includes(r.role) && r.investors > 0);
  const byAum = [...rows].sort((a, b) => b.aum - a.aum);
  const byDisc = [...rows].sort((a, b) => b.discipline - a.discipline);

  const bookCols = [
    { key: 'full_name', label: 'RM', sort: true, render: (r) => <><b>{r.full_name}</b><div className="small muted">{roleName(r.role)} · {r.branch}</div></> },
    { key: 'investors', label: 'Clients', align: 'r', sort: true, render: (r) => num(r.investors) },
    { key: 'aum', label: 'AUM', align: 'r', sort: true, render: (r) => fc(r.aum) },
    { key: 'sip', label: 'SIP', align: 'r', sort: true, render: (r) => fc(r.sip) },
    { key: 'net_sales_fy', label: 'Net sales FY', align: 'r', sort: true, render: (r) => <span className={r.net_sales_fy < 0 ? 'neg' : ''}>{fc(r.net_sales_fy)}</span> },
    { key: 'gap', label: 'Goal gap', align: 'r', sort: true, render: (r) => fc(r.gap) },
    { key: 'key_clients', label: 'Key clients', align: 'r', sort: true, render: (r) => `${num(r.key_reviewed)}/${num(r.key_clients)}` },
  ];
  const discCols = [
    { key: 'full_name', label: 'RM', sort: true },
    { key: 'q_coverage', label: `Reviews ${lb.quarter.code}`, sort: true, render: (r) => <Progress value={r.q_coverage} /> },
    { key: 'activities_30d', label: 'Interactions 30d', align: 'r', sort: true, render: (r) => `${num(r.activities_30d)} (${num(r.meetings_30d)} mtg)` },
    { key: 'opp_open', label: 'Open actions', align: 'r', sort: true, render: (r) => num(r.opp_open) },
    { key: 'opp_overdue', label: 'Overdue', align: 'r', sort: true, render: (r) => <span className={r.opp_overdue ? 'neg' : ''}>{num(r.opp_overdue)}</span> },
    { key: 'opp_untouched', label: 'Untouched', align: 'r', sort: true, render: (r) => num(r.opp_untouched) },
    { key: 'converted_30d', label: 'Converted 30d', align: 'r', sort: true, render: (r) => num(r.converted_30d) },
    { key: 'tasks_overdue', label: 'Tasks late', align: 'r', sort: true, render: (r) => <span className={r.tasks_overdue ? 'neg' : ''}>{num(r.tasks_overdue)}</span> },
    { key: 'last_activity', label: 'Last active', render: (r) => ago(r.last_activity) },
    { key: 'discipline', label: 'Score', align: 'r', sort: true, render: (r) => <b className={r.discipline < 40 ? 'neg' : r.discipline >= 70 ? 'pos' : ''}>{r.discipline}</b> },
  ];

  return (
    <AppShell title="Team scorecard" subtitle={`${rows.length} RMs · ${lb.quarter.label}`}>
      <div className="g2" style={{ marginBottom: 14 }}>
        <ChartCard title="Book size — AUM (₹ Cr) and net sales FY · click an RM" height={Math.max(260, rows.length * 28)}>
          <BarChart horizontal labels={byAum.map((r) => r.full_name)} format={(v) => `₹${Number(v).toFixed(1)} Cr`} onPick={(i) => setRm(byAum[i])}
            datasets={[{ label: 'AUM', data: byAum.map((r) => cr(r.aum)), backgroundColor: GOLD }, { label: 'Net sales FY', data: byAum.map((r) => cr(r.net_sales_fy)), backgroundColor: byAum.map((r) => (r.net_sales_fy < 0 ? RED : GREEN)) }]} />
        </ChartCard>
        <ChartCard title="Discipline score (reviews, follow-ups, response) · click an RM" height={Math.max(260, rows.length * 28)}>
          <BarChart horizontal labels={byDisc.map((r) => r.full_name)} values={byDisc.map((r) => r.discipline)} format={(v) => `${v}`} onPick={(i) => setRm(byDisc[i])}
            colors={byDisc.map((r) => (r.discipline >= 70 ? GREEN : r.discipline < 40 ? RED : GOLD))} />
        </ChartCard>
      </div>
      <Tabs sub value={tab} onChange={setTab} tabs={[['book', 'Book'], ['discipline', 'Discipline'], ['concentration', 'Concentration']]} />
      <div style={{ marginTop: 10 }}>
        {tab === 'book' && <DataTable rows={rows} cols={bookCols} onRowClick={setRm} initialSort={{ key: 'aum', dir: 'desc' }} />}
        {tab === 'discipline' && <DataTable rows={rows} cols={discCols} onRowClick={setRm} initialSort={{ key: 'discipline', dir: 'asc' }} />}
        {tab === 'concentration' && (
          <div className="g2">
            <DataTable title="Top 20 clients" rows={conc.topClients} onRowClick={(r) => nav(`/clients/${r.id}`)}
              cols={[{ key: 'name', label: 'Client', render: (r) => <><b>{r.name}</b><div className="small muted">{r.household}</div></> }, { key: 'total_aum', label: 'AUM', align: 'r', render: (r) => fc(r.total_aum) }, { key: 'pct', label: '% of firm', align: 'r', render: (r) => pct(r.pct) }]} />
            <DataTable title="Top 20 families" rows={conc.topHouseholds} onRowClick={(r) => nav(`/households/${r.id}`)}
              cols={[{ key: 'name', label: 'Family' }, { key: 'members', label: 'Members', align: 'r' }, { key: 'aum', label: 'AUM', align: 'r', render: (r) => fc(r.aum) }, { key: 'sip', label: 'SIP', align: 'r', render: (r) => fc(r.sip) }]} />
          </div>
        )}
      </div>
      {rm && <RmDrawer rm={rm} onClose={() => setRm(null)} />}
    </AppShell>
  );
}
