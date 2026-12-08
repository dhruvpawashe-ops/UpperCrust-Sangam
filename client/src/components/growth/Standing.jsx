// Where this RM ranks among all RMs on the measures that matter most.
import { Medal } from 'lucide-react';
import { fc, num, pct } from '../../lib/formatters';

export const RANKED = [
  ['aum', 'Book (AUM)', fc], ['live_sip', 'Live SIP', fc], ['fy_net_sales', 'Net sales (report FY)', fc],
  ['sips_started_fy', 'SIPs started this FY', num], ['new_clients_fy', 'New clients this FY', num], ['xirr', 'Client returns', (v) => pct(v, 1)],
];

export function ranks(rows, uid) {
  const out = {};
  for (const [k] of [...RANKED, ['fy_lumpsum'], ['fy_sip_inflow']]) {
    const sorted = [...rows].sort((a, b) => Number(b[k] ?? -1e18) - Number(a[k] ?? -1e18));
    const i = sorted.findIndex((r) => r.id === uid);
    if (i >= 0) out[k] = { rank: i + 1, of: rows.length, value: sorted[i][k] };
  }
  return out;
}

export default function Standing({ rank, onOpen }) {
  return (<>
    <div className="eyebrow"><Medal />Where you stand among all RMs</div>
    <div className="strip" style={{ gridTemplateColumns: `repeat(${RANKED.length}, minmax(0, 1fr))` }}>
      {RANKED.map(([k, l, f]) => (
        <div key={k} role="button" onClick={() => onOpen?.(k)}>
          <div className="l">{l}</div><div className="v">{rank[k] ? `#${rank[k].rank}` : '—'}</div>
          <div className="s">{rank[k] ? `${f(rank[k].value)} · of ${rank[k].of}` : ''}</div>
        </div>))}
    </div>
  </>);
}
