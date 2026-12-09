// History of SIP transaction reports. The latest one can be undone by an admin.
import { useState } from 'react';
import toast from 'react-hot-toast';
import DataTable from '../ui/DataTable';
import { Status } from '../ui/bits';
import { Modal } from '../ui/Overlay';
import { api } from '../../lib/api';
import { fc, fdate, fdt, num } from '../../lib/formatters';

export default function SipHistory({ rows, canRevert, onChange }) {
  const [undo, setUndo] = useState(null);
  const latest = rows.find((b) => b.status === 'committed');
  const doUndo = async () => {
    try { await api.post(`/api/sips/batches/${undo.id}/revert`); toast.success('SIP report undone'); setUndo(null); onChange(); } catch (e) { toast.error(e.message); }
  };
  return (<>
    <DataTable title="SIP reports" rows={rows} empty="No SIP report loaded yet. Upload the NJ SIP transaction report after the Investor List."
      cols={[
        { key: 'period_to', label: 'Period', render: (b) => <b>{fdate(b.period_from)} – {fdate(b.period_to)}</b> },
        { key: 'file_name', label: 'File', render: (b) => <span className="small">{b.file_name}</span> },
        { key: 'status', label: 'Status', render: (b) => <Status s={b.status} /> },
        { key: 'n', label: 'SIP instalments', align: 'r', render: (b) => num(b.summary?.sipInstalments) },
        { key: 'b', label: 'Bounced', align: 'r', render: (b) => <>{num(b.summary?.bounced)}<div className="small muted">{fc(b.summary?.bouncedAmount)}</div></> },
        { key: 'r', label: 'Result', render: (b) => (b.summary?.commit ? <span className="small">{num(b.summary.commit.inserted)} loaded · {num(b.summary.commit.skipped)} skipped · {num(b.summary.commit.actions?.created)} calls</span> : '—') },
        { key: 'u', label: 'By', render: (b) => <span className="small">{b.uploaded_by}<div className="muted">{fdt(b.committed_at || b.uploaded_at)}</div></span> },
        { key: 'x', label: '', render: (b) => (canRevert && latest && b.id === latest.id ? <button className="btn btn-ghost btn-xs" onClick={() => setUndo(b)}>Undo</button> : null) },
      ]} />
    {undo && (
      <Modal title="Undo this SIP report?" onClose={() => setUndo(null)}
        footer={<><button className="btn btn-ghost" onClick={() => setUndo(null)}>Keep it</button><button className="btn btn-red" onClick={doUndo}>Undo SIP report</button></>}>
        <p>Its transactions are removed. Bounce calls it created that nobody has worked on are closed. Calls RMs already logged are kept.</p>
      </Modal>)}
  </>);
}
