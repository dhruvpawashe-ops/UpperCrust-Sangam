// Transactions: money moving out of, and between, funds: redemptions, SWP, STP and switches, from NJ's Processed
// Transaction Detail report. Pick a period and an RM; click a kind to list its transactions; download to Excel.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import RmSwitch from '../components/ui/RmSwitch';
import DataTable, { Pager } from '../components/ui/DataTable';
import { ChartCard, BarChart, PALETTE } from '../components/ui/Charts';
import { Empty, Notice, Seg } from '../components/ui/bits';
import { api, download } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useAuth } from '../lib/auth';
import { useFilters } from '../lib/useFilters';
import { fc, fdate, num, todayIST } from '../lib/formatters';

// The four things people come here for, each a tab; "Everything" lists all kinds.
const VIEWS = [['redemption', 'Redemptions'], ['swp', 'SWP'], ['stp', 'STP'], ['switch', 'Switches'], ['all', 'Everything']];
const KIND_OF = { redemption: 'redemption', swp: 'swp', stp: 'stp_out,stp_in', switch: 'switch_out,switch_in', all: undefined };
const TREND = [['redemption', 'Redemptions'], ['swp', 'SWP'], ['stp_out', 'STP out'], ['stp_in', 'STP in'], ['switch_out', 'Switch out']];

const ymd = (d) => d.toISOString().slice(0, 10);
function presets() {
  const t = todayIST(); const d = new Date(`${t}T12:00:00Z`);
  const m0 = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const p0 = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)); const p1 = new Date(m0.getTime() - 864e5);
  const fy = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return { month: [ymd(m0), t], last: [ymd(p0), ymd(p1)], q: [ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 1))), t], fy: [`${fy}-04-01`, t], all: [undefined, undefined] };
}
const RANGES = [['month', 'This month'], ['last', 'Last month'], ['q', '3 months'], ['fy', 'This FY'], ['all', 'All loaded']];

export default function Transactions() {
  const nav = useNavigate();
  const { can } = useAuth();
  const [f, set] = useFilters({ view: 'redemption', range: 'q' });
  const [q, setQ] = useState('');
  const [from, to] = presets()[f.range] || presets().q;
  const base = { from, to, userId: f.userId };
  const sum = useApi(() => api.get('/api/transactions/summary', base), [from, to, f.userId]);
  const list = useApi(() => api.get('/api/transactions', { ...base, kind: KIND_OF[f.view], q: q.trim() || undefined, page: f.page }),
    [from, to, f.userId, f.view, f.page, q]);

  if (!sum.data) return <AppShell title="Transactions"><Spinner /></AppShell>;
  const s = sum.data;
  if (!s.coverage?.n) {
    return (
      <AppShell title="Transactions" subtitle="Redemptions, SWP, STP and switches">
        <Empty title="No transaction report loaded yet">
          Download NJ’s Processed Transaction Detail report, both the purchase side and the redemption side, and load them under {can('imports.manage') ? <Link to="/data?tab=txn">NJ data upload → Transactions</Link> : 'NJ data upload'}.
        </Empty>
      </AppShell>
    );
  }
  const k = Object.fromEntries(s.kinds.map((x) => [x.kind, x]));
  const amt = (key) => k[key]?.amount || 0;
  const cnt = (key) => k[key]?.n || 0;
  const months = [...new Set(s.months.map((m) => m.m))];
  const series = TREND.filter(([key]) => s.months.some((m) => m.kind === key)).map(([key, label], i) => ({
    label, backgroundColor: PALETTE[i % PALETTE.length], data: months.map((m) => s.months.find((x) => x.m === m && x.kind === key)?.amount || 0) }));
  const d = list.data;

  return (
    <AppShell title="Transactions" subtitle={`Redemptions, SWP, STP and switches · loaded ${fdate(s.coverage.from)} to ${fdate(s.coverage.to)}`}
      actions={<RmSwitch value={f.userId} onChange={(v) => set({ userId: v })} wholeTeam />}>
      {!s.coverage.has_out && <Notice tone="red">Only the purchase side of the report is loaded, so redemptions and SWP show nothing yet. Load the redemption side of the same NJ report.</Notice>}
      <div className="toolbar">
        <Seg options={RANGES} value={f.range} onChange={(v) => set({ range: v })} />
      </div>
      <div className="cards">
        <KPICard label="Redemptions" value={fc(amt('redemption'))} sub={`${num(cnt('redemption'))} redemptions · ${num(k.redemption?.clients || 0)} clients`} variant="red" onClick={() => set({ view: 'redemption' })} active={f.view === 'redemption'} />
        <KPICard label="SWP paid out" value={fc(amt('swp'))} sub={`${num(cnt('swp'))} withdrawals · ${num(k.swp?.clients || 0)} clients`} variant="amb" onClick={() => set({ view: 'swp' })} active={f.view === 'swp'} />
        <KPICard label="STP" value={fc(amt('stp_in') || amt('stp_out'))} sub={`${num(cnt('stp_in') || cnt('stp_out'))} transfers between funds`} variant="gold" onClick={() => set({ view: 'stp' })} active={f.view === 'stp'} />
        <KPICard label="Switches" value={fc(amt('switch_in') || amt('switch_out'))} sub={`${num(cnt('switch_in') || cnt('switch_out'))} switches`} onClick={() => set({ view: 'switch' })} active={f.view === 'switch'} />
      </div>
      <div className="cards c3">
        <KPICard label="Fresh money in" value={fc(s.totals.fresh)} sub="SIP, lumpsum and NFO" variant="grn" />
        <KPICard label="Money taken out" value={fc(s.totals.withdrawn)} sub="Redemptions, SWP, dividends paid" variant="red" />
        <KPICard label="Net" value={fc(s.totals.net)} sub={s.totals.net >= 0 ? 'More came in than went out' : 'More went out than came in'} variant={s.totals.net >= 0 ? 'grn' : 'red'} />
      </div>
      {months.length > 0 && series.length > 0 && (
        <ChartCard title="Month by month" sub="Redemptions, SWP, STP and switches" height={240}>
          <BarChart labels={months.map((m) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }))} datasets={series} format={fc} />
        </ChartCard>)}
      {s.byRm.length > 1 && (
        <DataTable title="By RM" sub="Click an RM to see their clients’ transactions" rows={s.byRm} initialSort={{ key: 'redemption', dir: 'desc' }}
          onRowClick={(r) => r.id && set({ userId: r.id })} exportName="Transactions by RM"
          cols={[
            { key: 'rm', label: 'RM', render: (r) => <b>{r.rm}</b> },
            { key: 'redemption', label: 'Redemptions', align: 'r', sort: true, render: (r) => <span className={r.redemption ? 'neg' : 'muted'}>{fc(r.redemption)}</span> },
            { key: 'swp', label: 'SWP', align: 'r', sort: true, render: (r) => fc(r.swp) },
            { key: 'clients_out', label: 'Clients withdrawing', align: 'r', sort: true, render: (r) => num(r.clients_out) },
            { key: 'stp_in', label: 'STP', align: 'r', sort: true, render: (r) => fc(r.stp_in || r.stp_out) },
            { key: 'switch_in', label: 'Switches', align: 'r', sort: true, render: (r) => fc(r.switch_in || r.switch_out) },
            { key: 'fresh_in', label: 'Fresh money in', align: 'r', sort: true, render: (r) => <span className="pos">{fc(r.fresh_in)}</span> },
          ]} />)}
      <div className="toolbar" style={{ marginTop: 6 }}>
        <Seg options={VIEWS} value={f.view} onChange={(v) => set({ view: v })} />
        <input type="search" placeholder="Search client, scheme, folio…" value={q} onChange={(e) => { setQ(e.target.value); if (f.page) set({ page: undefined }); }} style={{ maxWidth: 260 }} aria-label="Search transactions" />
        <span className="grow" />
        <button type="button" className="btn btn-ghost btn-sm" disabled={!d?.total}
          onClick={() => download('/api/transactions/export.xlsx', { ...base, kind: KIND_OF[f.view], q: q.trim() || undefined }, 'Transactions.xlsx').catch((e) => toast.error(e.message))}>
          <Download />Excel ({num(d?.total)})</button>
      </div>
      {!d ? <Spinner /> : (
        <DataTable rows={d.rows} noExport noSearch sub={`${num(d.total)} transactions · ${fc(d.amount)}`}
          onRowClick={(r) => r.investor_id && nav(`/clients/${r.investor_id}`)}
          empty={f.view === 'redemption' || f.view === 'swp' ? (s.coverage.has_out ? 'Nothing in this period.' : 'Load the redemption side of the NJ report to see these.') : 'Nothing in this period.'}
          cols={[
            { key: 'txn_date', label: 'Date', render: (r) => fdate(r.txn_date) },
            { key: 'client', label: 'Client', render: (r) => <><b>{r.client || r.investor_name}</b>{!r.client && <div className="small amb">Not matched to a client</div>}<div className="small muted">{r.rm || 'No RM'}</div></> },
            { key: 'label', label: 'Kind', render: (r) => <>{r.label}<div className="small muted">{r.trxn_type}</div></> },
            { key: 'scheme', label: 'Scheme', render: (r) => <>{r.scheme}<div className="small muted">Folio {r.folio || '—'}</div></> },
            { key: 'units', label: 'Units', align: 'r', render: (r) => (r.units === null ? '—' : num(r.units)) },
            { key: 'amount', label: 'Amount', align: 'r', render: (r) => <b className={['redemption', 'swp', 'stp_out', 'switch_out'].includes(r.kind) ? 'neg' : ''}>{fc(r.amount)}</b> },
          ]}
          footer={<Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => set({ page: String(p) }, { keepPage: true })} />} />)}
    </AppShell>
  );
}
