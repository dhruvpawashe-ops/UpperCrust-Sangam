// Home for RMs: my book at a glance, what needs me, who to call first, what changed, and my quarter.
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarClock, ChevronsUp, Gem, Gift, Ticket, UserCheck, CalendarCheck, ListChecks, PhoneCall, Repeat, Trophy, TrendingDown, UserX } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import Hero from '../components/ui/Hero';
import Insights from '../components/ui/Insights';
import { ChartCard, BarChart, LineChart, PALETTE } from '../components/ui/Charts';
import { Dot, Empty, Notice, Progress, Tier } from '../components/ui/bits';
import OpsHome from '../components/domain/OpsHome';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { ago, cr, dueIn, fc, fdate, label, num, TIER_ORDER } from '../lib/formatters';
import { EVENTS, oppType, TIER_COLORS } from '../lib/labels';

const greet = () => { const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function Today() {
  const { user, isOps } = useAuth();
  const title = `${greet()}, ${user.fullName.split(' ')[0]}`;
  if (isOps()) return <AppShell title={title} subtitle="Your service queue and anything close to its SLA"><OpsHome /></AppShell>;
  return <SalesHome title={title} />;
}

function SalesHome({ title }) {
  const { user, can } = useAuth();
  const nav = useNavigate();
  const { data } = useApi(() => Promise.all([
    api.get('/api/analytics/overview'), api.get('/api/opportunities', { pageSize: 6 }), api.get('/api/tasks', { view: 'mine' }),
    api.get('/api/analytics/changes'), api.get('/api/reviews/coverage'), api.get('/api/contests'),
    api.get('/api/insights/book'), api.get('/api/tickets/summary'), api.get('/api/insights/lists'), api.get('/api/holdings/due'),
    api.get('/api/sips/overview').catch(() => null), api.get('/api/feed/upcoming').catch(() => []),
  ]), []);
  if (!data) return <AppShell title={title}><Spinner /></AppShell>;
  const [ov, opps, tasks, changes, cov, contests, ins, tix, lists, due, sips, events] = data;
  const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const today = events.filter((e) => new Date(e.starts_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === todayKey);
  const at = (d) => new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
  const sipb = sips?.period && { clients: sips.debits?.open_clients ?? sips.debits?.bounced_clients ?? 0, amount: sips.debits?.bounced_amount, label: `${fdate(sips.period.from)} – ${fdate(sips.period.to)}` };
  const fy = ins.batch?.salesFy?.label || 'report FY';
  const b = ov.book;
  const tiers = TIER_ORDER.map((t) => ov.tiers.find((x) => x.tier === t) || { tier: t, n: 0, aum: 0 });
  const mineCov = cov.byRm.find((r) => r.id === user.id);
  const toMeet = mineCov ? mineCov.clients - mineCov.met : 0;
  const live = contests.contests.filter((c) => c.phase === 'running');
  const stopped = (changes.counts.sip_stopped || 0) + (changes.counts.sip_reduced || 0);
  const overdueTasks = tasks.filter((t) => t.overdue).length;

  return (
    <AppShell title={title} subtitle={ov.asOn ? `Your book as per the NJ report of ${fdate(ov.asOn)}` : 'No NJ report loaded yet'}>
      {!ov.asOn && <Notice>No NJ report has been loaded yet. {can('imports.manage') ? 'Upload one from NJ data upload to fill Sangam.' : 'Ask your admin to upload it.'}</Notice>}
      <Hero label="My book" value={fc(b.total_aum)} sub={`${num(b.investors)} clients · ${num(b.households)} families`}
        parts={tiers.filter((t) => t.aum > 0).map((t) => ({ key: t.tier, label: label(t.tier), value: Number(t.aum), color: TIER_COLORS[t.tier] }))}
        onPart={(p) => nav(`/clients?tier=${p.key}`)}>
        <KPICard label="Live SIP" value={fc(b.live_sip)} sub={`${num(b.sip_investors)} clients with SIP`} variant="grn" onClick={() => nav('/clients?segment=sip')} />
        <KPICard label="SIPs started this FY" value={num(ins.totals?.sips_started_fy)} sub={`${num(ins.totals?.new_clients_fy)} new clients this FY`} onClick={() => nav('/growth')} />
        <KPICard label={`Net sales ${fy}`} value={fc(ins.totals?.fy_net_sales)} sub="as per the NJ report" variant="amb" onClick={() => nav('/growth')} />
        <KPICard label="Not called in 90 days" value={num(b.not_contacted_90)} sub="Clients going quiet" variant="red" onClick={() => nav('/clients?segment=not_contacted_90')} />
      </Hero>

      <Insights items={[
        today.length > 0 && { icon: CalendarClock, tone: 'gold', title: today.length === 1 ? `${today[0].title} · ${at(today[0].starts_at)}` : `${num(today.length)} team events today`,
          sub: today.length === 1 ? (today[0].my_rsvp ? `You said: ${today[0].my_rsvp === 'going' ? 'going' : today[0].my_rsvp === 'maybe' ? 'maybe' : 'can’t make it'}` : 'Say if you’re coming') : today.map((e) => `${at(e.starts_at)} ${e.title}`).join(' · '),
          onClick: () => nav(today.length === 1 ? `/feed#${today[0].id}` : '/feed') },
        tix.waiting_on_me > 0 && { icon: Ticket, tone: 'red', title: `Operations are waiting on you for ${num(tix.waiting_on_me)} ${tix.waiting_on_me === 1 ? 'ticket' : 'tickets'}`, sub: 'Send the documents or answer on the ticket', onClick: () => nav('/requests?box=waiting') },
        tix.for_me > 0 && { icon: Ticket, tone: tix.for_me_late ? 'red' : '', title: `${num(tix.for_me)} ${tix.for_me === 1 ? "ticket" : "tickets"} waiting for you`, sub: tix.for_me_late ? `${num(tix.for_me_late)} past their deadline` : 'Open your tickets', onClick: () => nav('/requests') },
        due.length > 0 && { icon: CalendarClock, tone: 'amb', title: `${num(due.length)} maturities & renewals coming up`, sub: `Next: ${due[0].client} — ${due[0].event.toLowerCase()} ${fdate(due[0].on_date)}`, onClick: () => nav('/growth?tab=lists&list=due') },
        sipb?.clients > 0 && { icon: AlertTriangle, tone: 'red', title: `${num(sipb.clients)} ${sipb.clients === 1 ? 'client' : 'clients'} with a SIP bounce to sort out`, sub: `Bounces in ${sipb.label} not yet paid or sorted — call before the next date`, onClick: () => nav('/sips?tab=bounces') },
        lists.birthday?.n > 0 && { icon: Gift, tone: 'gold', title: `${num(lists.birthday.n)} client birthdays this week`, sub: 'Send a wish on WhatsApp', onClick: () => nav('/growth?tab=lists&list=birthday') },
        lists.minor?.n > 0 && { icon: UserCheck, tone: 'amb', title: `${num(lists.minor.n)} minors turn 18 in 90 days`, sub: 'Move KYC, bank and SIPs to the adult', onClick: () => nav('/growth?tab=lists&list=minor') },
        lists.stepup?.n > 0 && { icon: ChevronsUp, tone: 'grn', title: `${num(lists.stepup.n)} SIP anniversaries this month`, sub: `Ask for a step-up — up to +${fc(lists.stepup.value)}/month`, onClick: () => nav('/growth?tab=lists&list=stepup') },
        lists.pms?.n > 0 && { icon: Gem, title: `${num(lists.pms.n)} clients ready for PMS`, sub: `${fc(lists.pms.value)} in mutual funds, no PMS yet`, onClick: () => nav('/growth?tab=lists&list=pms') },
        opps.overdue > 0 && { icon: AlertTriangle, tone: 'red', title: `${num(opps.overdue)} suggested calls are overdue`, sub: 'Open your To-do and start from the top', onClick: () => nav('/todo?overdue=true') },
        toMeet > 0 && { icon: CalendarClock, title: `${num(toMeet)} clients still to meet this quarter`, sub: `${cov.daysLeft} days left in ${cov.quarter.code}`, onClick: () => nav('/reviews') },
        stopped > 0 && { icon: TrendingDown, tone: 'red', title: `${num(stopped)} SIPs stopped or reduced`, sub: 'Seen in the latest NJ report — call to win them back', onClick: () => nav('/todo?kind=alert') },
        overdueTasks > 0 && { icon: ListChecks, title: `${num(overdueTasks)} tasks overdue`, sub: 'Finish or reschedule them', onClick: () => nav('/todo?tab=tasks') },
        b.no_sip > 0 && { icon: Repeat, tone: 'river', title: `${num(b.no_sip)} invested clients with no SIP`, sub: 'Easy conversations for a new SIP', onClick: () => nav('/clients?segment=no_sip') },
        b.zero_balance > 0 && { icon: UserX, title: `${num(b.zero_balance)} zero-balance accounts`, sub: 'Opened with NJ, nothing invested now — win them back', onClick: () => nav('/clients?segment=dormant') },
      ]} />

      <div className="g21">
        <div className="stack">
          <div className="panel">
            <div className="card-hd"><span className="chip-ico"><PhoneCall /></span><div><div className="t">Call these first</div><div className="s">Highest-value suggestions on your book</div></div>
              <div className="r"><button className="btn btn-sm" onClick={() => nav('/todo')}>All {num(opps.total)}<ArrowRight /></button></div></div>
            {opps.rows.length === 0 ? <Empty title="All caught up">No suggested calls right now.</Empty> : (
              <ul className="items">{opps.rows.map((o) => (
                <li key={o.id} className="click" onClick={() => nav(`/clients/${o.investor_id}`)}>
                  <Dot p={o.priority} />
                  <div className="grow"><div className="t">{o.investor} <Tier t={o.tier} /></div><div className="s">{o.title}</div></div>
                  <div style={{ textAlign: 'right' }}><div className="num" style={{ fontWeight: 600 }}>{fc(o.potential_value)}</div><div className={`small ${dueIn(o.due_date).tone}`}>{dueIn(o.due_date).text}</div></div>
                </li>))}</ul>
            )}
          </div>
          <ChartCard title="Suggested calls by reason" sub="Click a bar to see those clients" icon={ListChecks} height={Math.max(180, opps.byType.length * 30)}>
            <BarChart horizontal labels={opps.byType.map((t) => oppType(t.type))} values={opps.byType.map((t) => t.n)} format={num}
              colors={opps.byType.map((t, i) => PALETTE[i % PALETTE.length])} onPick={(i) => nav(`/todo?type=${opps.byType[i].type}`)} />
          </ChartCard>
          <div className="panel">
            <div className="card-hd"><span className="chip-ico river"><Repeat /></span><div><div className="t">What changed in the latest NJ report</div><div className="s">Compared with the previous upload</div></div></div>
            {changes.rows.length === 0 ? <Empty>Changes show here once a second NJ report is uploaded.</Empty> : (
              <ul className="items">{changes.rows.slice(0, 8).map((e, i) => (
                <li key={i} className="click" onClick={() => nav(`/clients/${e.investor_id}`)}>
                  <div className="grow"><div className="t">{e.investor}</div></div>
                  <span className={EVENTS[e.event_type]?.[1]}>{EVENTS[e.event_type]?.[0] || label(e.event_type)}</span>
                  <span className="num" style={{ minWidth: 90, textAlign: 'right' }}>{e.amount ? fc(e.amount) : ''}</span>
                </li>))}</ul>
            )}
          </div>
        </div>

        <div className="stack">
          {mineCov && (
            <div className="panel" style={{ cursor: 'pointer' }} onClick={() => nav('/reviews')}>
              <div className="card-hd"><span className="chip-ico"><CalendarCheck /></span><div><div className="t">Quarterly reviews · {cov.quarter.code}</div><div className="s">{mineCov.met} of {mineCov.clients} clients met · {cov.daysLeft} days left</div></div></div>
              <Progress value={mineCov.clients ? (100 * mineCov.met) / mineCov.clients : null} />
            </div>
          )}
          <div className="panel">
            <div className="card-hd"><span className="chip-ico"><ListChecks /></span><div><div className="t">My tasks</div><div className="s">{ov.mine.tasks_today} due today · {ov.mine.tasks_overdue} overdue</div></div></div>
            {tasks.length === 0 ? <Empty>No open tasks.</Empty> : (
              <ul className="items">{tasks.slice(0, 5).map((t) => (
                <li key={t.id} className="click" onClick={() => nav('/todo?tab=tasks')}>
                  <div className="grow"><div className="t">{t.title}</div><div className="s">{t.investor || ''}</div></div>
                  <span className={`small ${dueIn(t.due_at).tone}`}>{dueIn(t.due_at).text}</span>
                </li>))}</ul>
            )}
          </div>
          {live.length > 0 && (
            <div className="panel">
              <div className="card-hd"><span className="chip-ico"><Trophy /></span><div><div className="t">Live contests</div></div></div>
              <ul className="items">{live.map((c) => (
                <li key={c.id} className="click" onClick={() => nav(`/contests/${c.id}`)}>
                  <div className="grow"><div className="t">{c.title}</div><div className="s">{c.me?.rank ? `You are #${c.me.rank} · ${c.money ? fc(c.me.value) : num(c.me.value)}` : 'Scores appear after the next NJ report'}</div></div>
                  <span className="small muted">ends {fdate(c.end_date)}</span>
                </li>))}</ul>
            </div>
          )}
          {ov.trend.length > 1 && (
            <ChartCard title="My AUM across NJ reports" height={180}>
              <LineChart labels={ov.trend.map((t) => fdate(t.as_on_date))} series={[{ label: 'AUM', data: ov.trend.map((t) => cr(t.total_aum)) }]} format={(v) => `₹${Number(v).toFixed(1)} Cr`} />
            </ChartCard>
          )}
          <div className="small muted">Data loaded {ago(ov.loadedAt)}.</div>
        </div>
      </div>
    </AppShell>
  );
}
