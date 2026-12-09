// One target for many RMs in one go (e.g. every RM: 10 new SIPs in January).
import { useState } from 'react';
import toast from 'react-hot-toast';
import Spinner from '../../components/ui/Spinner';
import { Field, Notice, Select } from '../../components/ui/bits';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { todayIST } from '../../lib/formatters';

const MONEY = ['net_sales', 'lumpsum', 'sip_gross', 'aum_growth'];

export default function BulkTargets() {
  const [month, setMonth] = useState(todayIST().slice(0, 7));
  const { data } = useApi(() => api.get('/api/targets', { month }), [month]);
  const [metric, setMetric] = useState('sips_started');
  const [value, setValue] = useState('');
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!data) return <Spinner />;
  const ids = picked || new Set(data.rows.map((r) => r.userId));
  const toggle = (id) => { const n = new Set(ids); n.has(id) ? n.delete(id) : n.add(id); setPicked(n); };
  const save = async () => {
    if (!ids.size || value === '') return toast.error('Pick RMs and enter a target');
    setBusy(true);
    try {
      await api.post('/api/cockpit/targets', { userIds: [...ids], periodStart: `${month}-01`, metric, targetValue: Number(value) });
      toast.success(`Target set for ${ids.size} RM${ids.size === 1 ? '' : 's'}`);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <Notice>This sets the same target for every RM ticked below. Existing targets for that month and measure are replaced. Fine-tune one RM at a time in Team → Targets.</Notice>
      <div className="panel">
        <div className="g3">
          <Field label="Month"><input type="month" value={month} onChange={(e) => { setMonth(e.target.value); setPicked(null); }} /></Field>
          <Field label="Measure"><Select value={metric} onChange={setMetric} options={Object.entries(data.metrics)} /></Field>
          <Field label={MONEY.includes(metric) ? 'Target (₹)' : 'Target (count)'}><input type="number" min="0" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        </div>
        <div className="flbl" style={{ marginTop: 8 }}>RMs ({ids.size} of {data.rows.length})
          <button className="link small" style={{ marginLeft: 10 }} onClick={() => setPicked(new Set(data.rows.map((r) => r.userId)))}>All</button>
          <button className="link small" style={{ marginLeft: 8 }} onClick={() => setPicked(new Set())}>None</button>
        </div>
        <div className="chips" style={{ margin: '8px 0 14px' }}>
          {data.rows.map((r) => {
            const cur = r.metrics.find((m) => m.metric === metric);
            return <span key={r.userId} className={`tag click ${ids.has(r.userId) ? 'want' : ''}`} onClick={() => toggle(r.userId)}
              title={cur?.target != null ? `Current target ${cur.target}` : 'No target yet'}>{r.name}{cur?.target != null ? ` · ${cur.target}` : ''}</span>;
          })}
        </div>
        <button className="btn btn-gold" disabled={busy} onClick={save}>Set target for {ids.size} RM{ids.size === 1 ? '' : 's'}</button>
      </div>
    </>
  );
}
