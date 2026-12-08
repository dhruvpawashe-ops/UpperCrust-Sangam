// Filters kept in the URL so views can be bookmarked, shared and reached from chart clicks.
import { useSearchParams } from 'react-router-dom';

export function useFilters(defaults = {}) {
  const [sp, setSp] = useSearchParams();
  const f = { ...defaults };
  for (const [k, v] of sp.entries()) f[k] = v;
  const set = (patch, { keepPage } = {}) => {
    const next = { ...f, ...patch };
    if (!keepPage && !('page' in patch)) delete next.page;
    const clean = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== undefined && v !== null && v !== '' && v !== defaults[k]));
    setSp(clean, { replace: true });
  };
  return [f, set];
}
