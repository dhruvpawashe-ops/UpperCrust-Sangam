// Book health for leaders: where growth came from, who left, concentration risk, PMS reach, client age and data quality.
import { useNavigate } from 'react-router-dom';
import { Activity, AlertTriangle, Gem, Hourglass, PieChart, TrendingUp } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import DataTable from '../components/ui/DataTable';
import Spinner from '../components/ui/Spinner';
import { ChartCard, BarChart, GOLD, GREEN, INK, PALETTE, RED } from '../components/ui/Charts';
import { Notice, Tabs } from '../components/ui/bits';
import { ScoreRing } from '../components/growth/HealthScore';
import { C } from '../lib/theme';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fc, fdate, num, pct } from '../lib/formatters';
import Segments from '../components/analysis/Segments';
import IdleMoney from '../components/analysis/IdleMoney';

const crf = (v) => `₹${(Number(v) / 1e7).toFixed(2)} Cr`;
const sum = (rows, k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);

function Growth({ d }) {
  const nav = useNavigate();
  const b = d.bridge;
  if (!b) return <Notice>This needs two NJ reports. Upload the next report and this page will split each RM’s AUM change into new money and market movement, and list clients who left.</Notice>;
  const flows = sum(b.rows, 'flows'); const market = sum(b.rows, 'market');
  return (<>
    <div className="cards c3">
      <KPICard label="AUM change" value={fc(flows + market)} sub={`${fdate(b.from)} → ${fdate(b.to)}`} variant="gold" />
      <KPICard label="New money (net)" value={fc(flows)} sub="change in money invested" variant={flows < 0 ? 'red' : 'grn'} />
      <KPICard label="Market movement" value={fc(market)} sub="rest of the change" />
    </div>
    <ChartCard title="Where each RM’s growth came from" sub="New money vs market movement, ₹ Cr" icon={TrendingUp} height={Math.max(260, b.rows.length * 26)}>
      <BarChart horizontal stacked labels={b.rows.map((r) => r.name)} format={(v) => `₹${Number(v).toFixed(2)} Cr`}
        datasets={[{ label: 'New money', data: b.rows.map((r) => Number(r.flows) / 1e7), backgroundColor: GREEN }, { label: 'Market', data: b.rows.map((r) => Number(r.market) / 1e7), backgroundColor: GOLD }]} />
    </ChartCard>
    <DataTable title="Clients who left" sub={`Had money on ${fdate(b.from)}, zero on ${fdate(b.to)}`} rows={b.churn} onRowClick={(r) => nav(`/clients/${r.id}`)}
      empty="Nobody left between these reports."
      cols={[{ key: 'name', label: 'Client', render: (r) => <b>{r.name}</b> }, { key: 'rm_name', label: 'RM' }, { key: 'was_aum', label: 'Was', align: 'r', sort: true, render: (r) => fc(r.was_aum) }]} />
  </>);
}

function Concentration({ d }) {
  const nav = useNavigate();
  const rows = d.rms.filter((r) => Number(r.aum) > 0);
  return (<>
    <ChartCard title="Top 10 clients’ share of each book" sub="Higher means losing one client hurts more" icon={PieChart} height={Math.max(260, rows.length * 26)}>
      <BarChart horizontal labels={rows.map((r) => r.name)} values={rows.map((r) => Number(r.top10_share.toFixed(1)))} format={(v) => `${v}%`}
        colors={rows.map((r) => (r.top10_share >= 50 ? RED : r.top10_share >= 30 ? GOLD : INK))} />
    </ChartCard>
    <DataTable title="Concentration by RM" rows={rows} onRowClick={(r) => nav(`/growth?userId=${r.id}`)}
      cols={[{ key: 'name', label: 'RM', render: (r) => <><b>{r.name}</b><div className="small muted">{r.branch}</div></> },
        { key: 'aum', label: 'Book', align: 'r', sort: true, render: (r) => fc(r.aum) },
        { key: 'clients', label: 'Clients', align: 'r', sort: true, render: (r) => num(r.clients) },
        { key: 'top10_share', label: 'Top 10 share', align: 'r', sort: true, render: (r) => pct(r.top10_share, 0) },
        { key: 'big_clients', label: `${crf(d.settings.bigClient).replace('.00', '')}+ clients`, align: 'r', sort: true, render: (r) => num(r.big_clients) },
        { key: 'largest_share', label: 'Largest client', align: 'r', sort: true, render: (r) => <>{pct(r.largest_share, 1)}<div className="small muted">{r.largest_name}</div></> }]} />
  </>);
}

function Pms({ d }) {
  const nav = useNavigate();
  const rows = d.rms.filter((r) => r.clients > 0);
  const clients = sum(rows, 'pms_clients'); const all = sum(rows, 'clients');
  return (<>
    <div className="cards c4">
      <KPICard label="Clients with PMS" value={num(clients)} sub={`${pct(all ? (100 * clients) / all : 0, 1)} of active clients`} variant="gold" />
      <KPICard label="PMS AUM" value={fc(sum(rows, 'pms_aum'))} sub="Total AUM minus MF AUM" />
      <KPICard label="PMS prospects" value={num(sum(rows, 'pms_prospects'))} sub={`${fc(d.settings.pmsMinMfAum)}+ in MF, no PMS`} variant="grn" />
      <KPICard label="RMs with a PMS client" value={`${num(rows.filter((r) => r.pms_clients > 0).length)} / ${num(rows.length)}`} />
    </div>
    <ChartCard title="PMS clients and prospects by RM" sub="Have PMS vs could be offered PMS" icon={Gem} height={Math.max(260, rows.length * 26)}>
      <BarChart horizontal stacked labels={rows.map((r) => r.name)} format={num}
        datasets={[{ label: 'Have PMS', data: rows.map((r) => r.pms_clients), backgroundColor: GOLD }, { label: 'Prospects', data: rows.map((r) => r.pms_prospects), backgroundColor: C.accentSoft }]} />
    </ChartCard>
    <DataTable title="PMS reach by RM" rows={rows} onRowClick={(r) => nav(`/growth?tab=lists&list=pms&userId=${r.id}`)}
      cols={[{ key: 'name', label: 'RM', render: (r) => <b>{r.name}</b> }, { key: 'pms_clients', label: 'PMS clients', align: 'r', sort: true },
        { key: 'pms_client_pct', label: '% of clients', align: 'r', sort: true, render: (r) => pct(r.pms_client_pct, 1) },
        { key: 'pms_aum', label: 'PMS AUM', align: 'r', sort: true, render: (r) => fc(r.pms_aum) },
        { key: 'pms_prospects', label: 'Prospects', align: 'r', sort: true }]} />
  </>);
}

function Vintage({ d }) {
  const v = d.vintage;
  return (<>
    <div className="g2">
      <ChartCard title="AUM by years with NJ" sub="₹ Cr — where the book’s money has stayed" icon={Hourglass} height={240}>
        <BarChart labels={v.bands} values={v.firm.map((x) => x.aum / 1e7)} format={(x) => `₹${Number(x).toFixed(1)} Cr`} colors={[INK]} />
      </ChartCard>
      <ChartCard title="Live SIP by years with NJ" sub="₹ per month" icon={Activity} tone="grn" height={240}>
        <BarChart labels={v.bands} values={v.firm.map((x) => x.sip)} format={fc} colors={[GREEN]} />
      </ChartCard>
    </div>
    <ChartCard title="Client age by branch" sub="AUM ₹ Cr, stacked by years with NJ" height={Math.max(180, v.branches.length * 46)}>
      <BarChart horizontal stacked labels={v.branches.map((b) => b.branch)} format={(x) => `₹${Number(x).toFixed(1)} Cr`}
        datasets={v.bands.map((l, k) => ({ label: l, data: v.branches.map((b) => b.aum[k] / 1e7), backgroundColor: PALETTE[k] }))} />
    </ChartCard>
    <DataTable title="Clients by years with NJ" rows={v.bands.map((l, k) => ({ band: l, ...v.firm[k] }))}
      cols={[{ key: 'band', label: 'With NJ for' }, { key: 'n', label: 'Clients', align: 'r', render: (r) => num(r.n) },
        { key: 'aum', label: 'AUM', align: 'r', render: (r) => fc(r.aum) }, { key: 'sip', label: 'Live SIP', align: 'r', render: (r) => fc(r.sip) }]} />
  </>);
}

function Health({ d }) {
  const nav = useNavigate();
  const h = d.health;
  const unmappedClients = sum(h.unmapped, 'clients');
  return (<>
    <div className="cards">
      <KPICard label="Clients with no RM" value={num(unmappedClients)} sub={`${h.unmapped.length} NJ names not mapped`} variant={unmappedClients ? 'red' : 'grn'} onClick={() => nav('/settings?tab=codes')} />
      <KPICard label="Stale returns" value={num(h.stale_xirr)} sub={`XIRR older than ${h.staleDays} days`} variant={h.stale_xirr ? 'amb' : ''} />
      <KPICard label="SIP without a date" value={num(h.sip_no_date)} sub="live SIP, no start date" variant={h.sip_no_date ? 'amb' : ''} />
      <KPICard label="Same name, two families" value={num(h.duplicates.length)} sub="possible duplicates" variant={h.duplicates.length ? 'amb' : ''} />
      <KPICard label="Zero balance" value={num(h.zero_balance)} sub={`of ${num(h.total)} in the report`} />
    </div>
    {unmappedClients > 0 && <Notice tone="red" icon={AlertTriangle}>{num(unmappedClients)} clients don’t count towards any RM. Map these NJ names in Settings → NJ name mapping.</Notice>}
    <div className="g2">
      <DataTable title="NJ names not mapped to anyone" rows={h.unmapped} onRowClick={() => nav('/settings?tab=codes')} empty="Every NJ name is mapped."
        cols={[{ key: 'code', label: 'Name in NJ report', render: (r) => <b>{r.code || '(blank)'}</b> }, { key: 'clients', label: 'Clients', align: 'r' }, { key: 'aum', label: 'AUM', align: 'r', render: (r) => fc(r.aum) }]} />
      <DataTable title="Same client name under different families" sub="Check whether these are one person" rows={h.duplicates} empty="No duplicates found."
        cols={[{ key: 'name', label: 'Name', render: (r) => <b>{r.name}</b> }, { key: 'families', label: 'Families', align: 'r' }, { key: 'aum', label: 'AUM', align: 'r', render: (r) => fc(r.aum) }]} />
    </div>
  </>);
}

function Scores({ d }) {
  const nav = useNavigate();
  const rows = d.rms.filter((r) => r.health).sort((a, b) => b.health.score - a.health.score);
  const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.health.score, 0) / rows.length) : 0;
  // Parts can differ by RM (SIP discipline needs SIP debits), so columns are the union of every RM's parts.
  const parts = [...new Map(rows.flatMap((r) => r.health.parts.map((p) => [p.key, p.label]))).entries()];
  return (<>
    <div className="cards c3">
      <KPICard label="Average score" value={`${avg} / 100`} sub={`across ${rows.length} RMs`} variant="gold" />
      <KPICard label="Healthiest book" value={rows[0]?.name || '—'} sub={rows[0] ? `${rows[0].health.score} / 100` : ''} variant="grn" />
      <KPICard label="Needs most help" value={rows.at(-1)?.name || '—'} sub={rows.at(-1) ? `${rows.at(-1).health.score} / 100` : ''} variant="red" />
    </div>
    <Notice>Six parts, 20 points each, scaled to 100: SIP reach, contact in 90 days, spread beyond the top 10 clients, clients in profit, products beyond mutual funds, and SIP discipline (debits that went through — counted once a SIP report is loaded).</Notice>
    <DataTable title="Book health by RM" rows={rows} onRowClick={(r) => nav(`/growth?userId=${r.id}`)}
      cols={[{ key: 'score', label: '', render: (r) => <ScoreRing score={r.health.score} size={44} /> },
        { key: 'name', label: 'RM', render: (r) => <><b>{r.name}</b><div className="small muted">{r.health.clients} clients{r.health.small ? ' · small book' : ''}</div></> },
        ...parts.map(([k, l]) => ({ key: k, label: l, align: 'r', render: (r) => {
          const p = r.health.parts.find((x) => x.key === k);
          return p ? <><b>{p.points}</b><div className="small muted">{pct(p.value, 0)}</div></> : <span className="muted">—</span>;
        } }))]} />
  </>);
}

const TABS = [['score', 'Health score', Scores], ['growth', 'Growth & churn', Growth], ['concentration', 'Concentration', Concentration], ['pms', 'PMS reach', Pms], ['vintage', 'Client age', Vintage], ['segments', 'Segments', Segments], ['idle', 'Idle money', IdleMoney], ['health', 'Data health', Health]];

export default function BookHealth() {
  const [f, set] = useFilters({ view: 'score' });
  const { data } = useApi(() => api.get('/api/insights/firm'), []);
  const Page = (TABS.find((t) => t[0] === f.view) || TABS[0])[2];
  return (
    <AppShell title="Book health" subtitle={data?.asOn ? `Firm-wide, from the NJ report of ${fdate(data.asOn)}` : 'Firm-wide, from the NJ report'}>
      <Tabs sub value={f.view} onChange={(v) => set({ view: v })} tabs={TABS.map(([k, l]) => [k, l])} />
      <div style={{ marginTop: 14 }}>{!data ? <Spinner /> : !data.asOn ? <Notice>No NJ report has been uploaded yet.</Notice> : <Page d={data} />}</div>
    </AppShell>
  );
}
