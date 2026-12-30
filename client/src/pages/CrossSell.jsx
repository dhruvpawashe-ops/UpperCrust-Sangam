// Cross-sell: what other products clients hold, from quarterly-review yes/no answers. Click a product to get the call list.
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable, { Pager } from '../components/ui/DataTable';
import { ChartCard, BarChart, GOLD, MUTED } from '../components/ui/Charts';
import { Seg, Select, Tier } from '../components/ui/bits';
import { useNavigate } from 'react-router-dom';
import CrossSellBands from '../components/analysis/CrossSellBands';
import toast from 'react-hot-toast';
import { api, download } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fc, fdate, num, pct } from '../lib/formatters';
import { C } from '../lib/theme';

export default function CrossSell() {
  const nav = useNavigate();
  const { isManager, salesPeople } = useAuth();
  const [f, set] = useFilters({ status: 'interested', page: '1' });
  const scope = { ownerId: f.ownerId, tier: f.tier };
  const sum = useApi(() => api.get('/api/crosssell/summary', scope), [f.ownerId, f.tier]);
  const s = sum.data;
  const product = f.product || s?.products[0]?.code;
  const list = useApi(() => (product ? api.get('/api/crosssell', { ...scope, product, status: f.status, page: f.page, pageSize: 50 }) : Promise.resolve(null)), [product, f.status, f.page, f.ownerId, f.tier]);
  const p = s?.products.find((x) => x.code === product);
  const csv = () => download('/api/crosssell/export.csv', { ...scope, product, status: f.status }, `cross-sell-${product}-${f.status}.csv`).catch((e) => toast.error(e.message));

  return (
    <AppShell title="Cross-sell" subtitle="Insurance, PMS, FDs and more — built from the product checklist in every quarterly review">
      <div className="toolbar">
        {isManager() && <Select value={f.ownerId} onChange={(v) => set({ ownerId: v })} blank="All RMs" options={salesPeople.map((u) => [u.id, u.full_name])} />}
        <Select value={f.tier} onChange={(v) => set({ tier: v })} blank="All tiers" options={['platinum', 'gold', 'silver', 'bronze']} />
      </div>
      {!s ? <Spinner /> : (<>
        <div className="cards c4">
          <KPICard label="Clients" value={num(s.clients)} variant="gold" />
          <KPICard label="Profiled in a review" value={num(s.profiled)} sub={`${s.clients ? Math.round((100 * s.profiled) / s.clients) : 0}% of clients`} variant="grn" onClick={() => nav('/reviews')} />
          <KPICard label="Interested leads" value={num(s.products.reduce((t, x) => t + x.interested, 0))} sub="Asked for a product they don't have" variant="amb" />
          <KPICard label="Not yet asked" value={num(s.clients - s.profiled)} sub="Need a quarterly review" variant="red" />
        </div>
        {s.profiled === 0 && <div className="notice">No quarterly reviews yet, so product holdings are unknown. Each review asks Yes/No for every product and fills this page.</div>}
        <div className="g2" style={{ marginBottom: 14 }}>
          <ChartCard title="Penetration — % of profiled clients holding · click a product" height={Math.max(260, (s?.products?.length || 12) * 24)}>
            <BarChart horizontal labels={s.products.map((x) => x.name)} values={s.products.map((x) => x.penetration ?? 0)} format={(v) => `${v}%`}
              colors={s.products.map((x) => (x.code === product ? GOLD : C.primarySoft))} onPick={(i) => set({ product: s.products[i].code })} />
          </ChartCard>
          <ChartCard title="Opportunity — clients without it (and interested) · click a product" height={Math.max(260, (s?.products?.length || 12) * 24)}>
            <BarChart horizontal stacked labels={s.products.map((x) => x.name)} format={num} onPick={(i) => set({ product: s.products[i].code })}
              datasets={[{ label: 'Interested', data: s.products.map((x) => x.interested), backgroundColor: GOLD }, { label: 'Not interested yet', data: s.products.map((x) => x.missing - x.interested), backgroundColor: MUTED }]} />
          </ChartCard>
        </div>
        <CrossSellBands />
        <div className="tiles">{s.products.map((x) => (
          <button key={x.code} className={`tile${x.code === product ? ' on' : ''}`} onClick={() => set({ product: x.code })}>
            <div className="n">{x.name}</div><div className="big">{x.penetration === null ? '—' : pct(x.penetration, 0)}</div>
            <div className="s">{num(x.holds)} hold · {num(x.interested)} interested · {fc(x.missing_aum)} AUM without</div></button>))}</div>
        {p && (
          <DataTable title={p.name} sub={list.data ? `${num(list.data.total)} clients · ${fc(list.data.aum)} AUM` : ''}
            actions={<><Seg options={[['interested', `Interested · ${p.interested}`], ['missing', `Don't have · ${p.missing}`], ['holds', `Hold · ${p.holds}`], ['unknown', `Not asked · ${p.unknown}`]]} value={f.status} onChange={(v) => set({ status: v })} />
              <button className="btn btn-ghost btn-sm" onClick={csv}>Download CSV</button></>}
            rows={list.data?.rows || []} onRowClick={(r) => nav(`/clients/${r.id}`)} empty="No clients in this list."
            cols={[
              { key: 'name', label: 'Client', render: (r) => <><b>{r.name}</b> <Tier t={r.tier} />{r.interested && <span className="tag want" style={{ marginLeft: 6 }}>★ interested</span>}<div className="small muted">{r.household}</div></> },
              { key: 'rm_name', label: 'RM' },
              { key: 'total_aum', label: 'AUM', align: 'r', sort: true, render: (r) => fc(r.total_aum) },
              { key: 'live_sip', label: 'SIP', align: 'r', render: (r) => fc(r.live_sip) },
              { key: 'as_of', label: 'Asked on', render: (r) => fdate(r.as_of) },
            ]}
            footer={list.data && <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={(pg) => set({ page: String(pg) }, { keepPage: true })} />} />
        )}
      </>)}
    </AppShell>
  );
}
