// Shared by the SIP tabs: which RM's book (managers can pick one) and the request params that go with it.
import { useAuth } from '../../lib/auth';
import { useFilters } from '../../lib/useFilters';
import RmSwitch from '../../components/ui/RmSwitch';

export function useSipScope() {
  const { isManager } = useAuth();
  const [f, set] = useFilters({});
  const picker = <RmSwitch value={f.userId} onChange={(v) => set({ userId: v })} wholeTeam />;
  return { f, set, q: { userId: f.userId }, picker, manager: isManager() && !f.userId };
}
