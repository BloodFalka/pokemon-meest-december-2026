import { useState } from 'react';
import type { ImagePreview } from '../data/photoPreviews';

const loaded = new Set<string>();
const candidateKey = ({src, srcSet}: ImagePreview) => srcSet ?? src;

export function useImagePreview<T extends ImagePreview>(candidates: T[]) {
  const [failures, setFailures] = useState<string[]>([]);
  const [readyKey, setReadyKey] = useState('');
  const candidate = candidates.find(option => !failures.includes(candidateKey(option)));
  const key = candidate && candidateKey(candidate);
  const props = candidate && key ? {
    src: candidate.src,
    srcSet: candidate.srcSet,
    onLoad: () => { loaded.add(key); setReadyKey(key); },
    onError: () => { loaded.delete(key); setFailures(previous => [...previous, key]); },
  } : undefined;
  return {candidate, props, key, ready: Boolean(key && (readyKey === key || loaded.has(key)))};
}
