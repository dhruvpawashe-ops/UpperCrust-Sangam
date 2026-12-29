// Check-before-loading panel for NJ's Processed Transaction Detail report (purchases, STP, switches, redemptions, SWP).
import { useState } from 'react';
import toast from 'react-hot-toast';
import KPICard from '../ui/KPICard';
import DataTable from '../ui/DataTable';
import { api } from '../../lib/api';
import { fc, fdate, num } from '../../lib/formatters';

function Rejected({ batch, onDone }) {
  return (
    <div className="panel" style={{ borderColor: 'var(--red)' }}>
      <div className="panel-t">This transaction report can’t be loaded{batch.fileName ? ` · ${batch.fileName}` : ''}</div>
      <div className="panel-sub">Nothing was saved. Download the report again from NJ and upload it again.</div>
      {(batch.errors || []).slice(0, 20).map((e) => <div key={e} className="notice red">{e}</div>)}
      <div className="row" style={{ marginTop: 12 }}><button type="button" className="btn btn-gold" onClick={onDone}>Upload another file</button></div>
    </div>
  );
}

export default function TxnPreview({ batch, onDone }) {
  const [busy, setBusy] = useState(false);
  if (batch.status === 'rejected') return <Rejected batch={batch} onDone={onDone} />;
  const s = batch.summary;
  const act = async (what) => {
    setBusy(true);
    try {
      if (what === 'commit') {
        const r = await api.post(`/api/transactions/batches/${batch.id}/commit`);
        const found = [r.swp && `${num(r.swp)} SWP`, r.stpOut && `${num(r.stpOut)} STP out`].filter(Boolean).join(', ');
        toast.success(`Loaded ${num(r.inserted)} transactions${r.skipped ? ` · ${num(r.skipped)} were already in` : ''}${found ? ` · found ${found}` : ''}`, { duration: 7000 });
      } else { await api.post(`/api/transactions/batches/${batch.id}/discard`); toast.success('Discarded'); }
      onDone();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const side = { purchase: 'Purchase side', redemption: 'Redemption side', both: 'Purchases and redemptions' }[s.side] || '';
  return (
    <div className="panel" style={{ borderColor: 'var(--gold2)' }}>
      <div className="panel-t">Check before loading · {side} {fdate(s.from)} to {fdate(s.to)}</div>
      <div className="panel-sub">Each transaction is matched to a client by name (and family when two clients share a name). A transaction already loaded is skipped.</div>
      <div className="cards" style={{ marginTop: 8 }}>
        <KPICard label="Transactions" value={num(s.rows)} variant="gold" />
        <KPICard label="Money in" value={fc(s.amountIn)} variant="grn" />
        <KPICard label="Money out" value={fc(s.amountOut)} variant="red" />
        <KPICard label="Matched to clients" value={num(s.matched)} sub={s.unmatched ? `${num(s.unmatched)} not matched` : 'all matched'} variant="amb" />
      </div>
      {(batch.warnings || []).map((w) => <div key={w} className="notice">{w}</div>)}
      <DataTable title="What is in the file" flush rows={s.byKind || []}
        cols={[{ key: 'label', label: 'Kind' }, { key: 'n', label: 'Transactions', align: 'r', render: (r) => num(r.n) },
          { key: 'amount', label: 'Amount', align: 'r', render: (r) => <span className={r.direction === 'out' ? 'neg' : ''}>{fc(r.amount)}</span> }]} />
      {s.unmatchedNames?.length > 0 && <div className="small muted" style={{ marginTop: 8 }}>Not matched: {s.unmatchedNames.join(', ')}</div>}
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button className="btn btn-gold btn-lg" disabled={busy} onClick={() => act('commit')}>{busy ? 'Loading…' : 'Commit — load into Sangam'}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => act('discard')}>Discard</button>
      </div>
    </div>
  );
}
