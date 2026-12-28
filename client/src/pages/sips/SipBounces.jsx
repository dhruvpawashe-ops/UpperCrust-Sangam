// SIP bounces: one row per client, with why it bounced and the next step. Message, log the call, send ops a ticket,
// or mark it fixed — each row is also an action on the client's To-do, so nothing is tracked twice.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, LifeBuoy, PhoneCall } from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import KPICard from '../../components/ui/KPICard';
import Spinner from '../../components/ui/Spinner';
import DataTable from '../../components/ui/DataTable';
import WhatsApp from '../../components/ui/WhatsApp';
import { Notice, Seg, Tier } from '../../components/ui/bits';
import LogActivity from '../../components/domain/LogActivity';
import CloseAction from '../../components/domain/CloseAction';
import TicketModal from '../../components/domain/TicketModal';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { DRAFTS } from '../../lib/messages';
import { fc, fdate, num } from '../../lib/formatters';
import { useSipScope } from './useSipScope.jsx';

const WHO = { rm: ['RM to call', 'bdg-gold'], ops: ['Needs ops', 'bdg-amb'] };
const DONE = ['converted', 'lost', 'dismissed', 'expired'];

export default function SipBounces() {
  const nav = useNavigate();
  const { q, picker, manager } = useSipScope();
  const [show, setShow] = useState('open');
  const [modal, setModal] = useState(null);
  const { data, reload } = useApi(() => api.get('/api/sips/bounces', q), [q.userId]);
  if (!data) return <AppShell title="SIP bounces"><Spinner /></AppShell>;
  if (!data.period) return <AppShell title="SIP bounces"><Notice>No SIP transaction report loaded yet.</Notice></AppShell>;
  const open = data.rows.filter((r) => !DONE.includes(r.action?.status));
  const rows = show === 'open' ? open : data.rows;
  const opsCount = open.filter((r) => r.who === 'ops').length;
  const opp = (r) => ({ id: r.action.id, kind: 'alert', type: 'SIP_BOUNCE', investor: r.name, title: `SIP of ${fc(r.amount)} bounced: ${r.reason_group}` });
  const draft = (r) => DRAFTS.sipBounce(r);
  const ticket = (r) => ({
    category: 'sip_issue', priority: r.months > 1 ? 'high' : undefined, amount: r.amount, scheme: r.schemes?.split(', ')[0],
    subject: `SIP bounced — ${r.reason_group} — ${r.name}`.slice(0, 200),
    description: `SIP of ${fc(r.amount)} (${r.instalments} instalment${r.instalments > 1 ? 's' : ''}) bounced on ${fdate(r.last_date)}.\nBank: ${r.bank || '—'} · ${r.mode || ''}\nNJ reason: ${r.reason}\nSchemes: ${r.schemes}\n\n${r.step}`,
  });

  return (
    <AppShell title="SIP bounces" actions={picker}>
      <div className="cards c3">
        <KPICard label="Clients to sort out" value={num(open.length)} sub={`${fc(open.reduce((a, r) => a + Number(r.amount), 0))} missed`} variant="red" />
        <KPICard label="Bounced 2+ months" value={num(open.filter((r) => r.months > 1).length)} sub="call these first" variant="amb" />
        <KPICard label="Need ops help" value={num(opsCount)} sub="mandate, bank or KYC issues" />
      </div>
      <div className="toolbar">
        <Seg options={[['open', `To sort out (${open.length})`], ['all', `All (${data.rows.length})`]]} value={show} onChange={setShow} />
        <span className="small muted">Debits {fdate(data.period.from)} – {fdate(data.period.to)}</span>
      </div>
      <DataTable title="Bounced SIPs" sub="Repeat and big SIPs first" rows={rows} empty="No open bounces. 🎉" onRowClick={(r) => nav(`/clients/${r.id}`)}
        exportCols={[{ label: 'Mobile', value: (r) => r.mobile }, { label: 'NJ reason', value: (r) => r.reason }, { label: 'Next step', value: (r) => r.step }]}
        cols={[
          { key: 'name', label: 'Client', render: (r) => <><b>{r.name}</b> <Tier t={r.tier} /><div className="small muted">{r.schemes}</div></> },
          ...(manager ? [{ key: 'rm_name', label: 'RM' }] : []),
          { key: 'amount', label: 'Missed', align: 'r', sort: true, render: (r) => <>{fc(r.amount)}<div className="small muted">{r.instalments} instalment{r.instalments > 1 ? 's' : ''}</div></> },
          { key: 'reason_group', label: 'Why', sort: true, render: (r) => <><span className={`bdg ${WHO[r.who]?.[1] || 'bdg-gray'}`}>{r.reason_group}</span>
            {r.reason && r.reason_group === 'Other' && <div className="small muted" title={r.reason} style={{ maxWidth: 200, whiteSpace: 'normal' }}>{r.reason.length > 70 ? `${r.reason.slice(0, 70)}…` : r.reason}</div>}{r.months > 1 && <div className="small neg">{r.months} months running</div>}</> },
          { key: 'step', label: 'Next step', render: (r) => <span className="small">{r.step}</span> },
          { key: 'bank', label: 'Bank', render: (r) => <span className="small">{r.bank}<div className="muted">{fdate(r.last_date)}</div></span> },
          { key: 'act', label: '', noExport: true, render: (r) => (DONE.includes(r.action?.status) ? <span className="small muted" title={r.action.reason || undefined}>{r.action.system ? 'Sorted by Sangam' : 'Sorted'}{r.action.reason && <div>{r.action.reason}</div>}</span> : (
            <div className="btn-row" onClick={(e) => e.stopPropagation()}>
              <WhatsApp mobile={r.mobile} text={draft(r)} />
              <button className="btn btn-xs" onClick={() => setModal({ k: 'log', r })}><PhoneCall />Log</button>
              {r.who === 'ops' && <button className="btn btn-xs" onClick={() => setModal({ k: 'ticket', r })}><LifeBuoy />Ops ticket</button>}
              {r.action && <button className="btn btn-xs btn-green" onClick={() => setModal({ k: 'done', r })}><CheckCircle2 />Sorted</button>}
            </div>)) },
        ]} />
      {modal?.k === 'log' && <LogActivity investor={{ id: modal.r.id, name: modal.r.name }} opportunity={modal.r.action ? opp(modal.r) : undefined} onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.k === 'done' && <CloseAction opp={opp(modal.r)} status="converted" onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.k === 'ticket' && <TicketModal investor={{ id: modal.r.id, name: modal.r.name }} prefill={ticket(modal.r)} onClose={() => setModal(null)} onSaved={reload} />}
    </AppShell>
  );
}
