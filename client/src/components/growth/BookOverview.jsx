// The RM's book today, read from the latest NJ report.
import Hero from '../ui/Hero';
import KPICard from '../ui/KPICard';
import { fc, label, num, pct, TIER_ORDER } from '../../lib/formatters';
import { TIER_COLORS } from '../../lib/labels';

export default function BookOverview({ b, onTier }) {
  const t = b.totals;
  const tiers = TIER_ORDER.map((k) => b.tiers.find((x) => x.tier === k)).filter((x) => x && Number(x.aum) > 0);
  const active = t.clients - t.zero_aum;
  return (<>
    <Hero label="Book today" value={fc(t.aum)} sub={`${num(t.clients)} clients · ${num(t.families)} families · NJ report of ${b.batch.asOn.split('-').reverse().join('-')}`}
      parts={tiers.map((x) => ({ key: x.tier, label: label(x.tier), value: Number(x.aum), color: TIER_COLORS[x.tier] }))} onPart={onTier}>
      <KPICard label="Live SIP book" value={fc(t.live_sip)} sub={`${num(t.sip_clients)} clients · ${active ? Math.round((100 * t.sip_clients) / active) : 0}% of active`} variant="grn" />
      <KPICard label="Unrealised gain" value={fc(t.gain)} sub={`on ${fc(t.invested)} invested · ${t.invested ? pct((100 * t.gain) / t.invested, 0) : '—'}`} variant={t.gain >= 0 ? 'gold' : 'red'} />
      <KPICard label="Returns (XIRR)" value={pct(t.xirr, 1)} sub="AUM-weighted across clients" />
      <KPICard label="Equity share" value={pct(t.mf_aum ? (100 * t.equity_aum) / t.mf_aum : null, 0)} sub={`${fc(t.equity_aum)} in equity`} />
    </Hero>
    <div className="strip" style={{ gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' }}>
      <div><div className="l">Avg per client</div><div className="v">{fc(active ? t.aum / active : 0)}</div><div className="s">active clients</div></div>
      <div><div className="l">Top-up SIPs</div><div className="v">{fc(t.topup_sip)}</div><div className="s">per month</div></div>
      <div><div className="l">ELSS SIPs</div><div className="v">{fc(t.elss_sip)}</div><div className="s">per month</div></div>
      <div><div className="l">E-Wealth active</div><div className="v">{num(t.ewa)}</div><div className="s">accounts</div></div>
      <div><div className="l">Top 10 clients</div><div className="v">{pct(t.top10Share, 0)}</div><div className="s">of the book</div></div>
      <div><div className="l">Zero balance</div><div className="v">{num(t.zero_aum)}</div><div className="s">clients to win back</div></div>
    </div>
  </>);
}
