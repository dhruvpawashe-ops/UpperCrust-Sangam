// Shared by the SIP tabs: which RM's book (managers can pick one) and the request params that go with it.
import { useAuth } from '../../lib/auth';
import { useFilters } from '../../lib/useFilters';
import { Select } from '../../components/ui/bits';

export function useSipScope() {
  const { isManager, salesPeople } = useAuth();
  const [f, set] = useFilters({});
  const picker = isManager()
    ? <Select value={f.userId || ''} onChange={(v) => set({ userId: v })} blank="Whole team" options={salesPeople.map((u) => [u.id, u.full_name])} style={{ width: 'auto' }} />
    : null;
  return { f, set, q: { userId: f.userId }, picker, manager: isManager() && !f.userId };
}
