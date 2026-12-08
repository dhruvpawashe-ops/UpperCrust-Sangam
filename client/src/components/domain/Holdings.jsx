// A client's whole wealth: the NJ mutual fund book plus every holding the RM has recorded, with what's coming due.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Plus, ShieldCheck, Wallet } from 'lucide-react';
import KPICard from '../ui/KPICard';
import Spinner from '../ui/Spinner';
import { ChartCard, DonutChart } from '../ui/Charts';
import { Empty } from '../ui/bits';
import HoldingModal from './HoldingModal';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/useApi';
import { dueIn, fc, fdate, pct } from '../../lib/formatters';
import { FREQ, isCover } from '../../lib/holdings';

const freq = Object.fromEntries(FREQ);

function Due({ d, what }) {
  if (!d) return null;
  const x = dueIn(d);
  const soon = (new Date(d) - Date.now()) / 864e5 <= 45;
  return <span className={soon ? 'bdg bdg-amb' : 'small muted'}>{what} {soon ? x.text : fdate(d)}</span>;
}

function HoldingRow({ h, onEdit }) {
  const cover = isCover(h.category) && h.product_code !== 'life_savings';
  return (
    <li className="hold click" onClick={onEdit}>
      <div className="grow">
        <div className="t">{h.provider || h.product}{h.plan ? ` · ${h.plan}` : ''}</div>
        <div className="s">{h.product}{h.reference_last4 ? ` · …${h.reference_last4}` : ''}{h.through_us ? '' : ' · held elsewhere'}{h.status !== 'active' ? ` · ${h.status}` : ''}</div>
        <div className="chips" style={{ marginTop: 4 }}>
          <Due d={h.maturity_date} what="Matures" /><Due d={h.renewal_date} what="Renewal" />
          {h.rate ? <span className="small muted">{pct(h.rate, 2)} a year</span> : null}
          {h.premium ? <span className="small muted">Premium {fc(h.premium)} {freq[h.premium_freq]?.toLowerCase() || ''}</span> : null}
        </div>
      </div>
      <div className="num" style={{ textAlign: 'right' }}>
        {cover ? <><div>{fc(h.sum_assured)}</div><div className="small muted">cover</div></>
          : <><div>{fc(h.current_value || h.invested)}</div>{h.invested && h.current_value ? <div className="small muted">on {fc(h.invested)}</div> : null}</>}
      </div>
    </li>
  );
}

export default function Holdings({ investor, holdings, onChanged }) {
  const nav = useNavigate();
  const { can } = useAuth();
  const [edit, setEdit] = useState(null);
  const card = useApi(() => api.get(`/api/holdings/card/investor/${investor.id}`), [investor.id, holdings.length, JSON.stringify(holdings.map((h) => h.updated_at))]);
  const c = card.data;
  const cover = holdings.filter((h) => isCover(h.category));
  const assets = holdings.filter((h) => !isCover(h.category) || h.product_code === 'life_savings');
  const editable = can('investors.edit');
  const changed = () => { onChanged?.(); card.reload(); };

  return (
    <div className="stack">
      {!c ? <Spinner /> : (
        <div className="cards">
          <KPICard label="Total wealth" value={fc(c.wealth)} sub={c.liabilities ? `Net of loans ${fc(c.net)}` : `${c.classes.length} asset classes`} variant="gold" icon={Wallet} />
          <KPICard label="Mutual funds (NJ)" value={fc(c.mf.value)} sub={`Gain ${fc(c.mf.gain)} · XIRR ${pct(c.mf.xirr, 1)}`} />
          <KPICard label="Outside mutual funds" value={fc(c.wealth - c.mf.value)} sub={`${assets.filter((h) => h.status === 'active').length} holdings`} />
          <KPICard label="Insurance cover" value={fc(c.cover.reduce((a, x) => a + x.value, 0))} sub={c.premiums ? `${fc(c.premiums)} premium a year` : 'No policy recorded'} variant={c.cover.length ? 'grn' : 'amb'} icon={ShieldCheck} />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {editable && <button className="btn btn-gold btn-sm" onClick={() => setEdit({})}><Plus />Add holding</button>}
        <button className="btn btn-ghost btn-sm" onClick={() => nav(`/clients/${investor.id}/card`)}><FileText />Wealth card</button>
        {investor.household_id && <button className="btn btn-ghost btn-sm" onClick={() => nav(`/households/${investor.household_id}/card`)}><FileText />Family wealth card</button>}
      </div>
      <div className="g21">
        <div className="stack">
          <div className="panel">
            <div className="panel-t">Investments outside NJ</div>
            {assets.length === 0 ? <Empty title="Nothing recorded yet">Add FDs, PMS, bonds, NPS, gold — anything the client holds — so their whole wealth shows here and on the wealth card.</Empty>
              : <ul className="items">{assets.map((h) => <HoldingRow key={h.id} h={h} onEdit={() => editable && setEdit({ h })} />)}</ul>}
          </div>
          <div className="panel">
            <div className="panel-t">Insurance</div>
            {cover.filter((h) => h.product_code !== 'life_savings').length === 0 ? <Empty title="No policy recorded">Add term, health and other policies to see the client's cover and renewals.</Empty>
              : <ul className="items">{cover.filter((h) => h.product_code !== 'life_savings').map((h) => <HoldingRow key={h.id} h={h} onEdit={() => editable && setEdit({ h })} />)}</ul>}
          </div>
        </div>
        {c && c.classes.length > 0 && (
          <ChartCard title="Where the money is" sub={`${fc(c.wealth)} in all`} height={260}>
            <DonutChart labels={c.classes.map((x) => x.name)} values={c.classes.map((x) => Math.round(x.value))} format={fc} />
          </ChartCard>
        )}
      </div>
      {edit && <HoldingModal investor={investor} holding={edit.h} onClose={() => setEdit(null)} onSaved={changed} />}
    </div>
  );
}
