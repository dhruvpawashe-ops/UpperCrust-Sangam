import AppShell from '../components/layout/AppShell';
import { Tabs } from '../components/ui/bits';
import People from '../components/settings/People';
import Codes from '../components/settings/Codes';
import Branches from '../components/settings/Branches';
import RequestTypes from '../components/settings/RequestTypes';
import Questionnaire from '../components/settings/Questionnaire';
import Milestones from '../components/settings/Milestones';
import { Embedded } from '../components/layout/AppShell';
import Audit from './Audit';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/useApi';
import { useFilters } from '../lib/useFilters';

export default function Settings() {
  const { can } = useAuth();
  const [f, set] = useFilters({ tab: 'people' });
  const branches = useApi(() => api.get('/api/org/branches'), []);
  return (
    <AppShell title="Settings" subtitle="People, NJ name mapping, branches, request types and who handles them, the review questionnaire, milestones and the audit trail">
      <Tabs value={f.tab} onChange={(t) => set({ tab: t })} tabs={[['people', 'People'], ['codes', 'NJ name mapping'], ['branches', 'Branches'], ['sla', 'Request types'], ['review', 'Review questionnaire'], ['milestones', 'Milestones'], ...(can('audit.read') ? [['audit', 'Audit trail']] : [])]} />
      <div style={{ marginTop: 12 }}>
        {f.tab === 'people' && <People branches={branches.data || []} />}
        {f.tab === 'codes' && <Codes />}
        {f.tab === 'branches' && <Branches branches={branches.data || []} onSaved={branches.reload} />}
        {f.tab === 'sla' && <RequestTypes />}
        {f.tab === 'review' && <Questionnaire />}
        {f.tab === 'milestones' && <Milestones />}
        {f.tab === 'audit' && <Embedded.Provider value><Audit /></Embedded.Provider>}
      </div>
    </AppShell>
  );
}
