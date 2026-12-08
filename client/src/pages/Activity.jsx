// Activity log for the head: who did what, when. Charts by day and by person filter the list.
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import DataTable from '../components/ui/DataTable';
import { ChartCard, BarChart, PALETTE } from '../components/ui/Charts';
import { Seg, Select } from '../components/ui/bits';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fdt, num, roleName } from '../lib/formatters';
import { FEED_KINDS } from '../lib/labels';

const day = (s) => new Date(new Date(s).getTime() + 5.5 * 3600e3).toISOString().slice(5, 10);

export default function Activity() {
  const nav = useNavigate();
  const { directory } = useAuth();
  const [f, set] = useFilters({ days: '7' });
  const { data } = useApi(() => api.get('/api/head/feed', { days: f.days, kind: f.kind, userId: f.userId, limit: 500 }), [f.days, f.kind, f.userId]);
  const rows = data?.rows || [];
  const days = [...new Set(rows.map((r) => day(r.at)))].sort();
  const kinds = Object.keys(FEED_KINDS).filter((k) => rows.some((r) => r.kind === k));
  const people = Object.values(rows.reduce((m, r) => { if (!r.actor_id) return m; m[r.actor_id] = m[r.actor_id] || { id: r.actor_id, name: r.actor, n: 0 }; m[r.actor_id].n += 1; return m; }, {})).sort((a, b) => b.n - a.n).slice(0, 15);

  return (
    <AppShell title="Activity log" subtitle="Every interaction, review, ticket, conversion, lead, import and contest across the firm">
      <div className="toolbar">
        <Seg options={[['1', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']]} value={f.days} onChange={(v) => set({ days: v })} />
        <Select value={f.kind} onChange={(v) => set({ kind: v })} blank="Everything" options={Object.entries(FEED_KINDS).map(([k, [, l]]) => [k, l])} />
        <Select value={f.userId} onChange={(v) => set({ userId: v })} blank="Everyone" options={directory.map((u) => [u.id, u.full_name])} />
        {data && <span className="small muted">{num(rows.length)} events{rows.length === 500 ? ' (latest 500)' : ''}</span>}
      </div>
      {!data ? <Spinner /> : (<>
        <div className="g21" style={{ marginBottom: 14 }}>
          <ChartCard title="Events per day" height={220}>
            <BarChart stacked labels={days} format={num}
              datasets={kinds.map((k, i) => ({ label: FEED_KINDS[k][1], data: days.map((d) => rows.filter((r) => r.kind === k && day(r.at) === d).length), backgroundColor: PALETTE[i % PALETTE.length] }))} />
          </ChartCard>
          <ChartCard title="Most active people · click to filter" height={220}>
            <BarChart horizontal labels={people.map((p) => p.name)} values={people.map((p) => p.n)} format={num} onPick={(i) => set({ userId: people[i].id })} />
          </ChartCard>
        </div>
        <DataTable rows={rows} onRowClick={(r) => r.link && nav(r.link)} maxHeight={640} empty="Nothing happened in this window."
          cols={[
            { key: 'at', label: 'When', render: (r) => <span className="small">{fdt(r.at)}</span> },
            { key: 'kind', label: '', render: (r) => { const [Icon, t] = FEED_KINDS[r.kind] || []; return Icon ? <span className="chip-ico" style={{ width: 30, height: 30 }} title={t}><Icon size={15} /></span> : null; } },
            { key: 'actor', label: 'Who', render: (r) => <>{r.actor || 'System'}<div className="small muted">{r.actor_role ? roleName(r.actor_role) : ''}</div></> },
            { key: 'title', label: 'What', render: (r) => <>{r.title}{r.subject_name && <div className="small muted">{r.subject_name}</div>}</> },
          ]} />
      </>)}
    </AppShell>
  );
}
