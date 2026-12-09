// Call lists: ready-made lists built straight from the NJ reports, sized and sorted by what's at stake.
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import DataTable from '../components/ui/DataTable';
import Spinner from '../components/ui/Spinner';
import { Notice, Select, Tier } from '../components/ui/bits';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fc, fdate, num, pct } from '../lib/formatters';
import WhatsApp from '../components/ui/WhatsApp';
import { DRAFTS } from '../lib/messages';

const client = { key: 'name', label: 'Client', render: (r) => <><b>{r.name}</b> <Tier t={r.tier} /><div className="small muted">{r.family}</div></> };
const rm = { key: 'rm_name', label: 'RM' };
const yrs = (d) => Math.floor((Date.now() - new Date(d)) / 3.156e10);

// What each list is, why it matters, and the columns that help the call.
const LISTS = {
  pms: { label: 'PMS prospects', sub: (c) => `${fc(c.value)} in mutual funds`, tone: 'gold',
    why: (s) => `Clients holding ${fc(s.pmsMinMfAum)}+ in mutual funds and no PMS yet — ready for a UCWF / UCGF / UCPF conversation.`,
    cols: [client, { key: 'mf_aum', label: 'MF AUM', align: 'r', render: (r) => fc(r.mf_aum) }, { key: 'equity_pct', label: 'Equity', align: 'r', render: (r) => pct(r.equity_pct, 0) },
      { key: 'xirr', label: 'XIRR', align: 'r', render: (r) => pct(r.xirr, 1) }, { key: 'live_sip', label: 'SIP', align: 'r', render: (r) => fc(r.live_sip) }] },
  stepup: { label: 'SIP anniversaries', sub: (c) => `+${fc(c.value)}/month if all step up`, tone: 'grn',
    why: (s) => `Their latest SIP turns a year older this month and there is no top-up SIP. Ask for a ${s.stepUpPct}% step-up.`,
    cols: [client, { key: 'live_sip', label: 'Live SIP', align: 'r', render: (r) => fc(r.live_sip) },
      { key: 'latest_sip_date', label: 'Latest SIP started', render: (r) => `${fdate(r.latest_sip_date)} · ${yrs(r.latest_sip_date)} yr` },
      { key: 'ask', label: 'Ask for', align: 'r', render: (r, s) => `+${fc(Math.round(r.live_sip * (s?.stepUpPct || 10) / 100))}` }] },
  family: { label: 'Family gaps', sub: () => 'members of active families', tone: 'amb',
    why: () => 'Members of active families who have no balance or no SIP. The family already trusts you — start there.',
    cols: [client, { key: 'issue', label: 'Gap', render: (r) => <span className={`bdg ${r.issue === 'Zero balance' ? 'bdg-red' : 'bdg-amb'}`}>{r.issue}</span> },
      { key: 'mf_aum', label: 'Their AUM', align: 'r', render: (r) => fc(r.mf_aum) },
      { key: 'family_aum', label: 'Family AUM', align: 'r', render: (r) => <>{fc(r.family_aum)}<div className="small muted">{r.members} members</div></> }] },
  mix: { label: 'Asset mix talks', sub: (c) => `${fc(c.value)} to rebalance`, tone: '',
    why: (s) => `Big books that are ${s.allEquityPct}%+ in equity, or under ${s.lowEquityPct}% equity. Worth a conversation about the right mix.`,
    cols: [client, { key: 'issue', label: 'Mix', render: (r) => <span className={`bdg ${r.issue === 'All equity' ? 'bdg-gold' : 'bdg-gray'}`}>{r.issue}</span> },
      { key: 'mf_aum', label: 'MF AUM', align: 'r', render: (r) => fc(r.mf_aum) }, { key: 'equity_pct', label: 'Equity', align: 'r', render: (r) => pct(r.equity_pct, 0) },
      { key: 'debt_aum', label: 'Debt', align: 'r', render: (r) => fc(r.debt_aum) }] },
  loss: { label: 'Sitting on a loss', sub: (c) => `${fc(c.value)} below cost`, tone: 'red',
    why: () => 'Value below what they invested, or negative XIRR. A reassurance call now prevents a redemption later.',
    cols: [client, { key: 'total_investment', label: 'Invested', align: 'r', render: (r) => fc(r.total_investment) },
      { key: 'mf_aum', label: 'Value', align: 'r', render: (r) => fc(r.mf_aum) },
      { key: 'gain', label: 'Gain / loss', align: 'r', render: (r) => <span className={r.gain < 0 ? 'neg' : ''}>{fc(r.gain)}</span> },
      { key: 'xirr', label: 'XIRR', align: 'r', render: (r) => <span className={r.xirr < 0 ? 'neg' : ''}>{pct(r.xirr, 1)}</span> }] },
};
LISTS.birthday = { label: 'Birthdays this week', sub: () => 'send a wish on WhatsApp', tone: 'gold',
  why: () => 'Clients with a birthday in the next 7 days (from the NJ Investor List). A short wish keeps the relationship warm.',
  cols: [client, { key: 'dob', label: 'Birthday', render: (r) => <>{new Date(r.dob).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}<div className="small muted">turns {r.turning}</div></> },
    { key: 'total_aum', label: 'AUM', align: 'r', render: (r) => fc(r.total_aum) }] };
LISTS.minor = { label: 'Minors turning 18', sub: () => 'next 90 days', tone: 'amb',
  why: () => 'Accounts held on behalf of a minor who turns 18 soon. KYC, bank and SIP mandates must move to the adult, or the SIPs stop.',
  cols: [client, { key: 'adult_on', label: 'Turns 18 on', render: (r) => fdate(r.adult_on) },
    { key: 'live_sip', label: 'Live SIP', align: 'r', render: (r) => fc(r.live_sip) }, { key: 'total_aum', label: 'AUM', align: 'r', render: (r) => fc(r.total_aum) }] };
// Holdings coming due — built from what RMs record, not the NJ report.
LISTS.due = { label: 'Maturities & renewals', sub: (c) => `next ${c.days} days`, tone: '',
  why: () => 'FDs and bonds maturing (money to reinvest) and policies due for premium or renewal, from the holdings you have recorded.',
  cols: [{ key: 'client', label: 'Client', render: (r) => <><b>{r.client}</b><div className="small muted">{r.provider || ''}{r.plan ? ` · ${r.plan}` : ''}</div></> },
    { key: 'event', label: 'What', render: (r) => <><span className={`bdg ${r.event === 'Matures' ? 'bdg-gold' : 'bdg-amb'}`}>{r.event}</span><div className="small muted">{r.product}</div></> },
    { key: 'on_date', label: 'On', render: (r) => fdate(r.on_date) },
    { key: 'value', label: 'Amount', align: 'r', render: (r) => fc(r.event === 'Matures' ? r.current_value || r.invested : r.premium) }] };
export const LIST_KEYS = Object.keys(LISTS);

export default function CallLists() {
  const nav = useNavigate();
  const { isManager, salesPeople } = useAuth();
  const [f, set] = useFilters({ list: 'pms' });
  const q = { userId: f.userId };
  const counts = useApi(async () => {
    const [c, due] = await Promise.all([api.get('/api/insights/lists', q), api.get('/api/holdings/due', q)]);
    return { ...c, due: { n: due.length, days: 45 } };
  }, [f.userId]);
  const list = useApi(() => (f.list === 'due' ? api.get('/api/holdings/due', q).then((rows) => ({ rows, settings: {} })) : api.get(`/api/insights/lists/${f.list}`, q)), [f.list, f.userId]);
  const L = LISTS[f.list] || LISTS.pms;
  const s = list.data?.settings;
  const wa = { key: 'wa', label: '', render: (r) => <WhatsApp mobile={r.mobile} text={DRAFTS[f.list](r, s)} /> };
  const cols = [...L.cols.map((c) => (c.key === 'ask' ? { ...c, render: (r) => c.render(r, s) } : c)), ...(isManager() && !f.userId ? [rm] : []), wa];

  return (
    <AppShell title="Call lists" subtitle="Ready-made lists from the latest NJ report"
      actions={isManager() && <Select value={f.userId || ''} onChange={(v) => set({ userId: v })} blank="Whole team" options={salesPeople.map((u) => [u.id, u.full_name])} style={{ width: 'auto' }} />}>
      <div className="cards c3">
        {LIST_KEYS.map((k) => (
          <KPICard key={k} label={LISTS[k].label} value={counts.data ? num(counts.data[k].n) : '…'} sub={counts.data ? LISTS[k].sub(counts.data[k]) : ''}
            variant={LISTS[k].tone} active={f.list === k} onClick={() => set({ list: k })} />))}
      </div>
      {s && <Notice>{L.why(s)}</Notice>}
      {!list.data ? <Spinner /> : (
        <DataTable title={L.label} sub={`${num(list.data.rows.length)} clients${list.data.rows.length >= 300 ? ' · showing the top 300' : ''}`}
          rows={list.data.rows} cols={cols} onRowClick={(r) => nav(`/clients/${r.investor_id || r.id}`)} empty="Nobody on this list right now." />
      )}
    </AppShell>
  );
}
