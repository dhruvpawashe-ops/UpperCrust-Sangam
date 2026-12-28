// The wealth card: one page a client can keep. Everything they hold — mutual funds from NJ plus every FD, PMS,
// bond and policy the RM has recorded — printed or saved as PDF, or summarised on WhatsApp.
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import Spinner from '../components/ui/Spinner';
import WhatsApp from '../components/ui/WhatsApp';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { fc, fdate, pct } from '../lib/formatters';
import { FREQ } from '../lib/holdings';

const COLORS = ['#b8912a', '#2e5e55', '#c8611b', '#6b4a8c', '#2f5d8a', '#7a5228', '#3d7a68', '#9c8f72'];
const freq = Object.fromEntries(FREQ);
const today = () => fdate(new Date().toISOString().slice(0, 10));

function Mix({ classes }) {
  return (<>
    <div className="wc-mix">{classes.map((c, k) => <i key={c.name} style={{ width: `${Math.max(c.share, 1.5)}%`, background: COLORS[k % COLORS.length] }} title={c.name} />)}</div>
    <ul className="wc-legend">{classes.map((c, k) => (
      <li key={c.name}><i style={{ background: COLORS[k % COLORS.length] }} /><span>{c.name}</span><b>{fc(c.value)}</b><em>{pct(c.share, 0)}</em></li>))}</ul>
  </>);
}

function summary(d) {
  const lines = [`${d.title} — wealth summary (${today()})`, `Total wealth: ${fc(d.wealth)}`,
    ...d.classes.map((c) => `• ${c.name}: ${fc(c.value)} (${pct(c.share, 0)})`)];
  if (d.mf.value) lines.push(`Mutual funds: invested ${fc(d.mf.invested)}, gain ${fc(d.mf.gain)}, XIRR ${pct(d.mf.xirr, 1)}${d.mf.xirrAsOn ? ` (NJ, ${fdate(d.mf.xirrAsOn)})` : ''}, SIP ${fc(d.mf.sip)}/month`);
  if (d.cover.length) lines.push(`Insurance cover: ${d.cover.map((c) => `${c.name} ${fc(c.value)}`).join(', ')}`);
  lines.push('', `${d.rm.name || 'UpperCrust Wealth'} · UpperCrust Wealth`);
  return lines.join('\n');
}

export default function WealthCard() {
  const { id } = useParams();
  const family = useLocation().pathname.startsWith('/households');
  const nav = useNavigate();
  const { can } = useAuth();
  const { data: d, error } = useApi(() => api.get(`/api/holdings/card/${family ? 'family' : 'investor'}/${id}`), [id, family]);
  if (error) return <div className="wc-page"><div className="notice red">{error.message}</div></div>;
  if (!d) return <Spinner fullPage />;
  const outside = d.holdings.filter((h) => h.value && !['life_insurance', 'health_insurance', 'accident_cover', 'general_insurance'].includes(h.product_code));
  const policies = d.holdings.filter((h) => h.category === 'protection');
  const memberName = Object.fromEntries(d.members.map((m) => [m.id, m.name]));

  return (
    <div className="wc-shell">
      <div className="wc-bar no-print">
        <button className="btn btn-ghost btn-sm" onClick={() => nav(-1)}><ArrowLeft />Back</button>
        <span className="grow" />
        {can('sales.work') && <WhatsApp small={false} label="Send summary" text={summary(d)} />}
        <button className="btn btn-gold btn-sm" onClick={() => window.print()}><Printer />Print / save PDF</button>
      </div>

      <article className="wc-page">
        <header className="wc-head">
          <img src="/uppercrust.svg" alt="UpperCrust Wealth" className="wc-logo" />
          <div className="wc-date"><span>Wealth summary</span>{today()}</div>
        </header>

        <section className="wc-hero">
          <div>
            <h1>{d.title}</h1>
            <p className="wc-sub">{family ? `${d.members.length} family members` : d.family && d.family !== d.title ? `${d.family} family` : 'Personal portfolio'}{d.asOn ? ` · mutual funds as of ${fdate(d.asOn)}` : ''}</p>
          </div>
          <div className="wc-total"><span>Total wealth</span><b>{fc(d.wealth)}</b>{d.liabilities ? <em>Net of loans {fc(d.net)}</em> : null}</div>
        </section>

        {d.classes.length > 0 && <section className="wc-sec"><h2>Where your money is</h2><Mix classes={d.classes} /></section>}

        {d.mf.value > 0 && (
          <section className="wc-sec">
            <h2>Mutual funds</h2>
            <div className="wc-stats">
              <div><span>Current value</span><b>{fc(d.mf.value)}</b></div>
              <div><span>Invested</span><b>{fc(d.mf.invested)}</b></div>
              <div><span>Gain</span><b className={d.mf.gain < 0 ? 'neg' : 'pos'}>{fc(d.mf.gain)}</b></div>
              <div><span>XIRR{d.mf.xirrAsOn ? ` · ${fdate(d.mf.xirrAsOn)}` : ''}</span><b>{pct(d.mf.xirr, 1)}</b></div>
              {d.mf.sip > 0 && <div><span>Monthly SIP</span><b>{fc(d.mf.sip)}</b></div>}
            </div>
            <div className="wc-split"><i style={{ width: `${(100 * d.mf.equity) / d.mf.value}%` }} /></div>
            <div className="wc-split-l"><span>Equity {fc(d.mf.equity)} · {pct((100 * d.mf.equity) / d.mf.value, 0)}</span><span>Debt & others {fc(d.mf.debt)}</span></div>
            {d.mf.xirr !== null && <p className="wc-note">XIRR is taken from NJ{d.mf.xirrAsOn ? ` as of ${fdate(d.mf.xirrAsOn)}` : ''}. It counts each SIP, purchase and redemption on its own date. The “annualised return” on NJ’s valuation report is a different measure, so the two figures will differ.</p>}
          </section>
        )}

        {outside.length > 0 && (
          <section className="wc-sec">
            <h2>Other investments</h2>
            <table className="wc-table"><tbody>{outside.map((h) => (
              <tr key={h.id}>
                <td><b>{h.provider || h.product}</b><small>{[h.plan, h.product, family ? memberName[h.investor_id] : null].filter(Boolean).join(' · ')}</small></td>
                <td>{h.rate ? `${pct(h.rate, 2)} a year` : ''}{h.maturity_date ? <small>matures {fdate(h.maturity_date)}</small> : null}</td>
                <td className="r"><b>{fc(h.value)}</b></td>
              </tr>))}</tbody></table>
          </section>
        )}

        <section className="wc-sec">
          <h2>Protection</h2>
          {policies.length === 0 ? <p className="wc-note">No insurance recorded yet — worth a conversation about term and health cover.</p> : (<>
            <div className="wc-stats">
              {d.cover.map((c) => <div key={c.name}><span>{c.name}</span><b>{fc(c.value)}</b></div>)}
              {d.premiums > 0 && <div><span>Premiums a year</span><b>{fc(d.premiums)}</b></div>}
            </div>
            <table className="wc-table"><tbody>{policies.map((h) => (
              <tr key={h.id}>
                <td><b>{h.provider || h.product}</b><small>{[h.plan, h.product, family ? memberName[h.investor_id] : null].filter(Boolean).join(' · ')}</small></td>
                <td>{h.premium ? `${fc(h.premium)} ${freq[h.premium_freq]?.toLowerCase() || ''}` : ''}{h.renewal_date ? <small>renews {fdate(h.renewal_date)}</small> : null}</td>
                <td className="r"><b>{h.sum_assured ? fc(h.sum_assured) : ''}</b>{h.sum_assured ? <small>cover</small> : null}</td>
              </tr>))}</tbody></table>
          </>)}
        </section>

        {family && d.members.length > 1 && (
          <section className="wc-sec">
            <h2>Family members</h2>
            <table className="wc-table"><tbody>{d.members.map((m) => (
              <tr key={m.id}><td><b>{m.name}</b><small>{m.sip > 0 ? `SIP ${fc(m.sip)}/month` : 'No SIP'}</small></td>
                <td>{m.xirr !== null ? `XIRR ${pct(m.xirr, 1)}` : ''}</td>
                <td className="r"><b>{fc(Number(m.mf_aum) + m.pms + m.other)}</b></td></tr>))}</tbody></table>
          </section>
        )}

        <footer className="wc-foot">
          <div><b>{d.rm.name || 'UpperCrust Wealth'}</b><span>Your relationship manager{d.rm.phone ? ` · ${d.rm.phone}` : ''}{d.rm.email ? ` · ${d.rm.email}` : ''}</span></div>
          <p>Mutual fund values are as reported by NJ on the date shown; other holdings are as recorded by your relationship manager and may not reflect today’s value.
            Mutual fund investments are subject to market risks; read all scheme-related documents carefully. Past performance does not guarantee future returns.</p>
        </footer>
      </article>
    </div>
  );
}
