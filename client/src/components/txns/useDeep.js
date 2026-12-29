// Loads one part of the deeper Transactions analysis (trends, funds, cohorts, behaviour) for the chosen period and RM.
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';

export default function useDeep(part, base) {
  return useApi(() => api.get(`/api/transactions/deep/${part}`, base), [part, base.from, base.to, base.userId]);
}
