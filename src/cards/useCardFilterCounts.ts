import { useEffect, useState } from 'react';
import { loadCardFilterCounts } from './catalog';
import type { CardFilterCounts } from './catalog';

export function useCardFilterCounts(request: string | undefined, owner: string | undefined, membership: string, delay = 0) {
  const [result, setResult] = useState<{request: string; owner?: string; membership: string; counts: CardFilterCounts}>();

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadCardFilterCounts(request, Boolean(owner), controller.signal).then(counts => {
        if (!controller.signal.aborted) setResult({request, owner, membership, counts});
      }).catch(() => { /* The filters and results remain available if counts fail to load. */ });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request, owner, membership, delay]);

  return result && result.request === request && result.owner === owner && result.membership === membership
    ? result.counts : undefined;
}
