// What the NJ Investor List says about a client: who they are, how their money is split, and their SIP story.
import { fc, fdate, num, pct } from '../../lib/formatters';

const age = (d) => (d ? Math.floor((Date.now() - new Date(d)) / 3.15576e10) : null);
const bday = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }) : null);

function Row({ k, v }) {
  if (v === null || v === undefined || v === '' || v === '—') return null;
  return <><dt>{k}</dt><dd>{v}</dd></>;
}

// A thin bar split by asset class, with a legend underneath.
function Split({ parts }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.v), 0);
  if (!total) return null;
  return (
    <div className="split">
      <div className="split-bar">{parts.filter((p) => p.v > 0).map((p) => <span key={p.k} style={{ width: `${(100 * p.v) / total}%`, background: p.c }} title={`${p.k} ${fc(p.v)}`} />)}</div>
      <div className="split-legend">{parts.filter((p) => p.v > 0).map((p) => (
        <span key={p.k}><i style={{ background: p.c }} />{p.k} <b>{fc(p.v)}</b> <span className="muted">{pct((100 * p.v) / total, 0)}</span></span>))}</div>
    </div>
  );
}

// NJ sends tags as one comma-separated text, e.g. "Behaviour - Disciplined, Connect - Only Digital".
const tagsOf = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((t) => String(t).trim()).filter(Boolean);

export default function NjProfile({ i }) {
  const tags = tagsOf(i.nj_tags);
  if (!i.ucc?.length && i.debt_aum === null && !i.dob) return null; // only Business Insight loaded so far
  const years = age(i.dob);
  const equity = Number(i.equity_aum) || 0;
  const parts = [
    { k: 'Equity', v: equity, c: 'var(--gold2)' }, { k: 'Debt', v: Number(i.debt_aum) || 0, c: 'var(--green)' },
    { k: 'Gold', v: Number(i.gold_aum) || 0, c: 'var(--acc)' }, { k: 'Cash', v: Number(i.cash_aum) || 0, c: 'var(--ink4)' },
  ];
  const direct = (Number(i.direct_equity_nj) || 0) + (Number(i.direct_equity_other) || 0);
  return (
    <div className="panel">
      <div className="panel-t">From the NJ Investor List</div>
      <dl className="kv" style={{ marginTop: 8 }}>
        <Row k="Birthday" v={i.dob && `${bday(i.dob)}${years !== null ? ` · ${years} years` : ''}`} />
        <Row k="Gender" v={i.gender && i.gender[0].toUpperCase() + i.gender.slice(1)} />
        <Row k="Tax status" v={i.tax_status} />
        <Row k="UCC" v={i.ucc?.join(', ')} />
        <Row k="PAN" v={i.pan} />
        <Row k="Mobile" v={i.mobile} />
        <Row k="With NJ for" v={i.nj_account_years && `${Number(i.nj_account_years).toFixed(1)} years`} />
        <Row k="Anniversary" v={i.anniversary && fdate(i.anniversary)} />
      </dl>
      {tags.length > 0 && <div className="chips" style={{ marginTop: 8 }}>{tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>}
      <div className="eyebrow" style={{ marginTop: 12 }}>Money split (mutual funds)</div>
      <Split parts={parts} />
      <dl className="kv" style={{ marginTop: 8 }}>
        <Row k="XIRR by asset" v={[i.xirr_equity !== null && `Equity ${pct(i.xirr_equity, 1)}`, i.xirr_debt !== null && `Debt ${pct(i.xirr_debt, 1)}`, i.xirr_other !== null && `Other ${pct(i.xirr_other, 1)}`].filter(Boolean).join(' · ') || null} />
        <Row k="Direct equity" v={direct > 0 && `${fc(direct)}${Number(i.direct_equity_nj) > 0 ? ` (${fc(i.direct_equity_nj)} with NJ)` : ''}`} />
        <Row k="PMS" v={Number(i.pms_aum) > 0 && fc(i.pms_aum)} />
      </dl>
      <div className="eyebrow" style={{ marginTop: 12 }}>SIPs</div>
      <dl className="kv" style={{ marginTop: 4 }}>
        <Row k="Running SIPs" v={i.live_sip_count != null && `${num(i.live_sip_count)} · ${fc(i.live_sip)} a month`} />
        <Row k="Built by SIPs" v={Number(i.sip_aum) > 0 && `${fc(i.sip_aum)}${Number(i.mf_aum) > 0 ? ` · ${pct((100 * i.sip_aum) / i.mf_aum, 0)} of MF` : ''}`} />
        <Row k="This FY" v={i.sip_gross_fy != null && `${fc(i.sip_gross_fy)} started · ${fc(i.sip_closed_fy)} closed`} />
        <Row k="Change in 2 years" v={i.sip_change_2y != null && <span className={i.sip_change_2y < 0 ? 'neg' : 'pos'}>{fc(i.sip_change_2y)}</span>} />
        <Row k="Gold SIP" v={Number(i.gold_sip) > 0 && fc(i.gold_sip)} />
        <Row k="SWP" v={Number(i.swp_amount) > 0 && `${fc(i.swp_amount)} a month${i.swp_count ? ` · ${num(i.swp_count)}` : ''}`} />
        <Row k="NFO this FY" v={Number(i.nfo_sales_fy) > 0 && fc(i.nfo_sales_fy)} />
        <Row k="Redemptions FY" v={Number(i.redemptions_fy) > 0 && fc(i.redemptions_fy)} />
      </dl>
    </div>
  );
}
