// Transactions → Overview: redemptions, SWP, STP and switches; by RM; the list with Excel download.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import KPICard from '../ui/KPICard';
import Spinner from '../ui/Spinner';
import DataTable, { Pager } from '../ui/DataTable';
import { ChartCard, BarChart, PALETTE } from '../ui/Charts';
import { Seg } from '../ui/bits';
import { api, download } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, fdate, num } from '../../lib/formatters';
import { monthLabel } from './periods';

// The four things people come here for, each a tab; "Everything" lists all kinds.
const VIEWS = [['redemption', 'Redemptions'], ['swp', 'SWP'], ['stp', 'STP'], ['switch', 'Switches'], ['all', 'Everything']];
const KIND_OF = { redemption: 'redemption', swp: 'swp', stp: 'stp_out,stp_in', switch: 'switch_out,switch_in', all: undefined };
const TREND = [['redemption', 'Redemptions'], ['swp', 'SWP'], ['stp_out', 'STP out'], ['stp_in', 'STP in'], ['switch_out', 'Switch out']];

export default function Overview({ s, base, f, set }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const view = f.view || 'redemption';
  const list = useApi(() => api.get('/api/transactions', { ...base, kind: KIND_OF[view], q: q.trim() || undefined, page: f.page }),
    [base.from, base.to, base.userId, view, f.page, q]);
  const k = Object.fromEntries(s.kinds.map((x) => [x.kind, x]));
  const amt = (key) => k[key]?.amount || 0;
  const cnt = (key) => k[key]?.n || 0;
  const months = [...new Set(s.months.map((m) => m.m))];
  const series = TREND.filter(([key]) => s.months.some((m) => m.kind === key)).map(([key, label], i) => ({
    label, backgroundColor: PALETTE[i % PALETTE.length], data: months.map((m) => s.months.find((x) => x.m === m && x.kind === key)?.amount || 0) }));
  const d = list.data;

  return (<>
      <div className="cards">
        <KPICard label="Redemptions" value={fc(amt('redemption'))} sub={`${num(cnt('redemption'))} redemptions · ${num(k.redemption?.clients || 0)} clients`} variant="red" onClick={() => set({ view: 'redemption' })} active={view === 'redemption'} />
        <KPICard label="SWP paid out" value={fc(amt('swp'))} sub={`${num(cnt('swp'))} withdrawals · ${num(k.swp?.clients || 0)} clients`} variant="amb" onClick={() => set({ view: 'swp' })} active={view === 'swp'} />
        <KPICard label="STP" value={fc(amt('stp_in') || amt('stp_out'))} sub={`${num(cnt('stp_in') || cnt('stp_out'))} transfers between funds`} variant="gold" onClick={() => set({ view: 'stp' })} active={view === 'stp'} />
        <KPICard label="Switches" value={fc(amt('switch_in') || amt('switch_out'))} sub={`${num(cnt('switch_in') || cnt('switch_out'))} switches`} onClick={() => set({ view: 'switch' })} active={view === 'switch'} />
      </div>
      <div className="cards c3">
        <KPICard label="Fresh money in" value={fc(s.totals.fresh)} sub="SIP, lumpsum and NFO" variant="grn" />
        <KPICard label="Money taken out" value={fc(s.totals.withdrawn)} sub="Redemptions, SWP, dividends paid" variant="red" />
        <KPICard label="Net" value={fc(s.totals.net)} sub={s.totals.net >= 0 ? 'More came in than went out' : 'More went out than came in'} variant={s.totals.net >= 0 ? 'grn' : 'red'} />
      </div>
      {months.length > 0 && series.length > 0 && (
        <ChartCard title="Month by month" sub="Redemptions, SWP, STP and switches" height={240}>
          <BarChart labels={months.map(monthLabel)} datasets={series} format={fc} />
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
        <Seg options={VIEWS} value={view} onChange={(v) => set({ view: v, page: undefined })} />
        <input type="search" placeholder="Search client, scheme, folio…" value={q} onChange={(e) => { setQ(e.target.value); if (f.page) set({ page: undefined }); }} style={{ maxWidth: 260 }} aria-label="Search transactions" />
        <span className="grow" />
        <button type="button" className="btn btn-ghost btn-sm" disabled={!d?.total}
          onClick={() => download('/api/transactions/export.xlsx', { ...base, kind: KIND_OF[view], q: q.trim() || undefined }, 'Transactions.xlsx').catch((e) => toast.error(e.message))}>
          <Download />Excel ({num(d?.total)})</button>
      </div>
      {!d ? <Spinner /> : (
        <DataTable rows={d.rows} noExport noSearch sub={`${num(d.total)} transactions · ${fc(d.amount)}`}
          onRowClick={(r) => r.investor_id && nav(`/clients/${r.investor_id}`)}
          empty={view === 'redemption' || view === 'swp' ? (s.coverage.has_out ? 'Nothing in this period.' : 'Load the redemption side of the NJ report to see these.') : 'Nothing in this period.'}
          cols={[
            { key: 'txn_date', label: 'Date', render: (r) => fdate(r.txn_date) },
            { key: 'client', label: 'Client', render: (r) => <><b>{r.client || r.investor_name}</b>{!r.client && <div className="small amb">Not matched to a client</div>}<div className="small muted">{r.rm || 'No RM'}</div></> },
            { key: 'label', label: 'Kind', render: (r) => <>{r.label}<div className="small muted">{r.trxn_type}</div></> },
            { key: 'scheme', label: 'Scheme', render: (r) => <>{r.scheme}<div className="small muted">Folio {r.folio || '—'}</div></> },
            { key: 'units', label: 'Units', align: 'r', render: (r) => (r.units === null ? '—' : num(r.units)) },
            { key: 'amount', label: 'Amount', align: 'r', render: (r) => <b className={['redemption', 'swp', 'stp_out', 'switch_out'].includes(r.kind) ? 'neg' : ''}>{fc(r.amount)}</b> },
          ]}
          footer={<Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => set({ page: String(p) }, { keepPage: true })} />} />)}
  </>);
}
