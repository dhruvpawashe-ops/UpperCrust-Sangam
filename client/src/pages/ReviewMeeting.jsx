// RM review meeting: one screen with everything about one RM for the leader to talk through, then notes,
// a rating and agreed actions (which land on the RM's to-do list) saved together.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Eye, Printer, Save } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Notice } from '../components/ui/bits';
import Scorecard from '../components/review/Scorecard';
import Standing from '../components/review/Standing';
import ActivityVsTeam, { HealthParts } from '../components/review/ActivityVsTeam';
import SipHealth from '../components/review/SipHealth';
import Clients from '../components/review/Clients';
import Workload from '../components/review/Workload';
import PastMeetings from '../components/review/PastMeetings';
import MeetingForm from '../components/review/MeetingForm';
import { TrendCharts } from './cockpit/Trends';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { ago, fdate, todayIST } from '../lib/formatters';

const SECTIONS = [['score', 'Scorecard'], ['rank', 'Strengths & concerns'], ['trend', 'Trend'], ['work', 'Activity'], ['sip', 'SIPs'],
  ['clients', 'Clients'], ['follow', 'Follow-through'], ['past', 'Past meetings'], ['notes', 'Notes & actions']];
const minus = (d, months) => { const x = new Date(`${d}T00:00:00`); x.setMonth(x.getMonth() - months); return x.toISOString().slice(0, 10); };

function Section({ id, title, sub, children }) {
  return <section id={id} className="rv-sec" style={{ marginBottom: 22 }}>
    <div className="sec-hdr"><div><h3 style={{ margin: 0 }}>{title}</h3>{sub && <div className="sec-sub">{sub}</div>}</div></div>{children}</section>;
}

export default function ReviewMeeting() {
  const { rmId } = useParams();
  const nav = useNavigate();
  const today = todayIST();
  const [period, setPeriod] = useState({ from: minus(today, 3), to: today });
  const { data: pack, error } = useApi(() => api.get(`/api/meetings/pack/${rmId}`, period), [rmId, period.from, period.to]);
  const [form, setForm] = useState({ strengths: '', concerns: '', notes: '', rating: 0, nextMeeting: '', actions: [] });
  const [busy, setBusy] = useState(false);

  if (error) return <AppShell title="Review meeting"><Notice tone="red">{error.message}</Notice></AppShell>;
  if (!pack) return <AppShell title="Review meeting"><Spinner /></AppShell>;
  const last = pack.history[0];
  const sinceLast = () => last && setPeriod({ from: last.held_on.slice(0, 10), to: today });

  const save = async () => {
    const actions = form.actions.filter((a) => a.title.trim().length >= 3);
    if (!form.notes.trim() && !form.strengths.trim() && !form.concerns.trim() && !actions.length) return toast.error('Write some notes or agree an action first');
    setBusy(true);
    try {
      const r = await api.post('/api/meetings', { rmId, heldOn: today, periodFrom: period.from, periodTo: period.to,
        rating: form.rating || null, strengths: form.strengths || null, concerns: form.concerns || null, notes: form.notes || null,
        nextMeeting: form.nextMeeting || null, actions });
      toast.success(`Meeting saved${actions.length ? ` · ${actions.length} task${actions.length === 1 ? '' : 's'} sent to ${pack.rm.full_name}` : ''}`);
      nav(`/meetings/${r.id}`);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const rm = pack.rm;
  return (
    <AppShell title={`Review meeting · ${rm.full_name}`} subtitle={`${rm.branch || 'No branch'}${rm.manager ? ` · reports to ${rm.manager}` : ''} · NJ report of ${fdate(pack.book?.batch?.asOn)}`}
      actions={<>
        <button className="btn btn-gold btn-sm" disabled={busy} onClick={save}><Save />Save meeting</button>
        <button className="btn btn-sm" onClick={() => window.print()}><Printer />Print</button>
        <button className="btn btn-sm" onClick={() => nav(`/growth?userId=${rm.id}`)}><Eye />Their growth page</button>
      </>}>
      <div className="rv-head">
        <div className="who small muted">
          In Sangam since {fdate(rm.created_at)} · last signed in {rm.last_login_at ? ago(rm.last_login_at) : 'never'}
          {last ? <> · last review {fdate(last.held_on)} with {last.held_by_name}</> : ' · first review meeting'}
        </div>
        <div className="rv-period no-print">
          <span className="small muted">Period</span>
          <input type="date" value={period.from} max={period.to} onChange={(e) => e.target.value && setPeriod({ ...period, from: e.target.value })} />
          <span>–</span>
          <input type="date" value={period.to} min={period.from} max={today} onChange={(e) => e.target.value && setPeriod({ ...period, to: e.target.value })} />
          {[[1, '1M'], [3, '3M'], [6, '6M'], [12, '12M']].map(([m, l]) => <button key={l} className="btn btn-ghost btn-sm" onClick={() => setPeriod({ from: minus(today, m), to: today })}>{l}</button>)}
          {last && <button className="btn btn-ghost btn-sm" onClick={sinceLast}>Since last</button>}
        </div>
      </div>
      <div className="rv-jump no-print">{SECTIONS.map(([k, l]) => <a key={k} className="tag click" href={`#${k}`}>{l}</a>)}</div>

      <Section id="score" title="Scorecard"><Scorecard pack={pack} /></Section>
      <Section id="rank" title="Strengths and concerns" sub={`Rank among ${pack.leaderboard.rows.length} RMs on every measure`}><Standing pack={pack} /></Section>
      <Section id="trend" title="How the book moved" sub="Every client report uploaded"><TrendCharts points={pack.trend} /></Section>
      <Section id="work" title="Activity in the period" sub={`${fdate(period.from)} – ${fdate(period.to)}, against the team average`}>
        <ActivityVsTeam pack={pack} /><div style={{ marginTop: 16 }}><HealthParts score={pack.score} /></div>
      </Section>
      <Section id="sip" title="SIP book"><SipHealth pack={pack} /></Section>
      <Section id="clients" title="Clients to talk about"><Clients pack={pack} /></Section>
      <Section id="follow" title="Follow-through"><Workload pack={pack} /></Section>
      <Section id="past" title="Past review meetings"><PastMeetings history={pack.history} /></Section>
      <Section id="notes" title="Notes and agreed actions" sub={`Saved with today's date. ${rm.full_name} is notified and sees the notes and tasks.`}>
        <div className="panel"><MeetingForm pack={pack} value={form} onChange={setForm} />
          <div className="btn-row no-print" style={{ marginTop: 16 }}><button className="btn btn-gold" disabled={busy} onClick={save}><Save />Save meeting</button></div>
        </div>
      </Section>
    </AppShell>
  );
}
