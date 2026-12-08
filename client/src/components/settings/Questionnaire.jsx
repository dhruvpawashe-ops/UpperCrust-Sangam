// Quarterly review questionnaire and product checklist.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { label } from '../../lib/formatters';
import DataTable from '../ui/DataTable';
import { Modal } from '../ui/Overlay';
import { Field, Select } from '../ui/bits';
import Spinner from '../ui/Spinner';

const KINDS = ['text', 'textarea', 'select', 'multiselect', 'rating', 'yesno', 'amount', 'date'];
const CATS = ['protection', 'investment', 'fixed_income', 'retirement', 'estate', 'other'];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'q$1').slice(0, 39);

function QuestionModal({ q, onClose, onSaved }) {
  const [f, setF] = useState({ prompt: q?.prompt || '', help: q?.help || '', kind: q?.kind || 'textarea', options: (q?.options || []).join('\n'), required: q?.required ?? false, sort: q?.sort ?? 100 });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const save = async () => {
    const options = f.options.split('\n').map((o) => o.trim()).filter(Boolean);
    try {
      if (q) await api.patch(`/api/reviews/questions/${q.id}`, { prompt: f.prompt, help: f.help, required: f.required, sort: Number(f.sort), options });
      else await api.post('/api/reviews/questions', { code: slug(f.prompt), prompt: f.prompt, help: f.help || undefined, kind: f.kind, options, required: f.required, sort: Number(f.sort) });
      toast.success('Saved'); onSaved(); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={q ? 'Edit question' : 'Add question'} onClose={onClose} footer={<button className="btn btn-gold" onClick={save}>Save</button>}>
      <Field label="Question"><input type="text" value={f.prompt} onChange={set('prompt')} /></Field>
      <Field label="Help text"><input type="text" value={f.help} onChange={set('help')} /></Field>
      <div className="row2">
        <Field label="Answer type">{q ? <b>{label(q.kind)}</b> : <Select value={f.kind} onChange={set('kind')} options={KINDS} />}</Field>
        <Field label="Order"><input type="number" value={f.sort} onChange={set('sort')} /></Field>
      </div>
      {['select', 'multiselect'].includes(f.kind) && <Field label="Choices (one per line)"><textarea value={f.options} onChange={set('options')} /></Field>}
      <label className="chk"><input type="checkbox" checked={f.required} onChange={(e) => setF({ ...f, required: e.target.checked })} /> Required</label>
    </Modal>
  );
}

export default function Questionnaire() {
  const { data, reload } = useApi(() => api.get('/api/reviews/config', { all: '1' }), []);
  const [modal, setModal] = useState(null);
  const [p, setP] = useState({ name: '', category: 'protection' });
  if (!data) return <Spinner />;
  const toggleQ = async (q) => { try { await api.patch(`/api/reviews/questions/${q.id}`, { isActive: !q.is_active }); reload(); } catch (e) { toast.error(e.message); } };
  const putP = async (body) => { try { await api.put('/api/reviews/products', body); toast.success('Saved'); reload(); } catch (e) { toast.error(e.message); } };
  return (<div className="g2">
    <DataTable title="Review questions" actions={<button className="btn btn-gold btn-sm" onClick={() => setModal({})}>+ Question</button>} rows={data.questions}
      cols={[
        { key: 'sort', label: '#' }, { key: 'prompt', label: 'Question', render: (q) => <><b>{q.prompt}</b>{q.required && <span className="neg"> *</span>}<div className="small muted">{label(q.kind)}</div></> },
        { key: 'is_active', label: 'On', render: (q) => <input type="checkbox" checked={q.is_active} onChange={() => toggleQ(q)} style={{ width: 16 }} /> },
        { key: 'x', label: '', render: (q) => <button className="btn btn-ghost btn-xs" onClick={() => setModal({ q })}>Edit</button> },
      ]} />
    <div>
      <DataTable title="Products checklist" rows={data.products}
        cols={[{ key: 'name', label: 'Product' }, { key: 'category', label: 'Group', render: (x) => label(x.category) },
          { key: 'is_active', label: 'On', render: (x) => <input type="checkbox" checked={x.is_active} onChange={() => putP({ code: x.code, name: x.name, category: x.category, isActive: !x.is_active })} style={{ width: 16 }} /> }]} />
      <div className="toolbar"><input type="text" placeholder="New product name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} style={{ maxWidth: 220 }} />
        <Select value={p.category} onChange={(v) => setP({ ...p, category: v })} options={CATS} />
        <button className="btn btn-gold btn-sm" onClick={() => { putP({ code: slug(p.name), name: p.name.trim(), category: p.category }); setP({ ...p, name: '' }); }}>Add product</button></div>
    </div>
    {modal && <QuestionModal q={modal.q} onClose={() => setModal(null)} onSaved={reload} />}
  </div>);
}
