// Record a quarterly review: meeting details, family covered, the questionnaire and the product yes/no checklist.
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Field, Progress, Tier } from '../components/ui/bits';
import QuestionInput from '../components/domain/QuestionInput';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { fc, fdate, label, MODES, todayIST } from '../lib/formatters';

const answered = (q, v) => (q.kind === 'multiselect' ? Array.isArray(v) && v.length > 0 : v !== undefined && v !== null && v !== '');

export default function ReviewNew() {
  const { investorId } = useParams();
  const nav = useNavigate();
  const { data } = useApi(() => Promise.all([api.get('/api/reviews/config'), api.get(`/api/investors/${investorId}`)]), [investorId]);
  const [m, setM] = useState({ meetingDate: todayIST(), mode: 'in_person_office', location: '', durationMin: '', nextMeeting: '' });
  const [family, setFamily] = useState([]);
  const [answers, setAnswers] = useState({});
  const [prods, setProds] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    const [, inv] = data;
    setProds(Object.fromEntries(inv.products.filter((p) => p.holds !== null).map((p) => [p.code, { holds: p.holds, interested: !!p.interested }])));
  }, [data]);

  const progress = useMemo(() => {
    if (!data) return 0;
    const [cfg] = data;
    const req = cfg.questions.filter((q) => q.is_active && q.required);
    const done = req.filter((q) => answered(q, answers[q.code])).length + cfg.products.filter((p) => prods[p.code]).length;
    return Math.round((100 * done) / (req.length + cfg.products.length || 1));
  }, [data, answers, prods]);

  if (!data) return <AppShell title="Quarterly review"><Spinner /></AppShell>;
  const [cfg, inv] = data;
  const i = inv.investor;
  const questions = cfg.questions.filter((q) => q.is_active);
  const others = inv.household.filter((h) => h.id !== i.id);
  const groups = cfg.products.reduce((g, p) => ({ ...g, [p.category]: [...(g[p.category] || []), p] }), {});
  const setP = (code, patch) => setProds((x) => ({ ...x, [code]: { ...(x[code] || { interested: false }), ...patch } }));

  const submit = async () => {
    const missingQ = questions.filter((q) => q.required && !answered(q, answers[q.code]));
    if (missingQ.length) return toast.error(`Please answer: ${missingQ[0].prompt}`);
    const missingP = cfg.products.filter((p) => !prods[p.code]);
    if (missingP.length) return toast.error(`Mark Yes or No for ${missingP.length} product(s) — e.g. ${missingP[0].name}`);
    setBusy(true);
    try {
      const r = await api.post('/api/reviews', {
        investorId, meetingDate: m.meetingDate, mode: m.mode, location: m.location || undefined, durationMin: m.durationMin ? Number(m.durationMin) : undefined,
        nextMeeting: m.nextMeeting || undefined, familyCovered: family, answers,
        products: cfg.products.map((p) => ({ code: p.code, holds: prods[p.code].holds, interested: !prods[p.code].holds && !!prods[p.code].interested })),
      });
      toast.success('Review recorded — client history updated');
      nav(`/reviews/${r.review.id}`, { replace: true });
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  return (
    <AppShell title={`Quarterly review · ${i.name}`} subtitle={`${i.household} · AUM ${fc(i.total_aum)} · last review ${i.last_review_at ? fdate(i.last_review_at) : 'never'}`}>
      <div className="g21">
        <div className="stack">
          <div className="panel">
            <div className="panel-t">The meeting</div>
            <div className="g3" style={{ marginTop: 8 }}>
              <Field label="Date met" hint="Up to 45 days back"><input type="date" value={m.meetingDate} max={todayIST()} onChange={(e) => setM({ ...m, meetingDate: e.target.value })} /></Field>
              <Field label="Duration (minutes)"><input type="number" min="5" value={m.durationMin} onChange={(e) => setM({ ...m, durationMin: e.target.value })} /></Field>
              <Field label="Next meeting"><input type="date" value={m.nextMeeting} min={todayIST()} onChange={(e) => setM({ ...m, nextMeeting: e.target.value })} /></Field>
            </div>
            <Field label="How did you meet?"><div className="chips">{Object.entries(MODES).map(([k, t]) => (
              <label key={k} className="chip"><input type="radio" name="mode" checked={m.mode === k} onChange={() => setM({ ...m, mode: k })} /><span>{t}</span></label>))}</div></Field>
            <Field label="Location"><input type="text" value={m.location} onChange={(e) => setM({ ...m, location: e.target.value })} placeholder="Optional" /></Field>
            {others.length > 0 && (
              <Field label="Family members also covered in this meeting" hint="Each ticked member counts as reviewed for this quarter.">
                <div className="chips">{others.map((h) => (
                  <label key={h.id} className="chip"><input type="checkbox" checked={family.includes(h.id)} onChange={() => setFamily((f) => (f.includes(h.id) ? f.filter((x) => x !== h.id) : [...f, h.id]))} />
                    <span>{h.name} · {fc(h.total_aum)}</span></label>))}</div>
              </Field>
            )}
          </div>
          <div className="panel">
            <div className="panel-t">Questionnaire</div>
            <div className="panel-sub">Write it for the next RM — this history stays with the client.</div>
            {questions.map((q) => (
              <div key={q.code} className="q">
                <label className="flbl">{q.prompt}{q.required && <span className="neg"> *</span>}</label>
                {q.help && <div className="hint" style={{ marginBottom: 6 }}>{q.help}</div>}
                <QuestionInput q={q} value={answers[q.code]} onChange={(v) => setAnswers((a) => ({ ...a, [q.code]: v }))} />
              </div>))}
          </div>
          <div className="panel">
            <div className="panel-t">Does the client have…</div>
            <div className="panel-sub">Yes or No for each. If No, tick ★ when they're interested — it becomes a cross-sell action.</div>
            {Object.entries(groups).map(([cat, ps]) => (
              <div key={cat} style={{ marginTop: 10 }}>
                <div className="sec-sub" style={{ marginBottom: 4 }}>{label(cat)}</div>
                {ps.map((p) => {
                  const v = prods[p.code];
                  return (
                    <div key={p.code} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderTop: '1px solid var(--bdr)' }}>
                      <span style={{ flex: 1 }}>{p.name}</span>
                      <div className="yn">
                        <label><input type="radio" name={`p_${p.code}`} checked={v?.holds === true} onChange={() => setP(p.code, { holds: true, interested: false })} /><span>Yes</span></label>
                        <label><input type="radio" name={`p_${p.code}`} checked={v?.holds === false} onChange={() => setP(p.code, { holds: false })} /><span>No</span></label>
                      </div>
                      <label className="chip" style={{ visibility: v?.holds === false ? 'visible' : 'hidden' }}>
                        <input type="checkbox" checked={!!v?.interested} onChange={() => setP(p.code, { interested: !v?.interested })} /><span>★ Interested</span></label>
                    </div>);
                })}
              </div>))}
          </div>
        </div>
        <div className="stack" style={{ position: 'sticky', top: 0 }}>
          <div className="panel">
            <div className="panel-t">{i.name} <Tier t={i.tier} /></div>
            <dl className="kv" style={{ marginTop: 8 }}>
              <dt>AUM</dt><dd>{fc(i.total_aum)}</dd><dt>Live SIP</dt><dd>{fc(i.live_sip)}</dd><dt>XIRR</dt><dd>{i.xirr ?? '—'}%</dd>
              <dt>Unrealised gain</dt><dd>{fc(i.mf_aum - i.total_investment)}</dd><dt>Risk profile</dt><dd>{label(i.risk_profile) || '—'}</dd>
            </dl>
            {inv.reviews[0] && (<><div className="sec-sub" style={{ marginTop: 12 }}>Last review · {fdate(inv.reviews[0].meeting_date)} · {inv.reviews[0].rm_name}</div>
              <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{inv.reviews[0].answers?.discussion}</div>
              {inv.reviews[0].answers?.next_steps && <div className="small muted" style={{ marginTop: 4 }}>Agreed: {inv.reviews[0].answers.next_steps}</div>}</>)}
          </div>
          <div className="panel">
            <div className="panel-t">Completion</div>
            <Progress value={progress} />
            <button className="btn btn-gold btn-lg" style={{ width: '100%', justifyContent: 'center', marginTop: 12 }} disabled={busy} onClick={submit}>{busy ? 'Saving…' : 'Save review'}</button>
            <div className="hint">A manager may call the client to confirm the meeting.</div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
