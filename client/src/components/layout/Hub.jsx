// A page made of tabs (e.g. To-do = Suggested actions + Tasks). The active tab lives in ?tab= so links can open it directly.
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { Tabs } from '../ui/bits';
import AppShell, { Embedded } from './AppShell';

export default function Hub({ title, subtitle, tabs }) {
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const shown = tabs.filter((t) => !t.perm || can(t.perm));
  const cur = shown.find((t) => t.key === sp.get('tab')) || shown[0];
  const Page = cur.page;
  return (
    <AppShell title={title} subtitle={cur.subtitle || subtitle}>
      {shown.length > 1 && <Tabs tabs={shown.map((t) => [t.key, t.label, t.icon])} value={cur.key} onChange={(k) => setSp({ tab: k })} />}
      <Embedded.Provider value><Page key={cur.key} /></Embedded.Provider>
    </AppShell>
  );
}
