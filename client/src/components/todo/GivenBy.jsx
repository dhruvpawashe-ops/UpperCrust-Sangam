// "Who gave you this?" A colleague from Sangam, or anyone else by name (a client, an AMC, a visitor).
import { useState } from 'react';
import { useAuth } from '../../lib/auth';

const OTHER = '__other';

export default function GivenBy({ value, onChange, id }) {
  const { user, directory } = useAuth();
  const people = directory.filter((u) => u.id !== user.id).sort((a, b) => a.full_name.localeCompare(b.full_name));
  const [typing, setTyping] = useState(!!value.name);
  const pick = (e) => {
    const v = e.target.value;
    if (v === OTHER) { setTyping(true); onChange({ id: null, name: '' }); } else { setTyping(false); onChange({ id: v || null, name: null }); }
  };
  return (
    <div className="td-given">
      <select id={id} value={typing ? OTHER : value.id || ''} onChange={pick}>
        <option value="">Nobody, my own task</option>
        {people.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        <option value={OTHER}>Someone else…</option>
      </select>
      {typing && <input type="text" value={value.name || ''} maxLength={120} placeholder="Their name, e.g. Mr Shah (client) or CAMS"
        onChange={(e) => onChange({ id: null, name: e.target.value })} autoFocus aria-label="Name of the person who gave the task" />}
    </div>
  );
}
