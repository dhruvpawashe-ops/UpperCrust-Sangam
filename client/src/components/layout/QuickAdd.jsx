// "+ New" in the header: the five things people do most, one click away from any page.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarCheck, LifeBuoy, ListChecks, PhoneCall, Plus, Sparkles } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { Modal } from '../ui/Overlay';
import { Field } from '../ui/bits';
import InvestorPicker from '../domain/InvestorPicker';
import LogActivity from '../domain/LogActivity';
import TaskModal from '../domain/TaskModal';
import TicketModal from '../domain/TicketModal';
import LeadModal from '../domain/LeadModal';

function PickClient({ title, onPick, onClose }) {
  const [inv, setInv] = useState(null);
  return (
    <Modal title={title} onClose={onClose} footer={<button className="btn btn-gold" disabled={!inv} onClick={() => onPick(inv)}>Continue</button>}>
      <Field label="Which client?"><InvestorPicker value={inv} onChange={setInv} /></Field>
    </Modal>
  );
}

export default function QuickAdd() {
  const { can } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [m, setM] = useState(null);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const sales = can('sales.work');
  const items = [
    sales && ['log', PhoneCall, 'Log a call or meeting'],
    sales && ['review', CalendarCheck, 'Record a quarterly review'],
    ['task', ListChecks, 'New task'],
    sales && ['lead', Sparkles, 'New lead'],
    can('tickets.raise') && ['ticket', LifeBuoy, 'Raise a ticket'],
  ].filter(Boolean);
  const choose = (k) => { setOpen(false); setM({ k }); };
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button className="btn btn-gold qa" data-tour="new" onClick={() => setOpen((o) => !o)} aria-label="New"><Plus /><span className="lbl">New</span></button>
      {open && (
        <div className="notif" style={{ width: 280 }}>
          {items.map(([k, Icon, t]) => <div key={k} className="n" style={{ display: 'flex', gap: 10, alignItems: 'center' }} onClick={() => choose(k)}><Icon size={17} color="var(--gold)" />{t}</div>)}
        </div>
      )}
      {m?.k === 'log' && !m.inv && <PickClient title="Log a call or meeting" onClose={() => setM(null)} onPick={(inv) => setM({ k: 'log', inv })} />}
      {m?.k === 'log' && m.inv && <LogActivity investor={m.inv} onClose={() => setM(null)} />}
      {m?.k === 'review' && <PickClient title="Record a quarterly review" onClose={() => setM(null)} onPick={(inv) => { setM(null); nav(`/reviews/new/${inv.id}`); }} />}
      {m?.k === 'task' && <TaskModal onClose={() => setM(null)} />}
      {m?.k === 'lead' && <LeadModal onClose={() => setM(null)} />}
      {m?.k === 'ticket' && <TicketModal onClose={() => setM(null)} onSaved={(t) => nav(`/requests/${t.id}`)} />}
    </div>
  );
}
