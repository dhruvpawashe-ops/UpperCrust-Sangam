// Pick several colleagues: chosen people show as removable chips, the rest in a dropdown.
import { X } from 'lucide-react';
import { Select } from '../ui/bits';

export default function PeoplePicker({ people, value, onChange, blank = 'Add a person…' }) {
  const chosen = people.filter((u) => value.includes(u.id));
  const rest = people.filter((u) => !value.includes(u.id));
  return (
    <div className="stack" style={{ gap: 6 }}>
      {chosen.length > 0 && (
        <div className="chips">{chosen.map((u) => (
          <span key={u.id} className="tag">{u.full_name}
            <button type="button" className="tag-x" aria-label={`Remove ${u.full_name}`} onClick={() => onChange(value.filter((x) => x !== u.id))}><X /></button>
          </span>))}
        </div>)}
      {rest.length > 0 && <Select value="" onChange={(v) => v && onChange([...value, v])} blank={blank} options={rest.map((u) => [u.id, u.full_name])} />}
    </div>
  );
}
