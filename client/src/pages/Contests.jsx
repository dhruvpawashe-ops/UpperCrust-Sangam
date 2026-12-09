import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import Spinner from '../components/ui/Spinner';
import { Empty, Progress, Seg, Status } from '../components/ui/bits';
import ContestModal from '../components/domain/ContestModal';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { fc, fdate, num } from '../lib/formatters';

export default function Contests() {
  const nav = useNavigate();
  const { can } = useAuth();
  const [f, set] = useFilters({ phase: 'running' });
  const [open, setOpen] = useState(!!f.new);
  const { data, reload } = useApi(() => api.get('/api/contests'), []);
  const list = (data?.contests || []).filter((c) => (f.phase === 'all' ? true : f.phase === 'running' ? ['running', 'upcoming'].includes(c.phase) : !['running', 'upcoming'].includes(c.phase)));
  const v = (c, x) => (x === null || x === undefined ? '—' : c.money ? fc(x) : num(x));
  return (
    <AppShell title="Contests" subtitle="Friendly competitions on SIPs, lumpsum, new accounts and reviews"
      actions={can('contests.manage') && <button className="btn btn-gold btn-sm" onClick={() => setOpen(true)}><Trophy />Launch contest</button>}>
      <div className="toolbar"><Seg options={[['running', 'Running & upcoming'], ['done', 'Finished'], ['all', 'All']]} value={f.phase} onChange={(p) => set({ phase: p })} /></div>
      {!data ? <Spinner /> : list.length === 0 ? <Empty icon={Trophy} title="No contests here">{can('contests.manage') ? 'Launch one to energise the team.' : 'Your head will launch contests here.'}</Empty> : (
        <div className="g3">{list.map((c) => (
          <div key={c.id} className="contest" onClick={() => nav(`/contests/${c.id}`)}>
            <div className="contest-hd"><div className="t">{c.title}</div><div className="m">{c.metric_label} · {fdate(c.start_date)} – {fdate(c.end_date)}</div></div>
            <div className="contest-bd">
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}><Status s={c.status} text={c.phase} />{c.prize && <span className="tag want">{c.prize}</span>}<span className="small muted" style={{ marginLeft: 'auto' }}>{c.participants} RMs</span></div>
              <ol className="podium">{(c.top || []).map((r, i) => (
                <li key={r.id}><span className={`rank r${i + 1}`}>{r.rank ?? ''}</span><span style={{ flex: 1 }}>{r.full_name}</span><span className="num">{v(c, r.value)}</span></li>))}</ol>
              {c.me && (<div style={{ marginTop: 8, padding: 8, background: 'var(--glt)', borderRadius: 'var(--r)' }}>
                <div className="small"><b>You:</b> {c.me.rank ? `#${c.me.rank} · ${v(c, c.me.value)}${c.target_value ? ` of ${v(c, c.target_value)}` : ''}` : `not on the board yet${c.target_value ? ` · target ${v(c, c.target_value)}` : ''}`}</div>
                {c.target_value && c.me.rank ? <Progress value={c.me.pct} /> : null}</div>)}
            </div>
          </div>))}</div>
      )}
      {open && data && <ContestModal metrics={data.metrics} onClose={() => { setOpen(false); set({ new: undefined }); }} onSaved={(c) => { reload(); nav(`/contests/${c.id}`); }} />}
    </AppShell>
  );
}
