// NJ data upload: one drop box for all three NJ reports — Investor List (the master client list), Business Insight
// and the SIP transaction report. Each is checked before it is loaded, and the latest load of each can be undone.
import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, LineChart, INK } from '../components/ui/Charts';
import { Status } from '../components/ui/bits';
import { Modal } from '../components/ui/Overlay';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { cr, fc, fdate, fdt, num } from '../lib/formatters';
import ReportPreview from '../components/imports/ReportPreview';
import SipPreview from '../components/imports/SipPreview';
import SipHistory from '../components/imports/SipHistory';
import CrossCheck from '../components/imports/CrossCheck';

export default function Imports() {
  const nav = useNavigate();
  const { can } = useAuth();
  const file = useRef(null);
  const [busy, setBusy] = useState(false);
  const [staged, setStaged] = useState(null);
  const [revert, setRevert] = useState(null);
  const { data, reload } = useApi(() => api.get('/api/imports'), []);
  const sips = useApi(() => api.get('/api/sips/batches'), []);
  const reloadAll = () => { reload(); sips.reload(); };
  const manage = can('imports.manage');
  const upload = async (f) => {
    if (!f) return;
    const fd = new FormData(); fd.append('file', f);
    setBusy(true);
    try { setStaged(await api.post('/api/imports', fd)); reloadAll(); } catch (e) { toast.error(e.message); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  };
  const doRevert = async () => {
    try { await api.post(`/api/imports/${revert.id}/revert`); toast.success('Import undone — data is back to the previous report'); setRevert(null); reload(); } catch (e) { toast.error(e.message); }
  };
  const committed = (data || []).filter((b) => b.status === 'committed').sort((a, b) => a.as_on_date.localeCompare(b.as_on_date));
  const latest = committed[committed.length - 1];
  const pendingBatch = !staged && ((data || []).find((b) => b.status === 'validated')
    || (sips.data || []).map((b) => ({ ...b, kind: 'sip_report', warnings: b.summary?.warnings })).find((b) => b.status === 'validated'));
  const hasList = committed.some((b) => b.source === 'nj_investor_list');

  return (
    <AppShell title="NJ data upload" subtitle="Investor List, SIP report or Business Insight — Sangam knows which one you dropped">
      {manage && !staged && (
        <div className="panel" style={{ textAlign: 'center', padding: 28, borderStyle: 'dashed', cursor: 'pointer' }} onClick={() => file.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files[0]); }}>
          <div className="empty-ico" style={{ margin: '0 auto' }}><UploadCloud /></div>
          <div style={{ fontWeight: 600, marginTop: 4 }}>{busy ? 'Reading the report…' : 'Drop an NJ report here, or click to choose'}</div>
          <div className="small muted">Each month: Investor List first, then the SIP report. Nothing changes until you check and press Commit.</div>
          <input ref={file} type="file" accept=".xls,.xlsx" hidden onChange={(e) => upload(e.target.files[0])} />
        </div>
      )}
      {hasList && <div className="notice">The Investor List is the master client report. A Business Insight upload is now a cross-check: Sangam compares it with the book and shows every difference, without changing anything.</div>}
      {pendingBatch && manage && <div className="notice">A staged upload from {fdt(pendingBatch.uploaded_at)} is waiting. <span className="link" onClick={() => setStaged(pendingBatch)}>Review it</span></div>}
      {staged && (staged.kind === 'sip_report'
        ? <SipPreview batch={staged} onDone={() => { setStaged(null); reloadAll(); }} />
        : staged.status === 'checked'
          ? <CrossCheck batch={staged} onDone={() => { setStaged(null); reloadAll(); }} />
          : <ReportPreview batch={staged} onDone={() => { setStaged(null); reloadAll(); }} />)}
      {!data ? <Spinner /> : (<>
        {committed.length > 1 && (
          <ChartCard title="Firm book across uploads" height={200}>
            <LineChart labels={committed.map((b) => fdate(b.as_on_date))} series={[{ label: 'AUM (₹ Cr)', data: committed.map((b) => cr(b.summary.totalAum)) }, { label: 'Live SIP (₹ L)', data: committed.map((b) => b.summary.liveSip / 1e5), color: INK }]}
              format={(v) => `₹${Number(v).toFixed(0)} Cr`} rightFormat={(v) => `₹${Number(v).toFixed(0)} L`} />
          </ChartCard>
        )}
        <DataTable title="Client reports" rows={data} empty="No reports uploaded yet."
          cols={[
            { key: 'as_on_date', label: 'Report date', render: (b) => <b>{fdate(b.as_on_date)}</b> },
            { key: 'file_name', label: 'File', render: (b) => <span className="small">{b.source === 'nj_investor_list' ? 'Investor List' : b.status === 'checked' ? 'Business Insight · cross-check' : 'Business Insight'}<div className="muted">{b.file_name}</div></span> },
            { key: 'status', label: 'Status', render: (b) => <Status s={b.status} /> },
            { key: 'row_count', label: 'Investors', align: 'r', render: (b) => num(b.row_count) },
            { key: 'aum', label: 'AUM', align: 'r', render: (b) => (b.status === 'checked' ? '—' : fc(b.summary?.totalAum)) },
            { key: 'changes', label: 'Result', render: (b) => (b.status === 'checked' ? <span className="small link" onClick={() => setStaged(b)}>{num(b.summary?.rmDiff)} RM · {num(b.summary?.sipDiff)} SIP · {num(b.summary?.missing)} missing — view</span> : b.summary?.commit ? <span className="small">{num(b.summary.commit.created)} new · {num(b.summary.commit.updated)} updated · {num(b.summary.commit.events)} changes · {num(b.summary.commit.opportunities?.created)} actions</span> : '—') },
            { key: 'uploaded_by', label: 'By', render: (b) => <span className="small">{b.committed_by || b.uploaded_by}<div className="muted">{fdt(b.committed_at || b.uploaded_at)}</div></span> },
            { key: 'x', label: '', render: (b) => (manage && latest && b.id === latest.id ? <button className="btn btn-ghost btn-xs" onClick={() => setRevert(b)}>Undo</button> : null) },
          ]} />
        <SipHistory rows={sips.data || []} manage={manage} canRevert={can('users.manage')} onChange={reloadAll} />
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
