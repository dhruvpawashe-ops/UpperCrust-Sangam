// Settings → Milestones: which achievements Sangam posts on the team feed by itself, and at what amounts.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import Spinner from '../ui/Spinner';
import { Notice } from '../ui/bits';

const trim = (x) => x.toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const showAmount = (n, unit) => {
  if (unit !== 'money') return Number(n).toLocaleString('en-IN');
  if (n >= 1e7) return `₹${trim(n / 1e7)} Cr`;
  if (n >= 1e5) return `₹${trim(n / 1e5)} L`;
  if (n >= 1e3) return `₹${trim(n / 1e3)}k`;
  return `₹${n}`;
};
// What the edit box shows: no thousands separators, so commas only ever separate amounts.
const editText = (steps, unit) => steps.map((n) => showAmount(n, unit).replace(/₹|,/g, '')).join(', ');
// "10 Cr, 25 Cr, 50L, 25k, 8000" → rupees. Plain numbers for counts.
export function parseAmounts(text, unit) {
  const mult = { cr: 1e7, crore: 1e7, l: 1e5, lakh: 1e5, lac: 1e5, k: 1e3 };
  const out = [];
  for (const part of text.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const m = part.replace(/₹|,/g, '').match(/^(\d+(?:\.\d+)?)\s*([a-z]*)$/i);
    if (!m) return null;
    const u = m[2].toLowerCase();
    if (u && (unit !== 'money' || !mult[u])) return null;
    out.push(Number(m[1]) * (u ? mult[u] : 1));
  }
  return out.length ? out : null;
}

function Rule({ r, onSaved }) {
  const [edit, setEdit] = useState(null);
  const save = async (body) => {
    try { await api.patch(`/api/milestones/rules/${r.code}`, body); onSaved(); return true; } catch (e) { toast.error(e.message); return false; }
  };
  const saveSteps = async () => {
    const steps = parseAmounts(edit, r.unit);
    if (!steps) { toast.error(r.unit === 'money' ? 'Write amounts like 10 Cr, 25 Cr or 50 L, separated by commas' : 'Write whole numbers separated by commas'); return; }
    if (await save({ steps })) { setEdit(null); toast.success('Saved'); }
  };
  const single = r.defaults?.length === 1;
  return (
    <div className={`ms-rule${r.enabled ? '' : ' off'}`}>
      <label className="ms-switch" title={r.enabled ? 'Switch off' : 'Switch on'}>
        <input type="checkbox" checked={r.enabled} onChange={() => save({ enabled: !r.enabled })} aria-label={`${r.label}: ${r.enabled ? 'on' : 'off'}`} />
        <span />
      </label>
      <div className="ms-txt">
        <b>{r.label}</b>
        <div className="small muted">{r.help}</div>
        {r.steps && edit === null && (
          <div className="ms-steps">
            <span className="small muted">{single ? 'At least' : 'Marks'}</span>
            {r.steps.map((s) => <span key={s} className="ms-chip">{showAmount(s, r.unit)}</span>)}
            <button type="button" className="link small" onClick={() => setEdit(editText(r.steps, r.unit))}>Change</button>
          </div>)}
        {edit !== null && (
          <div className="ms-edit">
            <input type="text" value={edit} onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveSteps()} autoFocus
              aria-label={`${r.label} amounts`} placeholder={r.unit === 'money' ? '10 Cr, 25 Cr, 50 Cr' : '50, 100, 250'} />
            <button type="button" className="btn btn-gold btn-sm" onClick={saveSteps}>Save</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>Cancel</button>
            <button type="button" className="link small" onClick={() => setEdit(editText(r.defaults, r.unit))}>Use the original amounts</button>
          </div>)}
      </div>
    </div>
  );
}

export default function Milestones() {
  const { data, reload } = useApi(() => api.get('/api/milestones/rules'), []);
  if (!data) return <Spinner />;
  const groups = [...new Set(data.map((r) => r.group))];
  return (<>
    <Notice>Sangam posts these on the team feed by itself and tells the person. Each milestone is posted once. If an upload is undone, the posts it caused are removed too. Bounces, drops and misses are never posted.</Notice>
    {groups.map((g) => (
      <section key={g} className="panel ms-group">
        <h3 className="ms-h">{g}</h3>
        {data.filter((r) => r.group === g).map((r) => <Rule key={r.code} r={r} onSaved={reload} />)}
      </section>))}
  </>);
}
