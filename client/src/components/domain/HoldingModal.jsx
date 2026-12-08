// Add or edit one holding — FD, PMS, policy, bond… The form only asks what matters for that product.
import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { Modal } from '../ui/Overlay';
import { Field, Seg, Select } from '../ui/bits';
import { CATEGORY, FREQ, LABELS, PROVIDERS, fieldsFor, loanLabel } from '../../lib/holdings';

const NUM = ['invested', 'currentValue', 'sumAssured', 'premium', 'rate'];
const DATE = ['valueAsOf', 'startDate', 'maturityDate', 'renewalDate'];
const fromRow = (h) => ({
  productCode: h.product_code, provider: h.provider, plan: h.plan, reference: h.reference, invested: h.invested, currentValue: h.current_value,
  valueAsOf: h.value_as_of, sumAssured: h.sum_assured, premium: h.premium, premiumFreq: h.premium_freq, rate: h.rate,
  startDate: h.start_date, maturityDate: h.maturity_date, renewalDate: h.renewal_date, throughUs: h.through_us, status: h.status, notes: h.notes,
});

export default function HoldingModal({ investor, holding, onClose, onSaved }) {
  const cfg = useApi(() => api.get('/api/reviews/config'), []);
  const [f, setF] = useState(holding ? fromRow(holding) : { productCode: '', throughUs: true, status: 'active', premiumFreq: 'yearly' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const products = cfg.data?.products || [];
  const groups = useMemo(() => Object.entries(CATEGORY).map(([c, l]) => [l, products.filter((p) => p.category === c)]).filter(([, l]) => l.length), [products]);
  const fields = f.productCode ? fieldsFor(f.productCode) : [];
  const lbl = (k) => (f.productCode === 'loan_against_mf' && loanLabel[k]) || LABELS[k];

  const save = async () => {
    if (!f.productCode) return toast.error('Pick what the client holds');
    const body = { productCode: f.productCode, throughUs: !!f.throughUs, status: f.status, notes: f.notes || null };
    for (const k of fields) {
      const v = f[k];
      body[k] = v === '' || v === undefined || v === null ? null : NUM.includes(k) ? Number(v) : v;
    }
    try {
      if (holding) await api.patch(`/api/holdings/${holding.id}`, body);
      else await api.post(`/api/holdings/investor/${investor.id}`, body);
      toast.success(holding ? 'Holding updated' : 'Holding added'); onSaved?.(); onClose();
    } catch (e) { toast.error(e.message); }
  };
  const remove = async () => {
    if (!window.confirm('Remove this holding?')) return;
    try { await api.del(`/api/holdings/${holding.id}`); toast.success('Removed'); onSaved?.(); onClose(); } catch (e) { toast.error(e.message); }
  };

  return (
    <Modal title={`${holding ? 'Edit' : 'Add'} holding · ${investor.name}`} onClose={onClose}
      footer={<>
        {holding && <button className="btn btn-ghost" style={{ marginRight: 'auto', color: 'var(--red)' }} onClick={remove}><Trash2 />Remove</button>}
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-gold" onClick={save}>{holding ? 'Save' : 'Add holding'}</button>
      </>}>
      <Field label="What they hold">
        <select value={f.productCode} onChange={set('productCode')} autoFocus={!holding}>
          <option value="">Choose…</option>
          {groups.map(([l, list]) => <optgroup key={l} label={l}>{list.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</optgroup>)}
        </select>
      </Field>
      {f.productCode && (<>
        <div className="row2">
          {fields.map((k) => (
            <Field key={k} label={lbl(k)[0]} hint={lbl(k)[1] || undefined}>
              {k === 'premiumFreq' ? <Select value={f.premiumFreq || ''} onChange={set('premiumFreq')} options={FREQ} />
                : k === 'provider' && PROVIDERS[f.productCode] ? (<>
                  <input type="text" list="hold-prov" value={f.provider || ''} onChange={set('provider')} />
                  <datalist id="hold-prov">{PROVIDERS[f.productCode].map((p) => <option key={p} value={p} />)}</datalist></>)
                  : <input type={DATE.includes(k) ? 'date' : NUM.includes(k) ? 'number' : 'text'} inputMode={NUM.includes(k) ? 'decimal' : undefined}
                    value={f[k] ?? ''} onChange={set(k)} min={NUM.includes(k) ? 0 : undefined} step={k === 'rate' ? '0.01' : undefined} />}
            </Field>))}
        </div>
        <div className="row2">
          <Field label="Placed by"><Seg value={f.throughUs ? 'us' : 'else'} onChange={(v) => setF((x) => ({ ...x, throughUs: v === 'us' }))} options={[['us', 'UpperCrust'], ['else', 'Elsewhere']]} /></Field>
          <Field label="Status"><Seg value={f.status} onChange={set('status')} options={[['active', 'Active'], ['matured', 'Matured'], ['closed', 'Closed']]} /></Field>
        </div>
        <Field label="Notes"><textarea value={f.notes || ''} onChange={set('notes')} maxLength={1000} /></Field>
      </>)}
    </Modal>
  );
}
