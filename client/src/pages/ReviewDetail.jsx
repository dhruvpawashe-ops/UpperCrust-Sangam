import { useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Status, Tier } from '../components/ui/bits';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { fc, fdate, fdt, MODES } from '../lib/formatters';

const show = (v) => (Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v === undefined || v === null || v === '' ? '—' : String(v));

export default function ReviewDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, can } = useAuth();
  const [note, setNote] = useState('');
  const { data, reload } = useApi(() => api.get(`/api/reviews/${id}`), [id]);
  if (!data) return <AppShell title="Review"><Spinner /></AppShell>;
  const r = data.review;
  const verify = async (status) => {
    try { await api.post(`/api/reviews/${id}/verify`, { status, note: note || undefined }); toast.success('Saved'); reload(); } catch (e) { toast.error(e.message); }
  };
  return (
    <AppShell title={`Review · ${r.investor}`} subtitle={`${r.quarter} · ${fdate(r.meeting_date)} · ${MODES[r.mode]} · by ${r.rm_name}`}
      actions={<button className="btn btn-ghost btn-sm" onClick={() => nav(`/clients/${r.investor_id}`)}>Client profile</button>}>
      <div className="g21">
        <div className="panel">
          <div className="panel-t">What was discussed</div>
          <dl className="qa">{data.questions.map((q) => <div key={q.code}><dt>{q.prompt}</dt><dd>{q.kind === 'rating' && r.answers[q.code] ? `${'★'.repeat(r.answers[q.code])} (${r.answers[q.code]}/5)` : q.kind === 'amount' ? fc(r.answers[q.code]) : show(r.answers[q.code])}</dd></div>)}</dl>
        </div>
        <div className="stack">
          <div className="panel">
            <div className="panel-t">Meeting</div>
            <dl className="kv" style={{ marginTop: 8 }}>
              <dt>Client</dt><dd>{r.investor} <Tier t={r.tier} /></dd>
              <dt>Family covered</dt><dd>{data.covered.map((c) => c.name).join(', ')}</dd>
              <dt>Location</dt><dd>{r.location || '—'}</dd><dt>Duration</dt><dd>{r.duration_min ? `${r.duration_min} min` : '—'}</dd>
              <dt>Next meeting</dt><dd>{fdate(r.next_meeting)}</dd><dt>Recorded</dt><dd>{fdt(r.created_at)}</dd>
            </dl>
          </div>
          <div className="panel">
            <div className="panel-t">Products</div>
            <div className="chips" style={{ marginTop: 6 }}>{data.products.map((p) => <span key={p.code} className={`tag ${p.holds ? 'has' : p.interested ? 'want' : ''}`}>{p.holds ? '✓' : p.interested ? '★' : '✗'} {p.name}</span>)}</div>
          </div>
          <div className="panel">
            <div className="panel-t">Verification <Status s={r.verification} /></div>
            {r.verification !== 'pending' && <div className="small muted" style={{ marginTop: 6 }}>{r.verified_by_name} · {fdt(r.verified_at)}{r.verification_note ? ` — ${r.verification_note}` : ''}</div>}
            {r.verification === 'pending' && can('reviews.verify') && r.rm_user_id !== user.id && (<>
              <textarea style={{ marginTop: 8 }} placeholder="Note (required to flag)" value={note} onChange={(e) => setNote(e.target.value)} />
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}><button className="btn btn-green btn-sm" onClick={() => verify('verified')}>Verified</button><button className="btn btn-red btn-sm" onClick={() => verify('flagged')}>Flag</button></div>
            </>)}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
