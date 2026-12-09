export type CarouselDirection = -1 | 1;

const angleBetweenCards = Math.PI / 2.7;
const arcSine = Math.sin(angleBetweenCards);
const arcDepth = 1 - Math.cos(angleBetweenCards);
const cardSpacing = 1.39;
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
  let lastMove = 0;
  let dragVelocity = 0;

  function place(card: HTMLElement, slot: number, opacity: number) {
    const angle = slot * angleBetweenCards;
    const sideways = Math.sin(angle) / arcSine;
    const recession = (1 - Math.cos(angle)) / arcDepth;
    const x = width * cardSpacing * sideways;
    const y = height * .17 * recession;
    const depth = -width * .39 * recession;
    card.style.transform = reducedMotion.matches ? `translateX(${slot * width * cardSpacing}px)`
      : `translate3d(${x}px, ${y}px, ${depth}px) rotateX(${recession * 9}deg) rotateZ(${sideways * 13}deg) rotateY(${-angle * radiansToDegrees * .58}deg)`;
    card.style.opacity = String(opacity);
  }

  function paint(value: number, tiltFade = 1) {
    progress = value;
    const crossing = Math.sin(value * Math.PI);
    const arrival = value + .135 * Math.sin(value * 2 * Math.PI);
    const exit = unit((value - .48) / .52);
    place(frame, -direction * value, 1 - exit * exit * (3 - 2 * exit));
    if (hasNeighbor) {
      place(neighbor, direction * (1 - arrival), unit(value * 7));
      neighbor.style.setProperty('--carousel-glint', String(crossing * .13));
      neighbor.style.setProperty('--carousel-light', `${50 + direction * (46 - value * 92)}%`);
    }
    stage.style.setProperty('--carousel-glow', String(hasNeighbor ? crossing * .28 : 0));
    onProgress(value, tiltFade);
  }

  function reset() {
    window.cancelAnimationFrame(animation);
    animation = 0;
    active = false;
    progress = 0;
    lastMove = 0;
    dragVelocity = 0;
    frame.style.removeProperty('transform');
    frame.style.removeProperty('opacity');
    neighbor.style.removeProperty('transform');
    neighbor.style.removeProperty('opacity');
    neighbor.style.removeProperty('--carousel-glint');
    neighbor.style.removeProperty('--carousel-light');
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
      if (direction !== nextDirection) {
        dragVelocity = 0;
        lastMove = 0;
      }
      active = true;
      direction = nextDirection;
      hasNeighbor = showNeighbor;
      neighbor.hidden = !hasNeighbor;
      stage.dataset.photoCarousel = 'dragging';
      paint(progress);
    },
    drag(distance: number) {
      const normalized = unit(distance / Math.max(1, width));
      const fraction = unit(normalized / cardSpacing);
      const followed = reducedMotion.matches ? fraction : Math.asin(fraction * arcSine) / angleBetweenCards;
      const next = hasNeighbor ? followed : Math.min(.14, normalized * .4);
      if (Math.abs(next - progress) > .001) {
        const now = performance.now();
        const interval = lastMove ? Math.max(8, now - lastMove) : 80;
        dragVelocity = .3 * dragVelocity + .7 * (next - progress) / interval;
        lastMove = now;
      }
      paint(next);
    },
    crossedThreshold(distance: number) {
      return hasNeighbor && distance >= Math.max(44, Math.min(94, width * .2));
    },
    settle(commit: boolean, finish: () => void) {
      const from = progress;
      const to = commit ? 1 : 0;
      const distance = to - from;
      const duration = reducedMotion.matches || Math.abs(distance) < .001 ? 0
        : commit ? 280 + Math.abs(distance) * 110 : 185 + from * 95;
      const started = performance.now();
      const recentVelocity = dragVelocity * unit(1 - (started - lastMove) / 105);
      const initialSlope = duration ? Math.max(0, Math.min(2.5, recentVelocity * duration / distance)) : 0;
      stage.dataset.photoCarousel = 'settling';
      function step(now: number) {
        const elapsed = duration && !reducedMotion.matches ? unit((now - started) / duration) : 1;
        const rest = 1 - elapsed;
        const eased = elapsed * elapsed * (3 - 2 * elapsed) + initialSlope * elapsed * rest * rest;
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
