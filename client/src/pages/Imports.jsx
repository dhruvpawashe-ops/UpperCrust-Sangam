// NJ data imports: upload → reconcile against the report's own totals → commit. Latest commit can be undone.
import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, LineChart, INK } from '../components/ui/Charts';
import { Status } from '../components/ui/bits';
import { Modal } from '../components/ui/Overlay';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { cr, fc, fdate, fdt, inr, num } from '../lib/formatters';

const money = (r) => (r.label.includes('₹') ? inr : num);

function Preview({ batch, onDone }) {
  const s = batch.summary;
  const [busy, setBusy] = useState(false);
  const bad = batch.errors.length > 0 || s.reconciliation?.some((r) => !r.ok);
  const act = async (what) => {
    setBusy(true);
    try {
      if (what === 'commit') {
        const r = await api.post(`/api/imports/${batch.id}/commit`);
        toast.success(`Loaded ${num(r.investors)} investors · ${num(r.opportunities.created)} new actions${r.rmLinking ? ` · ${r.rmLinking.linked} RM names linked` : ''}`, { duration: 6000 });
      } else { await api.post(`/api/imports/${batch.id}/discard`); toast.success('Discarded'); }
      onDone();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="panel" style={{ borderColor: bad ? 'var(--redbdr)' : 'var(--gold2)' }}>
      <div className="panel-t">Check before loading · report as of {fdate(s.asOn)} (FY {s.fy})</div>
      <div className="panel-sub">Sangam re-added every row and compared with the report's own Total line. Commit only when every line matches.</div>
      {batch.errors.map((e) => <div key={e} className="notice red">{e}</div>)}
      <div className="cards" style={{ marginTop: 8 }}>
        <KPICard label="Investors" value={num(s.rows)} sub={`${num(s.households)} families`} variant="gold" />
        <KPICard label="Total AUM" value={fc(s.totalAum)} sub={`MF ${fc(s.mfAum)}`} />
        <KPICard label="Live SIP" value={fc(s.liveSip)} variant="grn" />
        <KPICard label="New vs known" value={`${num(s.newInvestors)} / ${num(s.knownInvestors)}`} sub="new / already in Sangam" />
        <KPICard label="RM names" value={num(s.rmCodes)} sub={s.unmappedCodes.length ? `${num(s.unmappedCodes.length)} new — linked on commit` : 'all known'} variant="amb" />
      </div>
      {batch.warnings.map((w) => <div key={w} className="notice">{w}</div>)}
      <DataTable title="Reconciliation" flush rows={s.reconciliation || []}
        cols={[{ key: 'label', label: 'Column' }, { key: 'reported', label: 'Report total', align: 'r', render: (r) => money(r)(r.reported) },
          { key: 'computed', label: 'Sum of rows', align: 'r', render: (r) => money(r)(r.computed) }, { key: 'ok', label: '', render: (r) => (r.ok ? <span className="pos">✓ matches</span> : <span className="neg">✗ differs</span>) }]} />
      {s.unmappedCodes.length > 0 && (
        <DataTable title="New Partner / Employee names" flush rows={s.unmappedCodes}
          cols={[{ key: 'code', label: 'Name in NJ report' }, { key: 'house', label: 'Will become', render: (r) => (r.house ? <span className="amb">House account (no RM)</span> : <span className="pos">RM login</span>) },
            { key: 'investors', label: 'Investors', align: 'r', render: (r) => num(r.investors) }, { key: 'aum', label: 'AUM', align: 'r', render: (r) => fc(r.aum) }]} />
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn btn-gold btn-lg" disabled={busy || bad} onClick={() => act('commit')}>{busy ? 'Loading…' : 'Commit — load into Sangam'}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => act('discard')}>Discard</button>
      </div>
    </div>
  );
}

export default function Imports() {
  const nav = useNavigate();
  const { can } = useAuth();
  const file = useRef(null);
  const [busy, setBusy] = useState(false);
  const [staged, setStaged] = useState(null);
  const [revert, setRevert] = useState(null);
  const { data, reload } = useApi(() => api.get('/api/imports'), []);
  const manage = can('imports.manage');
  const upload = async (f) => {
    if (!f) return;
    const fd = new FormData(); fd.append('file', f);
    setBusy(true);
    try { setStaged(await api.post('/api/imports', fd)); reload(); } catch (e) { toast.error(e.message); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  };
  const doRevert = async () => {
    try { await api.post(`/api/imports/${revert.id}/revert`); toast.success('Import undone — data is back to the previous report'); setRevert(null); reload(); } catch (e) { toast.error(e.message); }
  };
  const committed = (data || []).filter((b) => b.status === 'committed').sort((a, b) => a.as_on_date.localeCompare(b.as_on_date));
  const latest = committed[committed.length - 1];
  const pendingBatch = !staged && (data || []).find((b) => b.status === 'validated');

  return (
    <AppShell title="NJ data upload" subtitle="Business Insight Report — Financial Year Wise (.xls / .xlsx)">
      {manage && !staged && (
        <div className="panel" style={{ textAlign: 'center', padding: 28, borderStyle: 'dashed', cursor: 'pointer' }} onClick={() => file.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files[0]); }}>
          <div className="empty-ico" style={{ margin: '0 auto' }}><UploadCloud /></div>
          <div style={{ fontWeight: 600, marginTop: 4 }}>{busy ? 'Reading the report…' : 'Drop the NJ report here, or click to choose'}</div>
          <div className="small muted">Nothing changes until you check the reconciliation and press Commit.</div>
          <input ref={file} type="file" accept=".xls,.xlsx" hidden onChange={(e) => upload(e.target.files[0])} />
        </div>
      )}
      {pendingBatch && manage && <div className="notice">A staged upload from {fdt(pendingBatch.uploaded_at)} is waiting. <span className="link" onClick={() => setStaged(pendingBatch)}>Review it</span></div>}
      {staged && <Preview batch={staged} onDone={() => { setStaged(null); reload(); }} />}
      {!data ? <Spinner /> : (<>
        {committed.length > 1 && (
          <ChartCard title="Firm book across uploads" height={200}>
            <LineChart labels={committed.map((b) => fdate(b.as_on_date))} series={[{ label: 'AUM (₹ Cr)', data: committed.map((b) => cr(b.summary.totalAum)) }, { label: 'Live SIP (₹ L)', data: committed.map((b) => b.summary.liveSip / 1e5), color: INK }]}
              format={(v) => `₹${Number(v).toFixed(0)} Cr`} rightFormat={(v) => `₹${Number(v).toFixed(0)} L`} />
          </ChartCard>
        )}
        <DataTable title="Upload history" rows={data} empty="No reports uploaded yet."
          cols={[
            { key: 'as_on_date', label: 'Report date', render: (b) => <b>{fdate(b.as_on_date)}</b> },
            { key: 'file_name', label: 'File', render: (b) => <span className="small">{b.file_name}</span> },
            { key: 'status', label: 'Status', render: (b) => <Status s={b.status} /> },
            { key: 'row_count', label: 'Investors', align: 'r', render: (b) => num(b.row_count) },
            { key: 'aum', label: 'AUM', align: 'r', render: (b) => fc(b.summary?.totalAum) },
            { key: 'changes', label: 'Result', render: (b) => (b.summary?.commit ? <span className="small">{num(b.summary.commit.created)} new · {num(b.summary.commit.updated)} updated · {num(b.summary.commit.events)} changes · {num(b.summary.commit.opportunities?.created)} actions</span> : '—') },
            { key: 'uploaded_by', label: 'By', render: (b) => <span className="small">{b.committed_by || b.uploaded_by}<div className="muted">{fdt(b.committed_at || b.uploaded_at)}</div></span> },
            { key: 'x', label: '', render: (b) => (manage && latest && b.id === latest.id ? <button className="btn btn-ghost btn-xs" onClick={() => setRevert(b)}>Undo</button> : null) },
          ]} />
        {latest && <div className="small muted">Latest data: {fdate(latest.as_on_date)}. <span className="link" onClick={() => nav('/today')}>See what changed →</span></div>}
      </>)}
      {revert && (
        <Modal title={`Undo the ${fdate(revert.as_on_date)} import?`} onClose={() => setRevert(null)}
          footer={<><button className="btn btn-ghost" onClick={() => setRevert(null)}>Keep it</button><button className="btn btn-red" onClick={doRevert}>Undo import</button></>}>
          <p>Investor figures go back to the previous report. Actions this upload created that nobody has worked on are closed, and actions it auto-closed are reopened. Interactions, reviews and tickets are kept.</p>
        </Modal>
      )}
    </AppShell>
  );
}
