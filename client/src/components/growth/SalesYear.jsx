// Sales for the financial year the NJ report was exported for (the "(FY)" columns).
import { Receipt } from 'lucide-react';
import KPICard from '../ui/KPICard';
import { ChartCard, DonutChart, GOLD, INK } from '../ui/Charts';
import { fc, num } from '../../lib/formatters';

export default function SalesYear({ b, rank }) {
  const t = b.totals; const fy = b.batch.salesFy?.label || 'FY';
  const lumpsum = Number(t.fy_net_sales) - Number(t.fy_net_sip);
  const r = (k) => (rank?.[k] ? ` · #${rank[k].rank} of ${rank[k].of}` : '');
  return (<>
    <div className="eyebrow"><Receipt />{fy} sales · as per the NJ report</div>
    <div className="g21" style={{ marginBottom: 18 }}>
      <div className="cards c3" style={{ marginBottom: 0 }}>
        <KPICard label={`Net sales ${fy}`} value={fc(t.fy_net_sales)} sub={`all MF purchases less redemptions${r('fy_net_sales')}`} variant="gold" />
        <KPICard label="Lumpsum (net)" value={fc(lumpsum)} sub={`net sales less net SIP sales${r('fy_lumpsum')}`} />
        <KPICard label="Net SIP sales" value={fc(t.fy_net_sip)} sub="as NJ reports it" />
        <KPICard label="Total live SIP amount (FY)" value={fc(t.fy_sip_inflow)} sub={`NJ column for ${fy}${r('fy_sip_inflow')}`} variant="grn" />
        <KPICard label="Tax-plan (ELSS) sales" value={fc(t.fy_tax_sales)} sub={fy} />
        <KPICard label="Buyers vs sellers" value={`${num(t.fy_buyers)} / ${num(t.fy_sellers)}`} sub="clients with net inflow / outflow" />
      </div>
      <ChartCard title="Where the money came from" sub={fy} height={220}>
        <DonutChart legend="bottom" labels={['Lumpsum', 'SIP']} values={[Math.max(lumpsum, 0), Math.max(Number(t.fy_net_sip), 0)]} colors={[GOLD, INK]}
          format={fc} center={{ value: fc(t.fy_net_sales), label: 'net sales' }} />
      </ChartCard>
    </div>
  </>);
}
