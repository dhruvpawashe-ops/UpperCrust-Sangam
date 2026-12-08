// How the book is built: client sizes, SIP sizes, returns, equity mix, how long clients have been with NJ.
import { Layers, PieChart, TrendingUp, Wallet, Hourglass } from 'lucide-react';
import { ChartCard, BarChart, DonutChart, GOLD, GREEN, INK, PALETTE, RED } from '../ui/Charts';
import { label, num, TIER_ORDER } from '../../lib/formatters';
import { TIER_COLORS } from '../../lib/labels';
import { C } from '../../lib/theme';

const cr = (v) => `₹${(Number(v) / 1e7).toFixed(2)} Cr`;

export default function BookShape({ b, onTier }) {
  const B = b.bands;
  const tiers = TIER_ORDER.map((k) => b.tiers.find((x) => x.tier === k) || { tier: k, n: 0 });
  return (<>
    <div className="g21">
      <ChartCard title="Where the AUM sits" sub="AUM (₹ Cr) by size of holding — number of clients in brackets" icon={Wallet} height={250}>
        <BarChart labels={B.aum.map((x) => `${x.label} (${x.n})`)} values={B.aum.map((x) => Number(x.aum) / 1e7)} format={(v) => `₹${Number(v).toFixed(1)} Cr`} colors={[INK]} />
      </ChartCard>
      <ChartCard title="Clients by tier" sub="Click a tier to open those clients" icon={Layers} height={250}>
        <DonutChart labels={tiers.map((x) => label(x.tier))} values={tiers.map((x) => x.n)} colors={tiers.map((x) => TIER_COLORS[x.tier])} format={num}
          center={{ value: num(tiers.reduce((a, x) => a + x.n, 0)), label: 'clients' }} legend="bottom" onPick={(i) => onTier?.({ key: tiers[i].tier })} />
      </ChartCard>
    </div>
    <div className="g3">
      <ChartCard title="Returns (XIRR)" sub="Clients by return band" icon={TrendingUp} tone="grn" height={220}>
        <BarChart labels={B.xirr.map((x) => x.label)} values={B.xirr.map((x) => x.n)} format={num} colors={[RED, C.accent, C.accentSoft, C.primarySoft, C.primary, GREEN]} />
      </ChartCard>
      <ChartCard title="SIP size" sub="Clients by monthly SIP" icon={PieChart} height={220}>
        <BarChart labels={B.sip.map((x) => x.label)} values={B.sip.map((x) => x.n)} format={num} colors={PALETTE} />
      </ChartCard>
      <ChartCard title="Years with NJ" sub="Clients by how long they've invested" icon={Hourglass} height={220}>
        <BarChart labels={B.vintage.map((x) => x.label)} values={B.vintage.map((x) => x.n)} format={num} colors={[GOLD]} />
      </ChartCard>
    </div>
    <ChartCard title="Equity allocation" sub={`Clients by equity share of their MF holdings · AUM ${B.equity.map((x) => `${x.label}: ${cr(x.aum)}`).join(' · ')}`} height={160}>
      <BarChart horizontal labels={B.equity.map((x) => x.label)} values={B.equity.map((x) => x.n)} format={num} colors={['#c9d6e3', C.primarySoft, C.primary, C.primaryDeep]} />
    </ChartCard>
  </>);
}
