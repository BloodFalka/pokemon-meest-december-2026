import { useCallback, useEffect, useRef, useState } from 'react';

export function useLoadMoreOnScroll(enabled: boolean, loadMore: () => void) {
  const marker = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = marker.current;
    if (!enabled || !button || !('IntersectionObserver' in globalThis)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting) && !document.querySelector('dialog[open]')) loadMore();
    }, {rootMargin: '0px 0px 520px 0px'});
    observer.observe(button);
    return () => observer.disconnect();
  }, [enabled, loadMore]);

  return marker;
}

export function useInfiniteWindow(key: string, total: number, pageSize: number) {
  const [window, setWindow] = useState({key, count: pageSize});
  const limit = window.key === key ? window.count : pageSize;
  const hasMore = limit < total;
  const loadMore = useCallback(() => {
    setWindow(previous => {
      const count = previous.key === key ? previous.count : pageSize;
      return count === limit && count < total ? {key, count: count + pageSize} : previous;
    });
  }, [key, limit, pageSize, total]);

  const marker = useLoadMoreOnScroll(hasMore, loadMore);
  return {limit, hasMore, loadMore, marker};
}
