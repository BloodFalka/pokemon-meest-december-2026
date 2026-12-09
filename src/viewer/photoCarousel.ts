export type CarouselDirection = -1 | 1;

const angleBetweenCards = Math.PI / 2.7;
const arcSine = Math.sin(angleBetweenCards);
const arcDepth = 1 - Math.cos(angleBetweenCards);
const edgeDepth = 105;
const radiansToDegrees = 180 / Math.PI;
const unit = (value: number) => Math.max(0, Math.min(1, value));

export function connectPhotoCarousel(
  stage: HTMLElement, frame: HTMLElement, neighbor: HTMLElement, reducedMotion: MediaQueryList,
  onProgress: (progress: number, tiltFade: number) => void,
) {
  let width = 0;
  let height = 0;
  let direction: CarouselDirection = 1;
  let hasNeighbor = false;
  let progress = 0;
  let active = false;
  let animation = 0;

  function place(card: HTMLElement, slot: number, opacity: number) {
    const angle = slot * angleBetweenCards;
    const sideways = Math.sin(angle) / arcSine;
    const recession = (1 - Math.cos(angle)) / arcDepth;
    const x = width * .93 * sideways;
    const y = height * .13 * recession;
    card.style.transform = reducedMotion.matches ? `translateX(${slot * width}px)`
      : `translate3d(${x}px, ${y}px, ${-edgeDepth * recession}px) rotateZ(${sideways * 14}deg) rotateY(${-angle * radiansToDegrees * .65}deg) scale(${1 - .13 * recession})`;
    card.style.opacity = String(opacity);
  }

  function paint(value: number, tiltFade = 1) {
    progress = value;
    place(frame, -direction * value, 1 - .53 * unit((value - .58) / .42));
    if (hasNeighbor) place(neighbor, direction * (1 - value), unit(value * 6));
    stage.style.setProperty('--carousel-glow', String(hasNeighbor ? Math.sin(value * Math.PI) * .37 : 0));
    onProgress(value, tiltFade);
  }

  function reset() {
    window.cancelAnimationFrame(animation);
    animation = 0;
    active = false;
    progress = 0;
    frame.style.removeProperty('transform');
    frame.style.removeProperty('opacity');
    neighbor.style.removeProperty('transform');
    neighbor.style.removeProperty('opacity');
    stage.style.removeProperty('--carousel-glow');
    delete stage.dataset.photoCarousel;
    neighbor.hidden = true;
  }

  return {
    get active() { return active; },
    start(nextDirection: CarouselDirection, showNeighbor: boolean) {
      if (!active) {
        width = frame.offsetWidth;
        height = frame.offsetHeight;
        progress = 0;
      }
      active = true;
      direction = nextDirection;
      hasNeighbor = showNeighbor;
      neighbor.hidden = !hasNeighbor;
      stage.dataset.photoCarousel = 'dragging';
    },
    drag(distance: number) {
      const normalized = unit(distance / Math.max(1, width));
      const followed = reducedMotion.matches ? normalized : Math.asin(unit(normalized / .93) * arcSine) / angleBetweenCards;
      paint(hasNeighbor ? followed : Math.min(.14, normalized * .4));
    },
    crossedThreshold(distance: number) {
      return hasNeighbor && distance >= Math.max(44, Math.min(94, width * .2));
    },
    settle(commit: boolean, finish: () => void) {
      const from = progress;
      const to = commit ? 1 : 0;
      const duration = reducedMotion.matches ? 0 : commit ? 255 + (1 - from) * 100 : 180 + from * 90;
      const started = performance.now();
      stage.dataset.photoCarousel = 'settling';
      function step(now: number) {
        const elapsed = duration && !reducedMotion.matches ? unit((now - started) / duration) : 1;
        const eased = 1 - (1 - elapsed) ** 3;
        paint(from + (to - from) * eased, 1 - eased);
        if (elapsed < 1) animation = window.requestAnimationFrame(step);
        else {
          reset();
          finish();
        }
      }
      if (duration) animation = window.requestAnimationFrame(step);
      else step(started);
    },
    reset,
  };
}
