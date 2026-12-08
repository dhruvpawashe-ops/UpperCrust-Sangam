// Quarterly reviews: every RM meets every client once a quarter. Coverage by RM, who is pending, and verification.
import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, BarChart, DonutChart, GREEN, MUTED } from '../components/ui/Charts';
import { Progress, Select, Status, Tabs, Tier } from '../components/ui/bits';
import { Modal } from '../components/ui/Overlay';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fc, fdate, MODES, num, recentQuarters } from '../lib/formatters';

// Share of the quarter already gone — an RM at or above this coverage is on pace.
const pace = (c) => {
  const start = new Date(`${c.quarter.start}T00:00:00+05:30`); const end = new Date(`${c.quarter.end}T23:59:59+05:30`);
  return Math.min(100, Math.max(0, (100 * (Date.now() - start)) / (end - start)));
};

function Verify({ review, onClose, onSaved }) {
  const [note, setNote] = useState('');
  const act = async (status) => {
    if (status === 'flagged' && note.trim().length < 3) return toast.error('Say what looks wrong');
    try { await api.post(`/api/reviews/${review.id}/verify`, { status, note: note || undefined }); toast.success(status === 'verified' ? 'Review verified' : 'Review flagged — the RM is notified'); onSaved(); onClose(); } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={`Check review · ${review.investor}`} onClose={onClose}
      footer={<><button className="btn btn-red" onClick={() => act('flagged')}>Flag</button><button className="btn btn-green" onClick={() => act('verified')}>Verified — meeting happened</button></>}>
      <p className="small">Call the client to confirm {review.rm_name} met them on {fdate(review.meeting_date)} ({MODES[review.mode]}).</p>
      <textarea placeholder="Note (required to flag)" value={note} onChange={(e) => setNote(e.target.value)} />
    </Modal>
  );
}

export default function Reviews() {
  const nav = useNavigate();
  const { user, isManager } = useAuth();
  const quarters = recentQuarters(4);
  const [f, set] = useFilters({ quarter: quarters[0], tab: 'pending' });
  const [search, setSearch] = useState('');
  const [verify, setVerify] = useState(null);
  const mgr = isManager();
  const cov = useApi(() => api.get('/api/reviews/coverage', { quarter: f.quarter, ownerId: f.ownerId }), [f.quarter, f.ownerId]);
  const logs = useApi(() => api.get('/api/reviews', { quarter: f.quarter, rmId: f.ownerId, verification: f.verification }), [f.quarter, f.ownerId, f.verification]);
  const c = cov.data;
  const rows = useMemo(() => (c?.byRm || []).filter((r) => r.clients > 0).sort((a, b) => b.clients - a.clients), [c]);
  const tot = rows.reduce((s, r) => ({ clients: s.clients + r.clients, met: s.met + r.met, aum: s.aum + Number(r.aum), aumMet: s.aumMet + Number(r.aum_met), flagged: s.flagged + r.flagged }), { clients: 0, met: 0, aum: 0, aumMet: 0, flagged: 0 });
  const who = rows.find((r) => r.id === (f.ownerId || user.id));
  const list = (f.tab === 'met' ? c?.met : c?.pending) || [];
  const shown = search ? list.filter((r) => `${r.name} ${r.household}`.toLowerCase().includes(search.toLowerCase())) : list;
  const pendingLogs = (logs.data || []).filter((r) => r.verification === 'pending').length;

  return (
    <AppShell title="Quarterly reviews" subtitle={c ? `${c.quarter.label} · ${c.daysLeft} days left` : ''}
      actions={<Select value={f.quarter} onChange={(v) => set({ quarter: v })} options={quarters.map((q) => [q, q])} style={{ width: 'auto' }} />}>
      {!c ? <Spinner /> : (<>
        <div className="cards">
          <KPICard label="Coverage" value={`${tot.clients ? Math.round((100 * tot.met) / tot.clients) : 0}%`} sub={`${num(tot.met)} of ${num(tot.clients)} clients met`} variant="gold" />
          <KPICard label="AUM reviewed" value={fc(tot.aumMet)} sub={`of ${fc(tot.aum)}`} variant="grn" />
          <KPICard label="Still to meet" value={num(tot.clients - tot.met)} sub={`${c.daysLeft} days left`} variant="amb" onClick={() => set({ tab: 'pending' })} />
          <KPICard label="Awaiting check" value={num(pendingLogs)} sub="Reviews not yet verified" onClick={() => set({ tab: 'log', verification: 'pending' })} />
          <KPICard label="Flagged" value={num(tot.flagged)} sub="Failed verification" variant="red" onClick={() => set({ tab: 'log', verification: 'flagged' })} />
        </div>
        {mgr && rows.length > 0 && (
          <div className="g21" style={{ marginBottom: 14 }}>
            <ChartCard title="Coverage by RM — click a bar to see that RM's clients" height={Math.max(220, rows.length * 28)}>
              <BarChart horizontal stacked labels={rows.map((r) => r.full_name)} format={num} onPick={(i) => set({ ownerId: f.ownerId === rows[i].id ? undefined : rows[i].id })}
                datasets={[{ label: 'Met', data: rows.map((r) => r.met), backgroundColor: rows.map((r) => (f.ownerId && f.ownerId !== r.id ? 'rgba(26,110,58,.3)' : GREEN)) },
                  { label: 'Pending', data: rows.map((r) => r.clients - r.met), backgroundColor: MUTED }]} />
            </ChartCard>
            <div className="stack">
              <ChartCard title="Firm coverage" height={200}>
                <DonutChart labels={['Met', 'Pending']} values={[tot.met, tot.clients - tot.met]} colors={[GREEN, MUTED]} format={num} legend="bottom" />
              </ChartCard>
              <div className="panel">
                <div className="panel-t">Behind schedule</div>
                <div className="panel-sub">RMs below the pace needed to finish by quarter end</div>
                <ul className="items">{rows.filter((r) => r.clients && (100 * r.met) / r.clients < pace(c)).slice(0, 6).map((r) => (
                  <li key={r.id} className="click" onClick={() => set({ ownerId: r.id })}><div className="grow"><div className="t">{r.full_name}</div><div className="s">{r.met}/{r.clients} met</div></div>
                    <span className="neg num">{Math.round((100 * r.met) / r.clients)}%</span></li>))}</ul>
              </div>
            </div>
          </div>
        )}
        {who && (
          <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 200 }}><div className="panel-t">{who.full_name}</div><div className="small muted">{who.met} of {who.clients} met · {fc(who.aum_met)} of {fc(who.aum)}</div></div>
            <div style={{ flex: 1, minWidth: 200 }}><Progress value={who.clients ? (100 * who.met) / who.clients : null} /></div>
            {mgr && f.ownerId && <button className="btn btn-ghost btn-sm" onClick={() => set({ ownerId: undefined })}>Show all RMs</button>}
          </div>
        )}
        <Tabs value={f.tab} onChange={(t) => set({ tab: t })} tabs={[['pending', `Still to meet · ${c.pending.length}`], ['met', `Met · ${c.met.length}`], ['log', `Review log · ${logs.data?.length ?? '…'}`]]} />
        <div style={{ marginTop: 10 }}>
          {f.tab !== 'log' ? (
            !c.pending.length && !c.met.length ? <div className="notice">{mgr ? 'Click an RM in the chart above to see their client list.' : 'No clients in your book yet.'}</div> : (<>
              <div className="toolbar"><input type="search" placeholder="Search client or family…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 320 }} /></div>
              <DataTable rows={shown} onRowClick={(r) => nav(`/clients/${r.id}`)} maxHeight={560}
                cols={[
                  { key: 'name', label: 'Client', render: (r) => <><b>{r.name}</b> <Tier t={r.tier} /><div className="small muted">{r.household}</div></> },
                  { key: 'total_aum', label: 'AUM', align: 'r', sort: true, render: (r) => fc(r.total_aum) },
                  { key: 'live_sip', label: 'SIP', align: 'r', sort: true, render: (r) => fc(r.live_sip) },
                  { key: 'last_review_at', label: f.tab === 'met' ? 'Met on' : 'Last review', render: (r) => (f.tab === 'met' ? fdate(r.met_on) : r.last_review_at ? `${fdate(r.last_review_at)} · ${r.last_met_by}` : <span className="muted">Never</span>) },
                  { key: 'x', label: '', render: (r) => (f.tab === 'pending' ? <button className="btn btn-gold btn-xs" onClick={(e) => { e.stopPropagation(); nav(`/reviews/new/${r.id}`); }}>Record review</button> : null) },
                ]} />
            </>)
          ) : (<>
            <div className="toolbar"><Select value={f.verification} onChange={(v) => set({ verification: v })} blank="Any check status" options={['pending', 'verified', 'flagged']} /></div>
            {!logs.data ? <Spinner /> : (
              <DataTable rows={logs.data} onRowClick={(r) => nav(`/reviews/${r.id}`)} empty="No reviews recorded for this quarter yet."
                cols={[
                  { key: 'meeting_date', label: 'Met on', sort: true, render: (r) => fdate(r.meeting_date) },
                  { key: 'investor', label: 'Client', render: (r) => <><b>{r.investor}</b> <Tier t={r.tier} />{r.covered > 1 && <div className="small muted">+{r.covered - 1} family</div>}</> },
                  { key: 'rm_name', label: 'RM' }, { key: 'mode', label: 'How', render: (r) => MODES[r.mode] },
                  { key: 'satisfaction', label: 'Happy', render: (r) => <span className={r.satisfaction <= 2 ? 'neg' : ''}>{'★'.repeat(r.satisfaction || 0)}</span> },
                  { key: 'fresh_investment', label: 'Fresh money', align: 'r', render: (r) => fc(r.fresh_investment) },
                  { key: 'verification', label: 'Check', render: (r) => <Status s={r.verification} /> },
                  { key: 'x', label: '', render: (r) => (mgr && r.verification === 'pending' && r.rm_user_id !== user.id ? <button className="btn btn-ghost btn-xs" onClick={(e) => { e.stopPropagation(); setVerify(r); }}>Check</button> : null) },
                ]} />
            )}
          </>)}
        </div>
      </>)}
      {verify && <Verify review={verify} onClose={() => setVerify(null)} onSaved={() => { logs.reload(); cov.reload(); }} />}
    </AppShell>
  );
}
