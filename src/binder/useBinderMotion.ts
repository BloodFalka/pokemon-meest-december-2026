import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useLayoutEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

export interface Turn {
  from: number;
  to: number;
  dual: boolean;
  forward: boolean;
}

export function usePageTurn(
  leaf: RefObject<HTMLDivElement | null>,
  turn: Turn | null,
  setTurn: (turn: Turn | null) => void,
) {
  useLayoutEffect(() => {
    if (!leaf.current || !turn) return;
    const angle = (turn.forward ? -1 : 1) * (turn.dual ? 180 : 102);
    const animation = leaf.current.animate([{transform: 'rotateY(0deg)'}, {transform: 'rotateY(' + angle + 'deg)'}],
      {duration: 640, easing: 'cubic-bezier(.33,.06,.24,1)', fill: 'both'});
    void animation.finished.then(() => setTurn(null), () => {});
    return () => animation.cancel();
  }, [leaf, turn, setTurn]);
}

export interface CoverFlight {
  left: number;
  top: number;
  width: number;
  height: number;
  src: string;
}

export function useCoverFlight(
  image: RefObject<HTMLImageElement | null>,
  flight: CoverFlight | null,
  setFlight: (flight: CoverFlight | null) => void,
) {
  useLayoutEffect(() => {
    if (!image.current || !flight) return;
    const animation = image.current.animate([
      {transform: 'rotateY(0deg)', opacity: 1},
      {transform: 'rotateY(-72deg) translateZ(20px)', opacity: .92, offset: .62},
      {transform: 'rotateY(-108deg) translateZ(8px)', opacity: 0},
    ], {duration: 640, easing: 'cubic-bezier(.25,.08,.22,1)', fill: 'both'});
    void animation.finished.then(() => setFlight(null), () => {});
    return () => animation.cancel();
  }, [image, flight, setFlight]);
}
