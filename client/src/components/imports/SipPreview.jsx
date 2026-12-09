// Check-before-loading panel for the NJ SIP transaction report (processed and bounced instalments).
import { useState } from 'react';
import toast from 'react-hot-toast';
import KPICard from '../ui/KPICard';
import DataTable from '../ui/DataTable';
import { api } from '../../lib/api';
import { fc, fdate, num } from '../../lib/formatters';

export default function SipPreview({ batch, onDone }) {
  const s = batch.summary;
  const [busy, setBusy] = useState(false);
  const act = async (what) => {
    setBusy(true);
    try {
      if (what === 'commit') {
        const r = await api.post(`/api/sips/batches/${batch.id}/commit`);
        toast.success(`Loaded ${num(r.inserted)} transactions · ${num(r.actions?.created || 0)} bounce calls added for RMs`, { duration: 6000 });
      } else { await api.post(`/api/sips/batches/${batch.id}/discard`); toast.success('Discarded'); }
      onDone();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="panel" style={{ borderColor: 'var(--gold2)' }}>
      <div className="panel-t">Check before loading · SIP report {fdate(s.from)} to {fdate(s.to)}</div>
      <div className="panel-sub">Each transaction is matched to a client by UCC, then by name. A transaction already loaded is skipped, so overlapping reports never double count.</div>
      <div className="cards" style={{ marginTop: 8 }}>
        <KPICard label="SIP instalments" value={num(s.sipInstalments)} sub={fc(s.sipAmount)} variant="gold" />
        <KPICard label="Bounced" value={num(s.bounced)} sub={fc(s.bouncedAmount)} variant="red" />
        <KPICard label="Matched" value={num(s.matchedByUcc + s.matchedByName)} sub={`${num(s.matchedByUcc)} by UCC · ${num(s.matchedByName)} by name`} variant="grn" />
        <KPICard label="Not matched" value={num(s.unmatched)} sub={s.alreadyLoaded ? `${num(s.alreadyLoaded)} already loaded` : 'kept as unassigned'} variant="amb" />
      </div>
      {(batch.warnings || []).map((w) => <div key={w} className="notice">{w}</div>)}
      {s.byReason?.length > 0 && <DataTable title="Why SIPs bounced" flush rows={s.byReason.map(([reason, n]) => ({ reason, n }))}
        cols={[{ key: 'reason', label: 'Reason' }, { key: 'n', label: 'Instalments', align: 'r', render: (r) => num(r.n) }]} />}
      {s.unmatchedNames?.length > 0 && <div className="small muted" style={{ marginTop: 8 }}>Not matched: {s.unmatchedNames.join(', ')}</div>}
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button className="btn btn-gold btn-lg" disabled={busy} onClick={() => act('commit')}>{busy ? 'Loading…' : 'Commit — load into Sangam'}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => act('discard')}>Discard</button>
      </div>
    </div>
  );
}
