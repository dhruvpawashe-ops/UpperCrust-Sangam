import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useAuth } from './lib/auth';
import Spinner from './components/ui/Spinner';
import Login from './pages/Login';
import TourProvider from './components/tour/TourProvider';

const PAGES = {
  Today: lazy(() => import('./pages/Today.jsx')), Command: lazy(() => import('./pages/Command.jsx')),
  Todo: lazy(() => import('./pages/hubs/Todo.jsx')), Requests: lazy(() => import('./pages/hubs/Requests.jsx')),
  Growth: lazy(() => import('./pages/hubs/Growth.jsx')), Sips: lazy(() => import('./pages/hubs/Sips.jsx')), Team: lazy(() => import('./pages/hubs/Team.jsx')),
  Reviews: lazy(() => import('./pages/Reviews.jsx')), ReviewNew: lazy(() => import('./pages/ReviewNew.jsx')),
  ReviewDetail: lazy(() => import('./pages/ReviewDetail.jsx')), Leads: lazy(() => import('./pages/Leads.jsx')),
  TicketDetail: lazy(() => import('./pages/TicketDetail.jsx')), Investors: lazy(() => import('./pages/Investors.jsx')),
  InvestorDetail: lazy(() => import('./pages/InvestorDetail.jsx')), Household: lazy(() => import('./pages/Household.jsx')),
  CrossSell: lazy(() => import('./pages/CrossSell.jsx')), Contests: lazy(() => import('./pages/Contests.jsx')),
  ContestDetail: lazy(() => import('./pages/ContestDetail.jsx')), Imports: lazy(() => import('./pages/Imports.jsx')),
  Settings: lazy(() => import('./pages/Settings.jsx')), Account: lazy(() => import('./pages/Account.jsx')),
  Cockpit: lazy(() => import('./pages/hubs/Cockpit.jsx')), ReviewMeeting: lazy(() => import('./pages/ReviewMeeting.jsx')),
  MeetingDetail: lazy(() => import('./pages/MeetingDetail.jsx')), Help: lazy(() => import('./pages/Help.jsx')), Feed: lazy(() => import('./pages/Feed.jsx')), MyTeam: lazy(() => import('./pages/MyTeam.jsx')), MyTodo: lazy(() => import('./pages/MyTodo.jsx')), Transactions: lazy(() => import('./pages/Transactions.jsx')), NotFound: lazy(() => import('./pages/NotFound.jsx')), WealthCard: lazy(() => import('./pages/WealthCard.jsx')),
};

// [path, page, permission]
const ROUTES = [
  ['/today', 'Today'], ['/command', 'Command', 'head.view'], ['/todo', 'Todo', 'sales.work'],
  ['/reviews', 'Reviews', 'sales.work'], ['/reviews/new/:investorId', 'ReviewNew', 'sales.work'], ['/reviews/:id', 'ReviewDetail', 'sales.work'],
  ['/requests', 'Requests'], ['/requests/:id', 'TicketDetail'], ['/leads', 'Leads', 'sales.work'],
  ['/clients', 'Investors', 'investors.read'], ['/clients/:id', 'InvestorDetail', 'investors.read'], ['/clients/:id/card', 'WealthCard', 'investors.read'], ['/households/:id/card', 'WealthCard', 'investors.read'], ['/households/:id', 'Household', 'investors.read'],
  ['/cross-sell', 'CrossSell', 'sales.work'], ['/growth', 'Growth', 'sales.work'], ['/sips', 'Sips', ['sales.work', 'analytics.team']], ['/team', 'Team', 'analytics.team'],
  ['/cockpit', 'Cockpit', 'analytics.team'], ['/review/:rmId', 'ReviewMeeting', 'meetings.manage'], ['/meetings/:id', 'MeetingDetail'],
  ['/contests', 'Contests', ['sales.work', 'contests.manage']], ['/contests/:id', 'ContestDetail', ['sales.work', 'contests.manage']],
  ['/data', 'Imports', ['imports.view', 'imports.manage']], ['/settings', 'Settings', 'users.manage'], ['/account', 'Account'], ['/help', 'Help'], ['/feed', 'Feed'], ['/my-team', 'MyTeam', 'team.juniors'], ['/my-todo', 'MyTodo'], ['/transactions', 'Transactions', 'investors.read'],
];

// Older addresses (and links inside earlier alerts) keep working.
const MOVED = [['/actions', '/todo'], ['/tickets', '/requests'], ['/operations', '/requests?tab=ops'],
  ['/investors', '/clients'], ['/performance', '/growth'], ['/targets', '/team?tab=targets'], ['/activity', '/team?tab=activity'],
  ['/imports', '/data'], ['/audit', '/settings?tab=audit']];
// Old task alerts link to /tasks: RMs have tasks in their To-do, ops people in My to-do.
function TasksHome() {
  const { can, loading } = useAuth();
  if (loading) return <Spinner fullPage />;
  return <Navigate to={can('sales.work') ? '/todo?tab=tasks' : '/my-todo'} replace />;
}
function MovedWithId({ to }) { const { id } = useParams(); return <Navigate to={`${to}/${id}`} replace />; }

function Guard({ perm, children }) {
  const { user, loading, can } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner fullPage />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (user.mustChangePassword) return <Navigate to="/login" replace />;
  if (perm && !can(perm)) return <PAGES.NotFound />;
  return children;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner fullPage />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={['head', 'admin', 'management'].includes(user.role) ? '/command' : '/today'} replace />;
}

export default function App() {
  return (
    <TourProvider><Suspense fallback={<Spinner fullPage />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Home />} />
        {ROUTES.map(([path, name, perm]) => {
          const Page = PAGES[name];
          return <Route key={path} path={path} element={<Guard perm={perm}><Page /></Guard>} />;
        })}
        {MOVED.map(([from, to]) => <Route key={from} path={from} element={<Navigate to={to} replace />} />)}
        <Route path="/tasks" element={<TasksHome />} />
        <Route path="/tickets/:id" element={<MovedWithId to="/requests" />} />
        <Route path="/investors/:id" element={<MovedWithId to="/clients" />} />
        <Route path="*" element={<Guard><PAGES.NotFound /></Guard>} />
      </Routes>
    </Suspense></TourProvider>
  );
}
