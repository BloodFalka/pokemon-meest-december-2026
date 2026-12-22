import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ImagePreview } from '../data/photoPreviews';

const loaded = new Set<string>();
const candidateKey = ({src, srcSet}: ImagePreview) => srcSet ?? src;

export function useImagePreview<T extends ImagePreview>(candidates: T[], recoverVisible?: (image: HTMLImageElement) => void) {
  const [failures, setFailures] = useState<string[]>([]);
  const [readyKey, setReadyKey] = useState('');
  const image = useRef<HTMLImageElement>(null);
  const candidate = candidates.find(option => !failures.includes(candidateKey(option)));
  const key = candidate && candidateKey(candidate);
  const ready = Boolean(key && (readyKey === key || loaded.has(key)));
  const canRecover = Boolean(recoverVisible || candidates.length > 1);

  const recover = useEffectEvent((attempt: string, element: HTMLImageElement) => {
    if (!candidate || key !== attempt) return;
    if (element.complete && element.naturalWidth > 0) {
      recoverVisible?.(element);
      loaded.add(attempt);
      setReadyKey(attempt);
      return;
    }

    const origin = new URL(candidate.src, location.href).origin;
    const available = candidates.filter(option => !failures.includes(candidateKey(option)));
    const sameOrigin = available.filter(option => new URL(option.src, location.href).origin === origin);
    const failed = sameOrigin.length < available.length ? sameOrigin.map(candidateKey) : [attempt];
    setFailures(previous => [...previous, ...failed]);
  });

  useEffect(() => {
    const element = image.current;
    if (!canRecover || !key || !element) return;
    if (element.complete && element.naturalWidth > 0) {
      if (!ready) recover(key, element);
      return;
    }

    let timer: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer);
      // Start the timeout only when a lazy thumbnail can be seen.
      if (entry.isIntersecting) timer = window.setTimeout(() => recover(key, element), 4200);
    });
    observer.observe(element);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [canRecover, key, ready]);

  const props = candidate && key ? {
    ref: image,
    src: candidate.src,
    srcSet: candidate.srcSet,
    onLoad: () => { loaded.add(key); setReadyKey(key); },
    onError: () => { loaded.delete(key); setFailures(previous => [...previous, key]); },
  } : undefined;
  return {candidate, props, key, ready};
}
