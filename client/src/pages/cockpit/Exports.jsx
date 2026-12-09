// Who downloaded what in the last 90 days, flagged when the file had mobile numbers, PAN or email.
import DataTable from '../../components/ui/DataTable';
import Spinner from '../../components/ui/Spinner';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { fdt, num, roleName } from '../../lib/formatters';

export default function Exports() {
  const { data } = useApi(() => api.get('/api/cockpit/exports'), []);
  if (!data) return <Spinner />;
  const sensitive = data.filter((r) => r.sensitive?.length);
  return (
    <DataTable title={`${num(data.length)} downloads`} sub={`${num(sensitive.length)} with contact or PAN details`} rows={data} exportName="Excel downloads"
      cols={[
        { key: 'at', label: 'When', sort: true, render: (r) => fdt(r.at) },
        { key: 'actor', label: 'Who', sort: true, render: (r) => <><b>{r.actor || '—'}</b><div className="small muted">{roleName(r.role)}</div></> },
        { key: 'name', label: 'File', sort: true },
        { key: 'rows', label: 'Rows', align: 'r', sort: true, render: (r) => num(r.rows) },
        { key: 'sensitive', label: 'Contact / PAN', render: (r) => (r.sensitive?.length ? <span className="bdg bdg-amb">{r.sensitive.join(', ')}</span> : <span className="muted">—</span>) },
      ]} />
  );
}
