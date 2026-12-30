// Prospect pipeline: drag a card to move it through the stages. Lost asks for a reason; Won can link the new NJ investor.
import { useState } from 'react';
import toast from 'react-hot-toast';
import AppShell from '../components/layout/AppShell';
import KPICard from '../components/ui/KPICard';
import Spinner from '../components/ui/Spinner';
import { ChartCard, BarChart, GREEN, RED, GOLD } from '../components/ui/Charts';
import { Field, Select } from '../components/ui/bits';
import { Modal } from '../components/ui/Overlay';
import LeadModal from '../components/domain/LeadModal';
import LogActivity from '../components/domain/LogActivity';
import InvestorPicker from '../components/domain/InvestorPicker';
import LeadInsights from '../components/analysis/LeadInsights';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';
import { ago, dueIn, fc, label, num } from '../lib/formatters';
import { LEAD_STAGES } from '../lib/labels';

function StageChange({ lead, stage, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const [inv, setInv] = useState(null);
  const save = async () => {
    if (stage === 'lost' && reason.trim().length < 3) return toast.error('Why was it lost?');
    try {
      await api.patch(`/api/leads/${lead.id}`, { stage, lostReason: stage === 'lost' ? reason.trim() : undefined, convertedInvestorId: inv?.id });
      toast.success(stage === 'won' ? 'Marked as won' : 'Marked lost'); onSaved(); onClose();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal title={`${stage === 'won' ? 'Won' : 'Lost'} · ${lead.name}`} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className={`btn ${stage === 'won' ? 'btn-green' : 'btn-red'}`} onClick={save}>Confirm</button></>}>
      {stage === 'lost'
        ? <Field label="Reason"><textarea value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
        : <Field label="Link to the new investor (optional)" hint="Once they appear in the NJ report, link them so the win is counted."><InvestorPicker value={inv} onChange={setInv} /></Field>}
    </Modal>
  );
}

export default function Leads() {
  const { isManager, salesPeople } = useAuth();
  const [f, set] = useFilters({});
  const { data, reload } = useApi(() => api.get('/api/leads', { ownerId: f.ownerId }), [f.ownerId]);
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const [modal, setModal] = useState(null);

  const move = async (lead, stage) => {
    if (!lead || lead.stage === stage) return;
    if (stage === 'won' || stage === 'lost') { setModal({ k: 'stage', lead, stage }); return; }
    try { await api.patch(`/api/leads/${lead.id}`, { stage }); toast.success(`${lead.name} → ${label(stage)}`); reload(); } catch (e) { toast.error(e.message); }
  };
  const rows = data || [];
  const by = (s) => rows.filter((l) => l.stage === s);
  const val = (s) => by(s).reduce((t, l) => t + Number(l.expected_amount || 0), 0);
  const open = rows.filter((l) => !['won', 'lost'].includes(l.stage));

  return (
    <AppShell title="Leads" subtitle="New prospects — drag a card to move it along the pipeline"
      actions={<button className="btn btn-gold btn-sm" onClick={() => setModal({ k: 'edit' })}>+ New lead</button>}>
      {!data ? <Spinner /> : (<>
        <div className="g21" style={{ marginBottom: 16, alignItems: 'start' }}>
          <div className="cards c4" style={{ marginBottom: 0 }}>
            <KPICard label="Open leads" value={num(open.length)} sub={fc(open.reduce((t, l) => t + Number(l.expected_amount || 0), 0))} variant="gold" />
            <KPICard label="Follow-up overdue" value={num(rows.filter((l) => l.followup_overdue).length)} variant="red" />
            <KPICard label="Won" value={num(by('won').length)} sub={fc(val('won'))} variant="grn" />
            <KPICard label="Win rate" value={`${by('won').length + by('lost').length ? Math.round((100 * by('won').length) / (by('won').length + by('lost').length)) : 0}%`} sub="of closed leads" />
          </div>
          <ChartCard title="Pipeline value by stage" height={170}>
            <BarChart labels={LEAD_STAGES.map(([, t]) => t)} values={LEAD_STAGES.map(([s]) => val(s) / 1e5)} format={(v) => `₹${Number(v).toFixed(1)} L`}
              colors={LEAD_STAGES.map(([s]) => (s === 'won' ? GREEN : s === 'lost' ? RED : GOLD))} />
          </ChartCard>
        </div>
        {isManager() && <div className="toolbar"><Select value={f.ownerId} onChange={(v) => set({ ownerId: v })} blank="All RMs" options={salesPeople.map((u) => [u.id, u.full_name])} /></div>}
        <div className="kanban">
          {LEAD_STAGES.map(([s, t]) => (
            <div key={s} className={`kcol${over === s ? ' over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); move(drag, s); setDrag(null); }}>
              <div className="kcol-hd"><span>{t} · {by(s).length}</span><span>{fc(val(s))}</span></div>
              {by(s).map((l) => (
                <div key={l.id} className={`kcard${drag?.id === l.id ? ' dragging' : ''}`} draggable onDragStart={() => setDrag(l)} onDragEnd={() => setDrag(null)}
                  onClick={() => setModal({ k: 'edit', lead: l })}>
                  <div style={{ fontWeight: 600 }}>{l.name}</div>
                  <div className="small muted">{label(l.source)}{l.city ? ` · ${l.city}` : ''} · {l.owner}</div>
                  {l.expected_amount && <div className="num" style={{ marginTop: 3 }}>{fc(l.expected_amount)}</div>}
                  {l.next_followup_at && !['won', 'lost'].includes(s) && <div className={`small ${dueIn(l.next_followup_at).tone}`}>Follow-up {dueIn(l.next_followup_at).text}</div>}
                  {s === 'lost' && l.lost_reason && <div className="small neg">{l.lost_reason}</div>}
                  <div style={{ display: 'flex', gap: 4, marginTop: 6 }} onClick={(e) => e.stopPropagation()}>
                    {!['won', 'lost'].includes(s) && <button className="btn btn-ghost btn-xs" onClick={() => setModal({ k: 'log', lead: l })}>Log</button>}
                    <span className="small muted" style={{ marginLeft: 'auto', alignSelf: 'center' }}>{ago(l.stage_changed_at)}</span>
                  </div>
                </div>))}
            </div>))}
        </div>
        <LeadInsights onOpen={(l) => { const full = rows.find((x) => x.id === l.id); if (full) setModal({ k: 'edit', lead: full }); }} />
      </>)}
      {modal?.k === 'edit' && <LeadModal lead={modal.lead} onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.k === 'stage' && <StageChange lead={modal.lead} stage={modal.stage} onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.k === 'log' && <LogActivity lead={modal.lead} onClose={() => setModal(null)} onSaved={reload} />}
    </AppShell>
  );
}
