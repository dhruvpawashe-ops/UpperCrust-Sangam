// Editable client profile (KYC, contact, preferences). Sensitive fields are encrypted on the server.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { Field, Select } from '../ui/bits';

const OPT = {
  riskProfile: ['conservative', 'moderate', 'balanced', 'growth', 'aggressive'],
  kycStatus: ['verified', 'registered', 'on_hold', 'rejected', 'unknown'],
  nomineeStatus: ['registered', 'opted_out', 'pending', 'unknown'],
  preferredChannel: ['call', 'whatsapp', 'email', 'meeting'],
};

export default function ProfileForm({ inv, onSaved }) {
  const [f, setF] = useState({
    mobile: inv.mobile || '', email: inv.email || '', pan: '', dob: inv.dob || '', anniversary: inv.anniversary || '', city: inv.city || '',
    occupation: inv.occupation || '', riskProfile: inv.risk_profile || '', kycStatus: inv.kyc_status || '', nomineeStatus: inv.nominee_status || '',
    preferredChannel: inv.preferred_channel || '', profileNotes: inv.profile_notes || '', tags: (inv.tags || []).join(', '),
  });
  const [pan, setPan] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const nul = (v) => (v === '' || v === undefined ? null : v);
  const save = async () => {
    try {
      const body = { mobile: nul(f.mobile), email: nul(f.email), dob: nul(f.dob), anniversary: nul(f.anniversary), city: nul(f.city), occupation: nul(f.occupation),
        riskProfile: nul(f.riskProfile), kycStatus: nul(f.kycStatus), nomineeStatus: nul(f.nomineeStatus), preferredChannel: nul(f.preferredChannel),
        profileNotes: nul(f.profileNotes), tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean) };
      if (f.pan) body.pan = f.pan;
      const r = await api.patch(`/api/investors/${inv.id}`, body);
      toast.success('Profile saved'); onSaved?.(r);
    } catch (e) { toast.error(e.message); }
  };
  const reveal = async () => { try { setPan((await api.post(`/api/investors/${inv.id}/reveal-pan`)).pan || 'Not recorded'); } catch (e) { toast.error(e.message); } };
  return (
    <div className="panel">
      <div className="panel-t">Client profile</div>
      <div className="panel-sub">PAN, mobile and email are stored encrypted. Every PAN view is recorded in the audit trail.</div>
      <div className="g3">
        <Field label="Mobile"><input type="text" value={f.mobile} onChange={set('mobile')} placeholder="10-digit mobile" /></Field>
        <Field label="Email"><input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label={`PAN${inv.pan_last4 ? ` (…${inv.pan_last4})` : ''}`} hint={pan ? `PAN: ${pan}` : inv.pan_last4 ? <span className="link" onClick={reveal}>Show full PAN</span> : 'Not recorded'}>
          <input type="text" value={f.pan} onChange={set('pan')} placeholder="Enter to update" maxLength={10} style={{ textTransform: 'uppercase' }} />
        </Field>
        <Field label="Date of birth"><input type="date" value={f.dob} onChange={set('dob')} /></Field>
        <Field label="Anniversary"><input type="date" value={f.anniversary} onChange={set('anniversary')} /></Field>
        <Field label="City"><input type="text" value={f.city} onChange={set('city')} /></Field>
        <Field label="Occupation"><input type="text" value={f.occupation} onChange={set('occupation')} /></Field>
        <Field label="Risk profile"><Select value={f.riskProfile} onChange={set('riskProfile')} blank="—" options={OPT.riskProfile} /></Field>
        <Field label="Prefers"><Select value={f.preferredChannel} onChange={set('preferredChannel')} blank="—" options={OPT.preferredChannel} /></Field>
        <Field label="KYC"><Select value={f.kycStatus} onChange={set('kycStatus')} blank="—" options={OPT.kycStatus} /></Field>
        <Field label="Nominee"><Select value={f.nomineeStatus} onChange={set('nomineeStatus')} blank="—" options={OPT.nomineeStatus} /></Field>
        <Field label="Tags" hint="Comma separated"><input type="text" value={f.tags} onChange={set('tags')} /></Field>
      </div>
      <Field label="Notes for whoever handles this client next"><textarea value={f.profileNotes} onChange={set('profileNotes')} maxLength={2000} /></Field>
      <button className="btn btn-gold" onClick={save}>Save profile</button>
    </div>
  );
}
