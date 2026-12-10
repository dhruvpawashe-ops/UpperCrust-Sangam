// Move clients between RMs. Moves stick across NJ uploads until handed back to the NJ mapping.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowRightLeft } from 'lucide-react';
import DataTable, { Pager } from '../../components/ui/DataTable';
import Spinner from '../../components/ui/Spinner';
import { Field, Notice, Select, Tier } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fc, num, TIER_ORDER } from '../../lib/formatters';

const NJ = '__nj__';

export default function MoveClients() {
  const { data: people } = useApi(() => api.get('/api/cockpit/grid'), []);
  const [from, setFrom] = useState('');
  const [tier, setTier] = useState();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState(new Set());
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const unassigned = from === 'none';
  const { data, reload } = useApi(() => (from ? api.get('/api/investors', {
    ownerId: unassigned ? undefined : from, unassigned: unassigned ? 'true' : undefined, tier, q: q || undefined, segment: 'everyone', page, pageSize: 50, sort: 'aum',
  }) : Promise.resolve(null)), [from, tier, q, page]);

  const rms = (people?.rows || []).map((r) => [r.id, r.full_name]);
  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pageIds = (data?.rows || []).map((r) => r.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => picked.has(id));
  const name = (id) => rms.find((r) => r[0] === id)?.[1];

  const move = async (everything) => {
    if (!to) return toast.error('Choose who gets the clients');
    const n = everything ? data.total : picked.size;
    const target = to === NJ ? 'back to their NJ RM' : `to ${name(to)}`;
    if (!window.confirm(`Move ${num(n)} client${n === 1 ? '' : 's'} ${target}? Their open actions and tasks move too, and both RMs are told.`)) return;
    setBusy(true);
    try {
      const body = { toUserId: to === NJ ? null : to, reason: reason || undefined,
        ...(everything ? { matching: { ownerId: unassigned ? undefined : from, unassigned: unassigned || undefined, tier } } : { investorIds: [...picked] }) };
      const r = await api.post('/api/cockpit/reassign', body);
      toast.success(`${num(r.moved)} client${r.moved === 1 ? '' : 's'} moved`);
      setPicked(new Set()); reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  return (
    <>
      <Notice>A move stays in place when the next NJ report is uploaded, even if NJ still shows the old RM. Choose “Back to NJ mapping” to undo it.</Notice>
      <div className="panel">
        <div className="g3">
          <Field label="Whose clients"><Select value={from} onChange={(v) => { setFrom(v || ''); setPicked(new Set()); setPage(1); }} blank="Choose an RM"
            options={[['none', 'No RM (unassigned)'], ...rms]} /></Field>
          <Field label="Tier"><Select value={tier} onChange={(v) => { setTier(v); setPage(1); }} blank="All tiers" options={TIER_ORDER} /></Field>
          <Field label="Search"><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Name, PAN or mobile" /></Field>
        </div>
        <div className="g3" style={{ marginTop: 6 }}>
          <Field label="Move to"><Select value={to} onChange={(v) => setTo(v || '')} blank="Choose an RM"
            options={[[NJ, 'Back to NJ mapping'], ...rms.filter((r) => r[0] !== from)]} /></Field>
          <Field label="Reason (optional)"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. RM left, family consolidation" /></Field>
          <div className="btn-row" style={{ alignItems: 'flex-end' }}>
            <button className="btn btn-gold" disabled={busy || !picked.size} onClick={() => move(false)}><ArrowRightLeft />Move {picked.size || ''} picked</button>
            {data?.total > 0 && <button className="btn" disabled={busy} onClick={() => move(true)}>Move all {num(data.total)}</button>}
          </div>
        </div>
      </div>
      {!from ? null : !data ? <Spinner /> : (
        <DataTable title={`${num(data.total)} clients`} sub={picked.size ? `${picked.size} picked` : 'Tick the clients to move'} rows={data.rows} noExport
          cols={[
            { key: 'pick', label: <input type="checkbox" checked={allOnPage} onChange={() => setPicked((s) => { const n = new Set(s); pageIds.forEach((id) => (allOnPage ? n.delete(id) : n.add(id))); return n; })} />,
              render: (r) => <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} /> },
            { key: 'name', label: 'Client', render: (r) => <><b>{r.name}</b>{r.moved_by_admin && <span className="bdg bdg-blue" style={{ marginLeft: 6 }}>Moved</span>}<div className="small muted">{r.household}</div></> },
            { key: 'tier', label: 'Tier', render: (r) => <Tier t={r.tier} /> },
            { key: 'rm_name', label: 'RM now' },
            { key: 'total_aum', label: 'AUM', align: 'r', render: (r) => fc(r.total_aum) },
            { key: 'live_sip', label: 'Live SIP', align: 'r', render: (r) => fc(r.live_sip) },
          ]}
          footer={<Pager page={page} pageSize={50} total={data.total} onPage={setPage} />} />
      )}
    </>
  );
}
