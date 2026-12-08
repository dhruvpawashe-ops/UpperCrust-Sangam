import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fromLocalInput, label, toLocalInput } from '../../lib/formatters';
import { LEAD_PRODUCTS, LEAD_SOURCES } from '../../lib/labels';
import { Modal } from '../ui/Overlay';
import { Field, Select } from '../ui/bits';

export default function LeadModal({ lead, onClose, onSaved }) {
  const { user, isManager, salesPeople } = useAuth();
  const [f, setF] = useState({
    name: lead?.name || '', phone: lead?.phone || '', email: lead?.email || '', city: lead?.city || '', source: lead?.source || 'referral',
    expectedAmount: lead?.expected_amount ?? '', productInterest: lead?.product_interest || [], notes: lead?.notes || '',
    nextFollowupAt: lead?.next_followup_at ? toLocalInput(new Date(lead.next_followup_at)) : '', ownerId: lead?.owner_user_id || user.id,
  });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const toggle = (p) => setF((x) => ({ ...x, productInterest: x.productInterest.includes(p) ? x.productInterest.filter((y) => y !== p) : [...x.productInterest, p] }));
  const save = async () => {
    if (f.name.trim().length < 2) return toast.error('Name is required');
    const body = { name: f.name.trim(), phone: f.phone || null, email: f.email || null, city: f.city || null, source: f.source,
      expectedAmount: f.expectedAmount === '' ? null : Number(f.expectedAmount), productInterest: f.productInterest, notes: f.notes || null,
      nextFollowupAt: f.nextFollowupAt ? fromLocalInput(f.nextFollowupAt) : null, ownerId: f.ownerId };
    try {
      if (lead) await api.patch(`/api/leads/${lead.id}`, body); else await api.post('/api/leads', body);
      toast.success(lead ? 'Lead updated' : 'Lead added'); onSaved?.(); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={lead ? `Edit lead · ${lead.name}` : 'New lead'} onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save}>{lead ? 'Save' : 'Add lead'}</button></>}>
      <div className="g3">
        <Field label="Name"><input type="text" value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Phone"><input type="text" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Email"><input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="City"><input type="text" value={f.city} onChange={set('city')} /></Field>
        <Field label="Source"><Select value={f.source} onChange={set('source')} options={LEAD_SOURCES} /></Field>
        <Field label="Expected amount (₹)"><input type="number" min="0" value={f.expectedAmount} onChange={set('expectedAmount')} /></Field>
        <Field label="Next follow-up"><input type="datetime-local" value={f.nextFollowupAt} onChange={set('nextFollowupAt')} /></Field>
        {isManager() && <Field label="Owner"><Select value={f.ownerId} onChange={set('ownerId')} options={salesPeople.map((u) => [u.id, u.full_name])} /></Field>}
      </div>
      <Field label="Interested in"><div className="chips">{LEAD_PRODUCTS.map((p) => (
        <label key={p} className="chip"><input type="checkbox" checked={f.productInterest.includes(p)} onChange={() => toggle(p)} /><span>{label(p)}</span></label>))}</div></Field>
      <Field label="Notes"><textarea value={f.notes} onChange={set('notes')} /></Field>
    </Modal>
  );
}
