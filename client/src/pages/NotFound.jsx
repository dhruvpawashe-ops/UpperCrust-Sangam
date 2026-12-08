import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import AppShell from '../components/layout/AppShell';

export default function NotFound() {
  return (
    <AppShell title="Page not found">
      <div className="empty"><div className="empty-ico"><Compass /></div><div>This page doesn't exist or you don't have access to it.</div>
        <Link className="btn btn-gold" to="/">Go home</Link></div>
    </AppShell>
  );
}
