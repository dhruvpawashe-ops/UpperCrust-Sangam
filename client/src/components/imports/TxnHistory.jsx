// History of transaction reports. An admin can undo any loaded file.
import { useState } from 'react';
import toast from 'react-hot-toast';
import DataTable from '../ui/DataTable';
import { Status } from '../ui/bits';
import { Modal } from '../ui/Overlay';
import { api } from '../../lib/api';
import { fc, fdate, fdt, num } from '../../lib/formatters';

const SIDE = { purchase: 'Purchases', redemption: 'Redemptions', both: 'Both' };

export default function TxnHistory({ rows, canRevert, onChange }) {
  const [undo, setUndo] = useState(null);
  const doUndo = async () => {
    try { await api.post(`/api/transactions/batches/${undo.id}/revert`); toast.success('Report undone'); setUndo(null); onChange(); } catch (e) { toast.error(e.message); }
  };
  return (<>
    <DataTable title="Transaction reports" rows={rows} empty="No transaction report loaded yet. Download the Processed Transaction Detail report from NJ, both the purchase and the redemption side."
      cols={[
        { key: 'period_to', label: 'Period', render: (b) => <b>{fdate(b.period_from)} – {fdate(b.period_to)}</b> },
        { key: 'side', label: 'Side', render: (b) => SIDE[b.side] || '—' },
        { key: 'file_name', label: 'File', render: (b) => <span className="small">{b.file_name}</span> },
        { key: 'status', label: 'Status', render: (b) => <Status s={b.status} /> },
        { key: 'n', label: 'Transactions', align: 'r', render: (b) => num(b.summary?.rows) },
        { key: 'o', label: 'Money out', align: 'r', render: (b) => fc(b.summary?.amountOut) },
        { key: 'r', label: 'Result', render: (b) => (b.summary?.commit ? <span className="small">{num(b.summary.commit.inserted)} loaded · {num(b.summary.commit.skipped)} already in</span> : '—') },
        { key: 'u', label: 'By', render: (b) => <span className="small">{b.uploaded_by}<div className="muted">{fdt(b.committed_at || b.uploaded_at)}</div></span> },
        { key: 'x', label: '', render: (b) => (canRevert && b.status === 'committed' ? <button className="btn btn-ghost btn-xs" onClick={() => setUndo(b)}>Undo</button> : null) },
      ]} />
    {undo && (
      <Modal title="Undo this transaction report?" onClose={() => setUndo(null)}
        footer={<><button className="btn btn-ghost" onClick={() => setUndo(null)}>Keep it</button><button className="btn btn-red" onClick={doUndo}>Undo report</button></>}>
        <p>The transactions this file added are removed from the Transactions page. You can load it again later.</p>
      </Modal>)}
  </>);
}
