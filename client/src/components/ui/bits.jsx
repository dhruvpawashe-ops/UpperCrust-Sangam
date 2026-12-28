// Small shared pieces: badges, progress, tabs, segmented control, form field, empty state, notice.
import { Info, Inbox } from 'lucide-react';
import { label } from '../../lib/formatters';

const TIER = { platinum: 'bdg-plat', gold: 'bdg-tgold', silver: 'bdg-silver', bronze: 'bdg-bronze', dormant: 'bdg-red' };
export const Tier = ({ t }) => (t ? <span className={`bdg ${TIER[t] || 'bdg-gray'}`}>{label(t)}</span> : null);

const STATUS = {
  open: 'bdg-amb', in_progress: 'bdg-gold', pending_client: 'bdg-gray', pending_rm: 'bdg-blue', pending_amc: 'bdg-gray', resolved: 'bdg-grn', closed: 'bdg-grn',
  cancelled: 'bdg-gray', converted: 'bdg-grn', lost: 'bdg-red', expired: 'bdg-gray', dismissed: 'bdg-gray', done: 'bdg-grn', won: 'bdg-grn',
  validated: 'bdg-gold', committed: 'bdg-grn', rejected: 'bdg-red', reverted: 'bdg-red', discarded: 'bdg-gray', checked: 'bdg-blue', superseded: 'bdg-gray',
  pending: 'bdg-amb', verified: 'bdg-grn', flagged: 'bdg-red', live: 'bdg-grn', completed: 'bdg-gray',
};
const WORDS = { pending_client: 'Waiting on client', pending_rm: 'Waiting on RM', pending_amc: 'Waiting on AMC' };
export const Status = ({ s, text }) => <span className={`bdg ${STATUS[s] || 'bdg-gray'}`}>{text || WORDS[s] || label(s)}</span>;
export const Pri = ({ p }) => <span className={`bdg ${{ critical: 'bdg-red', high: 'bdg-amb', medium: 'bdg-gold' }[p] || 'bdg-gray'}`}>{label(p)}</span>;
export const Dot = ({ p }) => <span className={`pdot p${p}`} title={['', 'Urgent', 'Soon', 'When possible'][p]} />;

export function Progress({ value, tone }) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  const color = tone || (value >= 100 ? 'linear-gradient(90deg,#3aa26c,#1f7a4d)' : value < 35 ? 'linear-gradient(90deg,#e07a6f,#b3261e)' : 'linear-gradient(90deg,#7fb2dc,#2f7bb4)');
  return <div className="pb"><div className="pt"><div className="pf" style={{ width: `${v}%`, background: color }} /></div><span className="pb-v">{value === null || value === undefined ? '—' : `${Math.round(value)}%`}</span></div>;
}

// tabs: [key, label, Icon?, count?]
export function Tabs({ tabs, value, onChange, sub }) {
  return (
    <div className={`tabs${sub ? ' sub' : ''}`} role="tablist" data-tour={sub ? undefined : 'tabs'}>
      {tabs.map(([k, t, Icon, n]) => (
        <button key={k} role="tab" aria-selected={value === k} className={`tab${value === k ? ' active' : ''}`} onClick={() => onChange(k)}>
          {Icon && <Icon />}{t}{n ? <span className="cnt">{n}</span> : null}
        </button>))}
    </div>
  );
}

export function Seg({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map(([k, t]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{t}</button>)}
    </div>
  );
}

export const Field = ({ label: l, children, hint }) => (
  <div className="fgrp"><label className="flbl">{l}</label>{children}{hint && <div className="hint">{hint}</div>}</div>
);

export const Empty = ({ icon: Icon = Inbox, title, children }) => (
  <div className="empty-sm"><div className="empty-ico">{typeof Icon === 'string' ? Icon : <Icon />}</div>{title && <div className="empty-t">{title}</div>}{children}</div>
);

export const Notice = ({ tone = '', icon: Icon = Info, children }) => <div className={`notice ${tone}`}><Icon /><div>{children}</div></div>;

export const Select = ({ value, onChange, options, blank, ...rest }) => (
  <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} {...rest}>
    {blank !== undefined && <option value="">{blank}</option>}
    {options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, label(o)]; return <option key={v} value={v}>{t}</option>; })}
  </select>
);
