// Investor List / Business Insight uploads. The latest committed client report can be undone.
import { useState } from 'react';
import toast from 'react-hot-toast';
import DataTable from '../ui/DataTable';
import { Status } from '../ui/bits';
import { Modal } from '../ui/Overlay';
import { api } from '../../lib/api';
import { fc, fdate, fdt, num } from '../../lib/formatters';

export default function ClientReportTable({ title, rows, latestId, manage, onOpen, onChange }) {
  const [revert, setRevert] = useState(null);
  const doRevert = async () => {
    try { await api.post(`/api/imports/${revert.id}/revert`); toast.success('Import undone — data is back to the previous report'); setRevert(null); onChange(); } catch (e) { toast.error(e.message); }
  };
  return (<>
    <DataTable title={title} rows={rows} empty="Nothing uploaded yet."
      cols={[
        { key: 'as_on_date', label: 'Report date', render: (b) => <b>{fdate(b.as_on_date)}</b> },
        { key: 'file_name', label: 'File', render: (b) => <span className="small">{b.file_name}</span> },
        { key: 'status', label: 'Status', render: (b) => <Status s={b.status} text={b.status === 'checked' ? 'Cross-checked' : undefined} /> },
        { key: 'row_count', label: 'Investors', align: 'r', render: (b) => num(b.row_count) },
        { key: 'aum', label: 'AUM', align: 'r', render: (b) => (b.status === 'checked' ? '—' : fc(b.summary?.totalAum)) },
        { key: 'changes', label: 'Result', render: (b) => (b.status === 'checked'
          ? <span className="small link" onClick={() => onOpen(b)}>{num(b.summary?.rmDiff)} RM · {num(b.summary?.sipDiff)} SIP · {num(b.summary?.missing)} missing — view</span>
          : b.summary?.commit ? <span className="small">{num(b.summary.commit.created)} new · {num(b.summary.commit.updated)} updated · {num(b.summary.commit.events)} changes · {num(b.summary.commit.opportunities?.created)} actions</span> : '—') },
        { key: 'uploaded_by', label: 'By', render: (b) => <span className="small">{b.committed_by || b.uploaded_by}<div className="muted">{fdt(b.committed_at || b.uploaded_at)}</div></span> },
        { key: 'x', label: '', render: (b) => (manage && b.id === latestId ? <button className="btn btn-ghost btn-xs" onClick={() => setRevert(b)}>Undo</button> : null) },
      ]} />
    {revert && (
      <Modal title={`Undo the ${fdate(revert.as_on_date)} import?`} onClose={() => setRevert(null)}
        footer={<><button className="btn btn-ghost" onClick={() => setRevert(null)}>Keep it</button><button className="btn btn-red" onClick={doRevert}>Undo import</button></>}>
        <p>Investor figures go back to the previous report. Actions this upload created that nobody has worked on are closed, and actions it auto-closed are reopened. Interactions, reviews and tickets are kept.</p>
      </Modal>)}
  </>);
}
