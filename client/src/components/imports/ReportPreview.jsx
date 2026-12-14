// Check-before-loading panel for a client report (NJ Investor List or Business Insight).
import { useState } from 'react';
import toast from 'react-hot-toast';
import KPICard from '../ui/KPICard';
import DataTable from '../ui/DataTable';
import { api } from '../../lib/api';
import { fc, fdate, inr, num } from '../../lib/formatters';

const money = (r) => (r.label.includes('₹') ? inr : num);

export default function ReportPreview({ batch, onDone }) {
  const s = batch.summary;
  const [busy, setBusy] = useState(false);
  const bad = (batch.errors || []).length > 0 || s.reconciliation?.some((r) => !r.ok);
  const act = async (what) => {
    setBusy(true);
    try {
      if (what === 'commit') {
        const r = await api.post(`/api/imports/${batch.id}/commit`);
        toast.success(`Loaded ${num(r.investors)} investors · ${num(r.opportunities.created)} new actions${r.rmLinking ? ` · ${r.rmLinking.linked} RM names linked` : ''}`, { duration: 6000 });
      } else { await api.post(`/api/imports/${batch.id}/discard`); toast.success('Discarded'); }
      onDone();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="panel" style={{ borderColor: bad ? 'var(--redbdr)' : 'var(--gold2)' }}>
      <div className="panel-t">Check before loading · {s.report === 'investor_list' ? 'Investor List' : 'Business Insight'} as of {fdate(s.asOn)} (FY {s.fy})</div>
      <div className="panel-sub">{s.report === 'investor_list'
        ? 'Clients are matched by UCC first, then by name and family. Birthdays, PAN and mobile fill in only where Sangam has none — nothing an RM typed is overwritten.'
        : "Sangam re-added every row and compared with the report's own Total line. Commit only when every line matches."}</div>
      {(batch.errors || []).map((e) => <div key={e} className="notice red">{e}</div>)}
      <div className="cards" style={{ marginTop: 8 }}>
        <KPICard label="Investors" value={num(s.rows)} sub={`${num(s.households)} families`} variant="gold" />
        <KPICard label="Total AUM" value={fc(s.totalAum)} sub={`MF ${fc(s.mfAum)}`} />
        <KPICard label="Live SIP" value={fc(s.liveSip)} variant="grn" />
        <KPICard label="New vs known" value={`${num(s.newInvestors)} / ${num(s.knownInvestors)}`} sub="new / already in Sangam" />
        {s.report === 'investor_list' && <KPICard label="With PAN / mobile" value={`${num(s.withPan)} / ${num(s.withMobile)}`} sub="stored encrypted" />}
        <KPICard label="RM names" value={num(s.rmCodes)} sub={s.unmappedCodes?.length ? `${num(s.unmappedCodes.length)} new — linked on commit` : 'all known'} variant="amb" />
      </div>
      {(batch.warnings || []).map((w) => <div key={w} className="notice">{w}</div>)}
      {s.reconciliation?.length > 0 && <DataTable title="Reconciliation" flush rows={s.reconciliation || []}
        cols={[{ key: 'label', label: 'Column' }, { key: 'reported', label: 'Report total', align: 'r', render: (r) => money(r)(r.reported) },
          { key: 'computed', label: 'Sum of rows', align: 'r', render: (r) => money(r)(r.computed) }, { key: 'ok', label: '', render: (r) => (r.ok ? <span className="pos">✓ matches</span> : <span className="neg">✗ differs</span>) }]} />}
      {s.unmappedCodes?.length > 0 && (
        <DataTable title="New Partner / Employee names" flush rows={s.unmappedCodes}
          cols={[{ key: 'code', label: 'Name in NJ report' }, { key: 'house', label: 'Will become', render: (r) => (r.house ? <span className="amb">House account (no RM)</span> : <span className="pos">RM login</span>) },
            { key: 'investors', label: 'Investors', align: 'r', render: (r) => num(r.investors) }, { key: 'aum', label: 'AUM', align: 'r', render: (r) => fc(r.aum) }]} />
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn btn-gold btn-lg" disabled={busy || bad} onClick={() => act('commit')}>{busy ? 'Loading…' : 'Commit — load into Sangam'}</button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => act('discard')}>Discard</button>
      </div>
    </div>
  );
}

