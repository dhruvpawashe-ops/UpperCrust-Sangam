// Guided tour across the real screens. start() from anywhere (Help page, welcome card); the tour opens each step's
// page and points at one thing on it. Survives page changes because it sits above the routes.
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { audienceOf } from '../../lib/faq';
import { stepsFor } from '../../lib/tourSteps';
import TourOverlay from './TourOverlay';

const Ctx = createContext({ start: () => {}, active: false });
export const useTour = () => useContext(Ctx);

export default function TourProvider({ children }) {
  const nav = useNavigate();
  const { user, can } = useAuth();
  const [i, setI] = useState(-1);
  const steps = useMemo(() => (user ? stepsFor(audienceOf(user, can), can) : []), [user, can]);

  const go = useCallback((k) => {
    if (k < 0 || k >= steps.length) { setI(-1); return; }
    const s = steps[k];
    if (s.path) nav(s.path);
    setI(k);
  }, [steps, nav]);
  const start = useCallback(() => go(0), [go]);
  const value = useMemo(() => ({ start, active: i >= 0 }), [start, i]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {i >= 0 && steps[i] && <TourOverlay step={steps[i]} n={i} total={steps.length} onNext={() => go(i + 1)} onBack={() => go(i - 1)} onClose={() => setI(-1)} />}
    </Ctx.Provider>
  );
}
