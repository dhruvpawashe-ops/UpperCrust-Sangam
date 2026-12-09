// Result of a Business Insight cross-check: the report compared with the Investor List book. Nothing was loaded.
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import KPICard from '../ui/KPICard';
import DataTable from '../ui/DataTable';
import { fc, fdate, num } from '../../lib/formatters';

const val = (r, v) => (r.field === 'RM' || typeof v === 'string' ? v || '—' : fc(v));

export default function CrossCheck({ batch, onDone }) {
  const s = batch.summary;
  const sameDay = s.bookDate && s.bookDate === s.asOn;
  return (
    <div className="panel" style={{ borderColor: s.allClear ? 'var(--grnbdr)' : 'var(--ambbdr)' }}>
      <div className="panel-t">{s.allClear ? <CheckCircle2 style={{ color: 'var(--green)', verticalAlign: -4 }} /> : <AlertTriangle style={{ color: 'var(--amber)', verticalAlign: -4 }} />}
        {' '}Cross-check · Business Insight of {fdate(s.asOn)} against the Investor List of {fdate(s.bookDate)}</div>
      <div className="panel-sub">Nothing was loaded — the Investor List stays the master. {sameDay
        ? 'Both reports are from the same day, so every difference below is worth a look.'
        : 'The reports are from different dates, so small AUM moves are market movement; RM and SIP differences are real changes.'}</div>
      <div className="cards" style={{ marginTop: 8 }}>
        <KPICard label="Clients compared" value={num(s.matched)} sub={`of ${num(s.rows)} in the report`} variant="gold" />
        <KPICard label="Missing from Sangam" value={num(s.missing)} variant={s.missing ? 'red' : 'grn'} sub={s.missing ? 'in the report, not in the Investor List' : 'none'} />
        <KPICard label="RM differs" value={num(s.rmDiff)} variant={s.rmDiff ? 'amb' : 'grn'} sub="client moved to another RM" />
        <KPICard label="Live SIP differs" value={num(s.sipDiff)} variant={s.sipDiff ? 'amb' : 'grn'} sub="SIP started, stopped or changed" />
        <KPICard label="AUM differs > 2%" value={num(s.aumDiff)} sub="usually market movement" />
      </div>
      <DataTable title="By RM" flush rows={s.perRm} exportName="cross-check-by-rm"
        cols={[{ key: 'rm', label: 'RM', render: (r) => <b>{r.rm}</b> },
          { key: 'reportClients', label: 'Clients (report)', align: 'r', render: (r) => num(r.reportClients) },
          { key: 'sangamClients', label: 'Clients (Sangam)', align: 'r', render: (r) => num(r.sangamClients) },
          { key: 'reportAum', label: 'AUM (report)', align: 'r', render: (r) => fc(r.reportAum) },
          { key: 'sangamAum', label: 'AUM (Sangam)', align: 'r', render: (r) => fc(r.sangamAum) },
          { key: 'reportSip', label: 'SIP (report)', align: 'r', render: (r) => fc(r.reportSip) },
          { key: 'sangamSip', label: 'SIP (Sangam)', align: 'r', render: (r) => fc(r.sangamSip) },
          { key: 'issues', label: 'Clients differing', align: 'r', render: (r) => num(r.issues) }]} />
      {s.clients.length > 0 && (
        <DataTable title="Client differences" sub={s.clientIssues > s.clients.length ? `Showing ${num(s.clients.length)} of ${num(s.clientIssues)}` : null} flush rows={s.clients} exportName="cross-check-clients"
          cols={[{ key: 'name', label: 'Client', render: (r) => <b>{r.name}</b> }, { key: 'rm', label: 'RM in Sangam' }, { key: 'issue', label: 'Difference' },
            { key: 'report', label: 'In the report', align: 'r', render: (r) => val(r, r.report) }, { key: 'sangam', label: 'In Sangam', align: 'r', render: (r) => val(r, r.sangam) }]} />
      )}
      <div style={{ marginTop: 12 }}><button className="btn btn-ghost" onClick={onDone}>Done</button></div>
    </div>
  );
}
