// NJ data upload: one tab per NJ report — Investor List (the master client list), SIP report and Business Insight —
// each with its own drop box and history. A file dropped in the wrong tab is still read correctly and the page
// switches to the right tab.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { ChartCard, LineChart, INK } from '../components/ui/Charts';
import { Notice } from '../components/ui/bits';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { cr, fdate, fdt } from '../lib/formatters';
import ReportPreview from '../components/imports/ReportPreview';
import SipPreview from '../components/imports/SipPreview';
import SipHistory from '../components/imports/SipHistory';
import TxnPreview from '../components/imports/TxnPreview';
import TxnHistory from '../components/imports/TxnHistory';
import CrossCheck from '../components/imports/CrossCheck';
import ClientReportTable from '../components/imports/ClientReportTable';
import UploadBox from '../components/imports/UploadBox';
import MonthStatus from '../components/imports/MonthStatus';
import { kindOf, reportOf, REPORTS } from '../components/imports/reports';

const when = (b) => b.committed_at || b.uploaded_at;
const newest = (rows) => rows.map(when).filter(Boolean).sort().pop() || null;

export default function Imports() {
  const nav = useNavigate();
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const tab = REPORTS.some((r) => r.key === sp.get('tab')) ? sp.get('tab') : 'list';
  const setTab = (k) => setSp({ tab: k });
  const [busy, setBusy] = useState(false);
  const [staged, setStaged] = useState(null);
  const { data, reload } = useApi(() => api.get('/api/imports'), []);
  const sips = useApi(() => api.get('/api/sips/batches'), []);
  const txns = useApi(() => api.get('/api/transactions/batches'), []);
  const reloadAll = () => { reload(); sips.reload(); txns.reload(); };
  const manage = can('imports.manage');
  const report = reportOf(tab);

  const upload = async (f) => {
    const fd = new FormData(); fd.append('file', f);
    setBusy(true);
    try {
      const b = await api.post('/api/imports', fd);
      const k = kindOf(b);
      if (k !== tab) { toast(`That file is the ${reportOf(k).label} — moved it to its tab`, { icon: '↪' }); setTab(k); }
      setStaged(b); reloadAll();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const done = () => { setStaged(null); reloadAll(); };

  if (!data || !sips.data || !txns.data) return <AppShell title="NJ data upload"><Spinner /></AppShell>;
  const sipRows = sips.data.map((b) => ({ ...b, kind: 'sip_report' }));
  const txnRows = txns.data.map((b) => ({ ...b, kind: 'txn_report' }));
  const lists = data.filter((b) => b.source === 'nj_investor_list');
  const bis = data.filter((b) => b.source !== 'nj_investor_list');
  const committed = data.filter((b) => b.status === 'committed').sort((a, b) => a.as_on_date.localeCompare(b.as_on_date));
  const latest = committed[committed.length - 1];
  const listCommitted = committed.filter((b) => b.source === 'nj_investor_list');
  const last = {
    list: newest(lists.filter((b) => b.status === 'committed')),
    sip: newest(sipRows.filter((b) => b.status === 'committed')),
    bi: newest(bis.filter((b) => ['committed', 'checked', 'superseded'].includes(b.status))),
    txn: newest(txnRows.filter((b) => b.status === 'committed')),
  };
  const waiting = [...data, ...sipRows, ...txnRows].filter((b) => b.status === 'validated');
  const pending = !staged && waiting.find((b) => kindOf(b) === tab);
  const elsewhere = waiting.find((b) => kindOf(b) !== tab);
  const mine = staged && kindOf(staged) === tab ? staged : null;

  return (
    <AppShell title="NJ data upload" subtitle="Each month: 1 Investor List → 2 SIP report → 3 Business Insight → 4 Transactions">
      <MonthStatus last={last} value={tab} onPick={(k) => { setStaged(null); setTab(k); }} />
      <Notice>{report.what}</Notice>
      {tab === 'sip' && !last.list && <Notice tone="red">Upload the Investor List first — SIPs are matched to its clients.</Notice>}
      {pending && manage && <div className="notice">A {report.label} uploaded {fdt(pending.uploaded_at)} is waiting for you to check it.
        <span className="link" style={{ marginLeft: 8 }} onClick={() => setStaged(pending)}>Review it</span></div>}

      {elsewhere && manage && <div className="notice">A {reportOf(kindOf(elsewhere)).label} uploaded {fdt(elsewhere.uploaded_at)} is also waiting.
        <span className="link" style={{ marginLeft: 8 }} onClick={() => { setStaged(null); setTab(kindOf(elsewhere)); }}>Open its tab</span></div>}

      {mine && (mine.kind === 'sip_report' ? <SipPreview batch={mine} onDone={done} /> : mine.kind === 'txn_report' ? <TxnPreview batch={mine} onDone={done} />
        : mine.status === 'checked' ? <CrossCheck batch={mine} onDone={done} /> : <ReportPreview batch={mine} onDone={done} />)}
      {manage && !mine && <UploadBox report={report} busy={busy} onFile={upload} />}

      {tab === 'list' && (<>
        {listCommitted.length > 1 && (
          <ChartCard title="Firm book, Investor List by Investor List" height={200}>
            <LineChart labels={listCommitted.map((b) => fdate(b.as_on_date))}
              series={[{ label: 'AUM (₹ Cr)', data: listCommitted.map((b) => cr(b.summary.totalAum)) }, { label: 'Live SIP (₹ L)', data: listCommitted.map((b) => b.summary.liveSip / 1e5), color: INK }]}
              format={(v) => `₹${Number(v).toFixed(0)} Cr`} rightFormat={(v) => `₹${Number(v).toFixed(0)} L`} />
          </ChartCard>)}
        <ClientReportTable title="Investor List uploads" rows={lists} latestId={latest?.id} manage={manage} onOpen={setStaged} onChange={reloadAll} />
      </>)}
      {tab === 'sip' && <SipHistory rows={sips.data} manage={manage} canRevert={can('users.manage')} onChange={reloadAll} />}
      {tab === 'txn' && <TxnHistory rows={txns.data} canRevert={can('users.manage')} onChange={reloadAll} />}
      {tab === 'bi' && <ClientReportTable title="Business Insight uploads" rows={bis} latestId={latest?.id} manage={manage} onOpen={setStaged} onChange={reloadAll} />}

      {latest && <div className="small muted">Client data as on {fdate(latest.as_on_date)}. <span className="link" onClick={() => nav('/today')}>See what changed →</span></div>}
    </AppShell>
  );
}
