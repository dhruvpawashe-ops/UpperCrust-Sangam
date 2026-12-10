// "Whose book" picker. Leaders choose any RM in their scope (or the whole team); a senior RM switches between
// themself and the RMs who report to them. Everyone else sees no picker.
import { useAuth } from '../../lib/auth';
import { Select } from './bits';

export function useRmChoices() {
  const { isManager, salesPeople, myTeam, user } = useAuth();
  if (isManager()) return { people: salesPeople, team: true };
  if (myTeam.length > 1) return { people: [...myTeam].sort((a, b) => (a.id === user.id ? -1 : b.id === user.id ? 1 : a.full_name.localeCompare(b.full_name))), team: false };
  return { people: [], team: false };
}

export default function RmSwitch({ value, onChange, wholeTeam = false }) {
  const { user } = useAuth();
  const { people, team } = useRmChoices();
  if (!people.length) return null;
  const opts = people.map((u) => [u.id, u.id === user.id ? `${u.full_name} (me)` : u.full_name]);
  return <Select value={value || (team && wholeTeam ? '' : user.id)} onChange={(v) => onChange(v === user.id && !team ? undefined : v)}
    blank={team && wholeTeam ? 'Whole team' : undefined} options={opts} style={{ width: 'auto' }} />;
}
