// Client book: segment cards and charts filter the list; a row opens a quick view.
import { useEffect, useState } from 'react';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable, { Pager } from '../components/ui/DataTable';
import { ChartCard, BarChart, DonutChart } from '../components/ui/Charts';
import { Select, Tier } from '../components/ui/bits';
import InvestorDrawer from '../components/domain/InvestorDrawer';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import { api, download } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { ago, cr, fc, label, num, pct, TIER_ORDER } from '../lib/formatters';
import { TIERS } from '../lib/theme';

const TIER_COLORS = TIER_ORDER.map((t) => TIERS[t]);
const SEGMENTS = [['sip', 'SIP running'], ['no_sip', 'No SIP'], ['new', 'New this FY'], ['not_contacted_90', 'Not contacted 90d'], ['dormant', 'Zero balance']];

const segValue = (k, b, ins) => {
  if (!b) return '…';
  return { sip: num(b.sip_investors), no_sip: num(b.no_sip), new: ins ? num(ins.totals.new_clients_fy) : '…', not_contacted_90: num(b.not_contacted_90), dormant: num(b.zero_balance) }[k];
};

export default function Investors() {
  const { can, isManager, salesPeople } = useAuth();
  const [f, set] = useFilters({ page: '1' });
  const [q, setQ] = useState(f.q || '');
  const [drawer, setDrawer] = useState(null);
  useEffect(() => { setQ(f.q || ''); }, [f.q]);
  useEffect(() => { const t = setTimeout(() => { if ((f.q || '') !== q) set({ q }); }, 350); return () => clearTimeout(t); }, [q]); // eslint-disable-line
  const list = useApi(() => api.get('/api/investors', { ...f, pageSize: 50 }), [JSON.stringify(f)]);
  const ov = useApi(() => api.get('/api/analytics/overview'), []);
  const ins = useApi(() => (can('sales.work') ? api.get('/api/insights/book') : Promise.resolve(null)), []);
  const lb = useApi(() => (isManager() ? api.get('/api/analytics/leaderboard') : Promise.resolve(null)), []);
  const d = list.data;
  const tiers = ov.data ? TIER_ORDER.map((t) => ov.data.tiers.find((x) => x.tier === t) || { tier: t, n: 0, aum: 0 }) : [];
  const rms = lb.data ? lb.data.rows.filter((r) => r.investors > 0).sort((a, b) => b.aum - a.aum).slice(0, 12) : [];
  const ownerName = salesPeople.find((u) => u.id === f.ownerId)?.full_name;

  return (
    <AppShell title="Clients" subtitle={d ? `${num(d.total)} ${f.segment === 'dormant' ? 'zero-balance accounts' : 'clients'} · ${fc(d.aum)} AUM · ${fc(d.sip)} SIP${ownerName ? ` · ${ownerName}` : ''}` : 'Your client book'}>
      <div className="cards">
        {SEGMENTS.map(([k, l], i) => (
          <KPICard key={k} label={l} value={segValue(k, ov.data?.book, ins.data)} sub={f.segment === k ? `Showing ${num(d?.total)} · ${fc(d?.aum)}` : 'Click to filter'}
            variant={['grn', '', 'amb', 'red', ''][i]} active={f.segment === k} onClick={() => set({ segment: f.segment === k ? undefined : k })} />))}
      </div>
      {ov.data && (
        <div className={rms.length ? 'g12' : 'g2'} style={{ marginBottom: 14 }}>
          <ChartCard title="Clients by tier · click to filter" height={200}>
            <DonutChart labels={tiers.map((t) => label(t.tier))} values={tiers.map((t) => t.n)} format={num} colors={TIER_COLORS}
              onPick={(i) => set({ tier: f.tier === tiers[i].tier ? undefined : tiers[i].tier })} />
          </ChartCard>
          {rms.length > 0 ? (
            <ChartCard title="AUM by RM (₹ Cr) · click to see that book" height={200}>
              <BarChart labels={rms.map((r) => r.full_name.split(' ')[0])} values={rms.map((r) => cr(r.aum))} format={(v) => Number(v).toFixed(1)}
                onPick={(i) => set({ ownerId: f.ownerId === rms[i].id ? undefined : rms[i].id })} />
            </ChartCard>
          ) : (
            <ChartCard title="AUM by tier (₹ Cr)" height={200}>
              <BarChart labels={tiers.map((t) => label(t.tier))} values={tiers.map((t) => cr(t.aum))} colors={TIER_COLORS} format={(v) => Number(v).toFixed(1)} onPick={(i) => set({ tier: tiers[i].tier })} />
            </ChartCard>
          )}
        </div>
      )}
      <div className="toolbar">
        <input type="search" className="grow" style={{ maxWidth: 320 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or family…" />
        <Select value={f.tier} onChange={(v) => set({ tier: v })} blank="All tiers" options={TIER_ORDER} />
        {isManager() && <Select value={f.unassigned ? '__house' : f.ownerId} onChange={(v) => set(v === '__house' ? { unassigned: 'true', ownerId: undefined } : { ownerId: v, unassigned: undefined })} blank="All RMs"
          options={[['__house', 'House accounts (no RM)'], ...salesPeople.map((u) => [u.id, u.full_name])]} />}
        <Select value={f.sort} onChange={(v) => set({ sort: v })} blank="Sort: AUM" options={[['sip', 'Sort: SIP'], ['gain', 'Sort: gain'], ['xirr', 'Sort: XIRR'], ['sip_pct', 'Sort: SIP AUM %'], ['name', 'Sort: name'], ['contacted', 'Sort: least recently contacted']]} />
        <Select value={f.inFeed} onChange={(v) => set({ inFeed: v })} blank="In latest NJ report" options={[['all', 'Include left NJ feed']]} />
        <button className="btn btn-sm" disabled={!d?.total} title="Every client matching these filters, with PAN, mobile, birthday and all NJ figures"
          onClick={() => download('/api/investors/export.xlsx', { ...f, page: undefined }, 'Clients.xlsx').catch((e) => toast.error(e.message))}><Download />Excel ({num(d?.total)})</button>
        {(f.tier || f.segment || f.ownerId || f.unassigned || f.q) && <button className="btn btn-ghost btn-sm" onClick={() => { setQ(''); set({ tier: undefined, segment: undefined, ownerId: undefined, unassigned: undefined, q: undefined }); }}>Clear filters</button>}
      </div>
      {!d ? <Spinner /> : (
        <DataTable rows={d.rows} noExport onRowClick={(r) => setDrawer(r.id)} empty="No investors match."
          cols={[
            { key: 'name', label: 'Investor', render: (r) => <><b>{r.name}</b> <Tier t={r.tier} /><div className="small muted">{r.household}</div></> },
            { key: 'rm_name', label: 'RM', render: (r) => r.rm_name || <span className="muted">House</span> },
            { key: 'total_aum', label: 'AUM', align: 'r', sort: true, render: (r) => fc(r.total_aum) },
            { key: 'equity_pct', label: 'Equity', align: 'r', sort: true, render: (r) => pct(r.equity_pct, 0) },
            { key: 'live_sip', label: 'SIP', align: 'r', sort: true, render: (r) => fc(r.live_sip) },
            { key: 'sip_pct', label: 'SIP AUM %', align: 'r', sort: true, render: (r) => <span title={r.sip_aum ? `${fc(r.sip_aum)} of the MF book built through SIPs` : 'No SIP-built AUM'}>{pct(r.sip_pct, 0)}</span> },
            { key: 'xirr', label: 'XIRR', align: 'r', sort: true, render: (r) => <span className={r.xirr < 8 ? 'neg' : ''}>{pct(r.xirr, 1)}</span> },
            { key: 'gain', label: 'Gain', align: 'r', sort: true, render: (r) => <span className={r.gain < 0 ? 'neg' : ''}>{fc(r.gain)}</span> },
            { key: 'last_contacted_at', label: 'Last contact', render: (r) => <span className={!r.last_contacted_at ? 'muted' : ''}>{ago(r.last_contacted_at)}</span> },
          ]}
          footer={<Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => set({ page: String(p) }, { keepPage: true })} />} />
      )}
      {drawer && <InvestorDrawer id={drawer} onClose={() => setDrawer(null)} onChanged={list.reload} />}
    </AppShell>
  );
}
