import { publicAsset } from '../data/format';
import type { GalleryPhoto, PhotoGallery, PhotoRequest, ViewerState } from './models';
import { galleryImages, galleryVariant, wishForVariant } from './models';
import { isPaperVariant } from '../data/cardVariants';
import { cardBackUrl } from './cardBack';
import { clearScanTurn, isLandscapeScan, orientCardScan } from './cardScan';
import { prepareLenticular } from './lenticular';
import { connectPhotoCarousel } from './photoCarousel';
import type { CarouselDirection } from './photoCarousel';
import { fullScanUrls, photoScans } from './photoScans';

type Drag = {id: number; x: number; y: number; axis?: 'horizontal' | 'vertical'};
type Face = ViewerState['face'];
type PhotoState = ViewerState['photoState'];
type FlightStep = {at: number; transform: string; angle: number; opacity?: number};
type SensorReading = {angle: number; beta: number; gamma: number};
const scanTurnDuration = 440;
const settlePause = 140;

interface ViewerElements {
  dialog: HTMLDialogElement;
  stage: HTMLDivElement;
  frame: HTMLDivElement;
  neighbor: HTMLDivElement;
  neighborImage: HTMLImageElement;
  neighborLens: HTMLCanvasElement;
  neighborBack: HTMLImageElement;
  surface: HTMLDivElement;
  turn: HTMLDivElement;
  preview: HTMLImageElement;
  image: HTMLImageElement;
  lensCanvas: HTMLCanvasElement;
  backImage: HTMLImageElement;
  form: HTMLFormElement;
}

export function connectPhotoMotion(
  {dialog, stage, frame, neighbor, neighborImage, neighborLens, neighborBack, surface, turn, preview, image, lensCanvas, backImage, form}: ViewerElements,
  publish: (state: ViewerState) => void,
  syncPageScroll: () => void,
) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const listeners = new AbortController();
  function listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement, type: K, handler: (event: HTMLElementEventMap[K]) => void,
  ) {
    target.addEventListener(type, handler, { signal: listeners.signal });
  }
  const touchScreen = window.matchMedia("(any-pointer: coarse)");
  const tapTolerance = 9;
  const dismissDistance = 72;
  const clamp = (value: number) => Math.max(-1, Math.min(1, value));
  const isCard = () => dialog.classList.contains("is-card");
  const isScanReview = () => dialog.classList.contains("is-scan-review");
  const motionAllowed = () => dialog.open && isCard() && !reducedMotion.matches;
  const canTilt = () => motionAllowed() && !flight && !faceTurn && !awaitingReveal && !carousel.active && !closing;

  let pose = {x:0,y:0};
  let target = pose;
  let velocity = {x:0,y:0};
  let previousFrame: number | null = null;
  let animation = 0;
  let followRate = 23;
  let gesture: Drag | null = null;
  let ignoreClick = false;
  let backdropTouch: Drag | null = null;
  let ignoreBackdropClick = false;
  let sensorPose = {x:0,y:0};
  let sensorCenter: SensorReading | null = null;
  let sensorReading: SensorReading | null = null;
  let sensorListening = false;
  let permission: PermissionState | null = null;
  let permissionRequest: Promise<PermissionState> | undefined;
  let openSequence = 0;
  let revealTimer = 0;
  let revealAfter = 0;
  let awaitingReveal = false;
  let origin: HTMLElement | null = null;
  let opener: HTMLElement | null = null;
  let originFade: Animation | null = null;
  let clearPointerFocus: (() => void) | undefined;
  let flight: {move: Animation; spin: Animation} | null = null;
  let faceTurn: Animation | null = null;
  let resetTilt: Animation | null = null;
  let photoState: PhotoState = "idle";
  let photoFace: Face = "back";
  let lensFrames: PhotoRequest['lenticularFrames'];
  let drawLens: ReturnType<typeof prepareLenticular>;
  let lensIndex = 0;
  let manualLensAt: number | undefined;
  let label = "";
  let labelLanguage: GalleryPhoto['labelLanguage'];
  let originalName: GalleryPhoto['originalName'];
  let rarity: string | undefined;
  let closing = false;
  let gallery: PhotoGallery | undefined;
  let galleryPaging: {controller: AbortController; pending?: Promise<boolean>} | undefined;
  let sliding = false;
  let queuedDirection: CarouselDirection | undefined;
  let neighborDirection: CarouselDirection | undefined;
  let navTimer = 0;
  let wheelDistance = 0;
  let wheelConsumed = false;
  const scans = photoScans();
  let startingTilt = {x: 0, y: 0};
  const carousel = connectPhotoCarousel(stage, frame, neighbor, reducedMotion, (progress, tiltFade) => {
    const weight = Math.max(0, 1 - progress * 5) * tiltFade;
    pose = {x: startingTilt.x * weight, y: startingTilt.y * weight};
    paintPose();
  });

  function thumbnailTransform() {
    if (!origin?.isConnected) return null;
    const thumbnail = (origin.querySelector("[data-photo-preview], [data-lenticular-thumb]:not([hidden])")?.parentElement ?? origin).getBoundingClientRect();
    const container = origin.closest(".included")?.getBoundingClientRect();
    const middleX = thumbnail.left + thumbnail.width/2;
    const middleY = thumbnail.top + thumbnail.height/2;
    if (!thumbnail.width || !thumbnail.height || middleX < 0 || middleX > window.innerWidth ||
      middleY < 0 || middleY > window.innerHeight || (container && (middleY < container.top || middleY > container.bottom))) return null;
    const expanded = frame.getBoundingClientRect();
    if (!expanded.width || !expanded.height) return null;
    const x = middleX - expanded.left - expanded.width/2;
    const y = middleY - expanded.top - expanded.height/2;
    return `translate3d(${x}px,${y}px,0) scale(${thumbnail.width/expanded.width},${thumbnail.height/expanded.height})`;
  }

  function stopFlight() {
    if (!flight) return;
    const {move,spin} = flight;
    flight = null;
    move.cancel();
    spin?.cancel();
  }

  function travel(steps: FlightStep[], onFinish: () => void) {
    const duration = steps[steps.length - 1].at;
    const options: KeyframeAnimationOptions = {duration,fill:"both"};
    const timing = (at: number) => ({offset:at/duration,easing:"ease-in-out"});
    const move = frame.animate(steps.map(({at,transform,opacity=1})=>({
      ...timing(at),transform,opacity,
    })),options);
    const spin = turn.animate(steps.map(({at,angle})=>({...timing(at),...turnFrame(angle)})),options);
    flight = {move,spin};
    move.finished.then(()=>{
      if (flight?.move !== move) return;
      stopFlight();
      onFinish();
    },()=>{});
  }

  function turnAngle() {
    const transform = getComputedStyle(turn).transform;
    const matrix = new DOMMatrixReadOnly(transform === "none" ? undefined : transform);
    return (Math.atan2(matrix.m31,matrix.m11)*180/Math.PI+360)%360;
  }

  function turnFrame(angle: number) {
    return {transform:`rotateY(${angle}deg)`};
  }

  function rotateFace(from: number, to: number, duration: number) {
    return turn.animate([turnFrame(from), turnFrame(to)], {
      duration, easing: 'cubic-bezier(.37,.09,.27,1)', fill: 'both',
    });
  }

  function stopFaceTurn() {
    faceTurn?.cancel();
    faceTurn = null;
  }

  function setBackImage(element: HTMLImageElement, url?: string | null, example?: string, thumb?: string) {
    const source = url === undefined ? cardBackUrl() : url;
    const display = source ?? example;
    element.removeAttribute('data-landscape-scan');
    if (thumb) element.style.setProperty('--photo-back-thumb', 'url("' + thumb + '")');
    else element.style.removeProperty('--photo-back-thumb');
    element.removeAttribute('data-back-ready');
    element.toggleAttribute('data-back-example', !source && Boolean(example));
    if (source && example && source !== example) element.dataset.exampleSrc = example;
    else delete element.dataset.exampleSrc;
    if (display) element.src = display;
    else element.removeAttribute('src');
  }

  function setLenticular(source?: HTMLImageElement) {
    drawLens = source && lensFrames ? prepareLenticular(lensCanvas, source, lensFrames) : undefined;
    lensIndex = 0;
    manualLensAt = 0;
    drawLens?.(0);
    surface.toggleAttribute('data-lenticular', Boolean(drawLens));
    return Boolean(drawLens);
  }

  function stepLenticular(delta: -1 | 1) {
    if (!drawLens || !lensFrames || photoFace !== 'front' || photoState !== 'ready' || closing) return;
    manualLensAt = pose.x;
    lensIndex = (lensIndex + delta + lensFrames.length) % lensFrames.length;
    drawLens(lensIndex);
    publishState();
  }

  function loadThumbPreview(thumbnail: HTMLElement | null) {
    const thumbImage = thumbnail?.querySelector<HTMLImageElement>("img.set-card-retained, img[data-photo-preview]")
      ?? (thumbnail?.classList.contains("image-ready") ? thumbnail.querySelector("img") : null);
    if (!thumbImage?.naturalWidth) return false;
    orientCardScan(preview, isLandscapeScan(thumbImage));
    preview.src = thumbImage.currentSrc || thumbImage.src;
    return true;
  }

  function restoreThumbnail() {
    origin?.classList.remove('is-photo-origin');
    originFade?.cancel();
    originFade = null;
  }

  function closeDialog() {
    const trigger = opener;
    if (trigger?.isConnected && dialog.dataset.photoInput === 'pointer') {
      clearPointerFocus?.();
      const focus = new AbortController();
      const clear = () => {
        delete trigger.dataset.photoReturned;
        focus.abort();
        clearPointerFocus = undefined;
      };
      trigger.dataset.photoReturned = 'true';
      clearPointerFocus = clear;
      trigger.addEventListener('blur', clear, {once: true, signal: focus.signal});
      window.addEventListener('keydown', clear, {once: true, signal: focus.signal});
    }
    restoreThumbnail();
    dialog.close();
    syncPageScroll();
  }

  function closePhoto() {
    if (!dialog.open || closing) return;
    if (!motionAllowed() || isScanReview() || dialog.dataset.view === 'prices') {
      closeDialog();
      return;
    }
    closing = true;
    window.clearTimeout(revealTimer);
    stopSensor();
    stopAnimation();
    const transform = getComputedStyle(frame).transform;
    const opacity = Number(getComputedStyle(frame).opacity);
    const tiltTransform = getComputedStyle(surface).transform;
    const angle = turnAngle();
    stopFlight();
    stopFaceTurn();
    resetCarousel();
    const destination = thumbnailTransform();
    const hasFront = photoState === "ready" || preview.hasAttribute("src") || loadThumbPreview(origin);
    const frontIsVisible = angle > 90 && angle < 270;
    const returnAngle = hasFront ? 180 : 0;
    const fade = hasFront && !frontIsVisible ? 75 : 0;
    const steps = fade ? [
      {at:0,transform,angle,opacity},
      {at:fade,transform,angle,opacity:0},
      {at:fade,transform,angle:returnAngle,opacity:0},
      {at:fade*2,transform,angle:returnAngle},
    ] : [{at:0,transform,angle:returnAngle,opacity}];
    const arrival = fade * 2 + 360;
    steps.push({at: arrival, transform: destination ?? 'scale(.87)', angle: returnAngle, opacity: destination ? 1 : 0});
    if (destination && origin) {
      const handoff = 74;
      originFade = origin.animate([{opacity: 0}, {opacity: 1}], {delay: arrival, duration: handoff, fill: 'both'});
      steps.push({at: arrival + handoff, transform: destination, angle: returnAngle, opacity: 0});
    }
    showFace(hasFront ? "front" : "back");
    dialog.style.setProperty("--photo-exit-delay",fade*2+"ms");
    dialog.dataset.photoTransition = "closing";
    pose = target = {x:0,y:0};
    paintPose();
    resetTilt?.cancel();
    resetTilt = surface.animate([{transform:tiltTransform},{transform:"none"}],{
      duration:260,easing:"ease-out",
    });
    travel(steps, closeDialog);
  }

  function paintPose() {
    const {x,y} = pose;
    const energy = Math.min(1,Math.hypot(x,y));
    surface.style.setProperty("--tilt-x", -y*23/(1+.24*x*x) + "deg");
    surface.style.setProperty("--tilt-y", x*27/(1+.24*y*y) + "deg");
    surface.style.setProperty("--roll", x*y*1.8 + "deg");
    surface.style.setProperty("--lift", -energy*7 + "px");
    surface.style.setProperty("--depth", energy*22 + "px");
    surface.style.setProperty("--light-x", 50 + x*42 + "%");
    surface.style.setProperty("--light-y", 50 + y*42 + "%");
    surface.style.setProperty("--foil-x", 50 - x*48 + "%");
    surface.style.setProperty("--foil-y", 50 + y*44 + "%");
    surface.style.setProperty("--shadow-x", -x*22 + "px");
    surface.style.setProperty("--shadow-y", 24 + energy*9 - y*10 + "px");
    surface.style.setProperty("--foil-opacity", String(.12 + energy*.60));
    surface.style.setProperty("--glare-opacity", String(.08 + energy*.31));
    if (!drawLens || !lensFrames || photoFace !== 'front' || photoState !== 'ready' || closing) return;
    if (manualLensAt !== undefined && Math.abs(x - manualLensAt) < .17) return;
    manualLensAt = undefined;
    const position = (clamp(x / .85) + 1) / 2 * (lensFrames.length - 1);
    drawLens(position);
    const index = Math.round(position);
    if (lensIndex !== index) {
      lensIndex = index;
      publishState();
    }
  }

  function stopAnimation() {
    window.cancelAnimationFrame(animation);
    animation = 0;
    previousFrame = null;
    velocity = {x:0,y:0};
  }

  function animate(timestamp: number) {
    const distance = Math.hypot(target.x-pose.x,target.y-pose.y);
    if (!canTilt() || (distance < .002 && Math.hypot(velocity.x,velocity.y) < .022)) {
      stopAnimation();
      pose = target;
      paintPose();
      return;
    }

    const seconds = previousFrame === null ? 1/60 : Math.min((timestamp-previousFrame)/1000,.034);
    previousFrame = timestamp;
    // Critical damping keeps the motion responsive without a rebound at the edges.
    const frequency = target.x || target.y ? followRate : Math.min(24, followRate - 8);
    const decay = Math.exp(-frequency*seconds);
    for (const axis of ["x","y"] as const) {
      const offset = pose[axis]-target[axis];
      const rate = velocity[axis]+frequency*offset;
      const next = target[axis]+(offset+rate*seconds)*decay;
      pose[axis] = clamp(next);
      velocity[axis] = next === pose[axis] ? (velocity[axis]-frequency*rate*seconds)*decay : 0;
    }
    paintPose();
    animation = window.requestAnimationFrame(animate);
  }

  function tilt(x: number, y: number, rate = 23) {
    if (!canTilt()) return;
    followRate = rate;
    target = {x:clamp(x),y:clamp(y)};
    if (!animation) animation = window.requestAnimationFrame(animate);
  }

  function fromPointer(event: PointerEvent) {
    const bounds = frame.getBoundingClientRect();
    tilt(2*(event.clientX-bounds.left)/bounds.width-1, 2*(event.clientY-bounds.top)/bounds.height-1);
  }

  listen(stage, "pointermove",(event)=>{
    const movingCard = gesture?.id === event.pointerId;
    if (movingCard && gesture) {
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (Math.hypot(dx, dy) > tapTolerance) ignoreClick = true;
      if (dragGallery(gesture, dx, dy)) return;
    }
    if (event.pointerType !== "touch" || movingCard && (!gallery || ignoreClick)) fromPointer(event);
  });
  listen(stage, "pointerleave",()=>{
    if (!gesture) tilt(sensorPose.x,sensorPose.y);
  });
  listen(frame, "pointerdown",(event)=>{
    if ((!gallery && !canTilt()) || flight || sliding || carousel.active || !event.isPrimary
      || event.button !== 0 || gesture || closing) return;
    gesture = {id:event.pointerId, x:event.clientX, y:event.clientY};
    ignoreClick = false;
    frame.setPointerCapture(event.pointerId);
    if (!gallery && event.pointerType !== "mouse") fromPointer(event);
  });
  function endDrag(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return;
    const drag = gesture;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (event.type !== "pointerup" || Math.hypot(dx,dy) > tapTolerance) ignoreClick = true;
    gesture = null;
    if (finishDrag(drag, dx, dy, event.type === 'pointerup')) return;
    if (event.pointerType !== "mouse") tilt(sensorPose.x,sensorPose.y);
    revealPhoto();
  }
  listen(frame, "pointerup",endDrag);
  listen(frame, "pointercancel",endDrag);
  listen(frame, "lostpointercapture",endDrag);
  listen(frame, "click",(event)=>{
    if (!event.detail || !ignoreClick) flipCard();
  });
  listen(frame, "keydown",(event)=>{
    if (isCard() && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (!event.repeat) flipCard();
      return;
    }
    const steps: Record<string, [number, number]> = {ArrowUp:[0,-.22],ArrowDown:[0,.22],ArrowLeft:[-.22,0],ArrowRight:[.22,0]};
    const step = steps[event.key];
    if (!canTilt() || !step || gallery && step[0]) return;
    event.preventDefault();
    tilt(target.x+step[0],target.y+step[1]);
  });

  function handleOrientation(event: DeviceOrientationEvent) {
    if (event.beta == null || event.gamma == null || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
    sensorReading = {angle, beta: event.beta, gamma: event.gamma};
    if (!canTilt() || gesture || backdropTouch) return;
    if (sensorCenter?.angle !== angle) {
      sensorCenter = sensorReading;
      sensorPose = {x: 0, y: 0};
      tilt(0, 0);
      return;
    }
    const radians = angle*Math.PI/180;
    const difference = (value: number, center: number) => ((value-center+540)%360)-180;
    const response = (delta: number) => {
      const amount = Math.abs(delta);
      // Suppress tiny sensor noise and taper the response at large tilts.
      return Math.tanh(delta * amount / ((amount + .22) * 8.5));
    };
    const x = difference(event.gamma,sensorCenter.gamma);
    const y = difference(event.beta,sensorCenter.beta);
    sensorPose = {
      x:response(x*Math.cos(radians)+y*Math.sin(radians)),
      y:response(y*Math.cos(radians)-x*Math.sin(radians)),
    };
    tilt(sensorPose.x, sensorPose.y, 32);
  }

  function stopSensor() {
    if (sensorListening) window.removeEventListener("deviceorientation",handleOrientation);
    sensorListening = false;
    sensorCenter = null;
    sensorReading = null;
    sensorPose = {x:0,y:0};
  }

  async function enableSensor(sequence: number) {
    const sensor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {requestPermission?: () => Promise<PermissionState>};
    if (!touchScreen.matches || !window.isSecureContext || !sensor || !motionAllowed()) return;
    if (permission === null && typeof sensor.requestPermission === "function") {
      try {
        permissionRequest ??= sensor.requestPermission();
        permission = await permissionRequest;
      } catch {
        permission = "denied";
      }
    }
    if (permission === "denied" || sequence !== openSequence || !motionAllowed() || closing || sensorListening) return;
    sensorListening = true;
    window.addEventListener("deviceorientation",handleOrientation);
  }

  listen(dialog, "pointerdown",(event)=>{
    dialog.dataset.photoInput = 'pointer';
    if (event.pointerType === "touch" && !event.isPrimary) {
      cancelBackdropTouch();
      ignoreBackdropClick = true;
      return;
    }
    if (!event.isPrimary) return;
    backdropTouch = null;
    ignoreBackdropClick = false;
    if (event.pointerType !== "touch" || closing || dialog.dataset.view === 'prices'
      || !(event.target instanceof Element) || frame.contains(event.target) || event.target.closest("button")) return;
    backdropTouch = {id:event.pointerId, x:event.clientX, y:event.clientY};
  });

  function trackBackdropTouch(event: PointerEvent) {
    if (backdropTouch?.id !== event.pointerId) return;
    const dx = event.clientX - backdropTouch.x;
    const dy = event.clientY - backdropTouch.y;
    const horizontal = Math.abs(dx);
    const vertical = Math.abs(dy);
    if (Math.hypot(horizontal,vertical) > tapTolerance) ignoreBackdropClick = true;
    if (event.type !== "pointerup") {
      dragGallery(backdropTouch, dx, dy);
      return;
    }
    const drag = backdropTouch;
    backdropTouch = null;
    if (!finishDrag(drag, dx, dy, true) && !isScanReview() && vertical >= dismissDistance && vertical > horizontal * 1.4) closePhoto();
  }

  function cancelBackdropTouch() {
    if (backdropTouch?.axis === 'horizontal' && carousel.active && !sliding && neighborDirection) {
      settleGallery(neighborDirection, false);
    }
    backdropTouch = null;
  }

  listen(dialog, "pointermove",trackBackdropTouch);
  listen(dialog, "pointerup",trackBackdropTouch);
  listen(dialog, "pointercancel",(event)=>{
    if (backdropTouch?.id !== event.pointerId) return;
    cancelBackdropTouch();
    ignoreBackdropClick = true;
  });
  listen(dialog, "keydown", event => {
    if (event.key === 'Tab' || event.key === 'Enter' || event.key === ' ' || event.key.startsWith('Arrow')) {
      dialog.dataset.photoInput = 'keyboard';
    }
    if (!gallery || dialog.dataset.view === 'prices'
      || event.target instanceof HTMLElement && event.target.closest('[role="tablist"]')
      || event.target instanceof HTMLSelectElement || event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    if (!event.repeat) navigate(event.key === 'ArrowLeft' ? -1 : 1);
  });
  dialog.addEventListener('wheel', event => {
    if (!gallery || dialog.dataset.view === 'prices' || event.ctrlKey || event.metaKey || event.target instanceof HTMLSelectElement
      || isScanReview() && Math.abs(event.deltaY) >= Math.abs(event.deltaX)) return;
    event.preventDefault();
    window.clearTimeout(navTimer);
    navTimer = window.setTimeout(resetWheel, 150);
    if (wheelConsumed) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const distance = delta * (event.deltaMode === 1 ? 28 : event.deltaMode === 2 ? stage.clientHeight : 1);
    wheelDistance = Math.sign(distance) === Math.sign(wheelDistance) ? wheelDistance + distance : distance;
    if (Math.abs(wheelDistance) < 80) return;
    wheelConsumed = true;
    navigate(wheelDistance > 0 ? 1 : -1);
  }, {passive: false, signal: listeners.signal});
  listen(dialog, "click",(event)=>{
    if (!isScanReview() && !ignoreBackdropClick && (event.target === dialog || event.target === stage)) closePhoto();
  });
  listen(form, "submit",(event)=>{
    event.preventDefault();
    closePhoto();
  });
  listen(dialog, "cancel",(event)=>{
    event.preventDefault();
    closePhoto();
  });
  listen(dialog, "close",()=>{
    if (dialog.open) return;
    ++openSequence;
    window.clearTimeout(revealTimer);
    stopFlight();
    stopFaceTurn();
    resetCarousel();
    restoreThumbnail();
    origin = null;
    opener = null;
    closing = false;
    delete dialog.dataset.photoTransition;
    dialog.style.removeProperty("--photo-exit-delay");
    preview.removeAttribute("src");
    image.removeAttribute("src");
    backImage.removeAttribute('src');
    lensFrames = undefined;
    setLenticular();
    label = "";
    labelLanguage = undefined;
    originalName = undefined;
    rarity = undefined;
    gallery = undefined;
    galleryPaging?.controller.abort();
    galleryPaging = undefined;
    scans.clear();
    window.clearTimeout(navTimer);
    resetWheel();
    resetTilt?.cancel();
    setPhotoState("idle");
    stopSensor();
    stopAnimation();
    gesture = null;
    ignoreClick = false;
    backdropTouch = null;
    ignoreBackdropClick = false;
    awaitingReveal = false;
    centerViewer();
  });
  reducedMotion.addEventListener("change",()=>{
    if (!dialog.open || !reducedMotion.matches) return;
    if (closing) {
      closeDialog();
      return;
    }
    stopFlight();
    stopFaceTurn();
    stopSensor();
    centerViewer();
    if (carousel.active) revealPhoto();
    else finishArrival();
  }, {signal: listeners.signal});

  function publishState() {
    const item = gallery?.items[gallery.index];
    const variant = gallery && galleryVariant(gallery);
    stage.dataset.photoPaper = String(isPaperVariant(variant));
    publish({label, labelLanguage, originalName, rarity, photoState, card: isCard(), face: photoFace,
      galleryItem: item,
      wish: item && wishForVariant(item, variant), printing: item?.printing, variants: item?.variants, defaultVariant: item?.defaultVariant, variant,
      lenticular: drawLens && lensFrames ? {index: lensIndex, length: lensFrames.length} : undefined,
      position: gallery ? {index: gallery.index, length: gallery.items.length, more: Boolean(gallery.loadMore)} : undefined });
  }

  function showFace(face: Face) {
    surface.dataset.photoFace = face;
    photoFace = face;
  }

  function trackFaceTurn(animation: Animation, onFinish?: () => void) {
    faceTurn = animation;
    animation.finished.then(()=>{
      if (faceTurn === animation) {
        stopFaceTurn();
        onFinish?.();
      }
    },()=>{});
  }

  function flipCard() {
    if (!dialog.open || !isCard() || flight || carousel.active || closing || photoState !== "ready"
      || isScanReview()) return;
    const face = photoFace === 'front' ? 'back' : 'front';
    const start = turnAngle();
    const end = face === 'front' ? 180 : start >= 180 ? 360 : 0;
    stopFaceTurn();
    stopAnimation();
    showFace(face);
    publishState();
    if (!reducedMotion.matches && start !== end) trackFaceTurn(rotateFace(start, end, 540));
  }

  function setPhotoState(state: PhotoState) {
    surface.dataset.photoState = state;
    photoState = state;
    if (state === 'failed') awaitingReveal = false;
    publishState();
  }

  function resetWheel() {
    wheelDistance = 0;
    wheelConsumed = false;
  }

  async function loadPhoto(photos: GalleryPhoto['photos'], sequence: number) {
    const current = () => dialog.open && sequence === openSequence && !closing;
    const index = gallery?.index;
    const item = index === undefined ? undefined : gallery?.items[index];
    if (item?.refreshMedia && galleryPaging) {
      const refresh = await item.refreshMedia(galleryPaging.controller.signal).catch(() => undefined);
      if (!current()) return;
      if (refresh) {
        Object.assign(item, refresh);
        photos = refresh.photos;
        if (index !== undefined) scans.forget(index);
        setBackImage(backImage, refresh.back, refresh.backExample, refresh.backThumb);
      }
    }
    const ready = index === undefined ? undefined : scans.get(index);
    const full = fullScanUrls(photos);
    const miniatures = photos.flatMap(({thumb}) => thumb ? [publicAsset(thumb)] : []);
    const urls = new Set([...(ready ? [ready.src] : []), ...full, ...miniatures]);
    for (const url of urls) {
      if (!current()) return;
      image.src = url;
      try {
        await image.decode();
      } catch {
        continue;
      }
      if (current()) {
        const landscape = isCard() && isLandscapeScan(image);
        orientCardScan(image, landscape);
        if (lensFrames) setLenticular(image);
        if (index !== undefined && full.includes(url)) scans.remember(index, {src: url, landscape});
        setPhotoState("ready");
        revealPhoto();
      }
      return;
    }
    if (current()) setPhotoState("failed");
  }

  function showScannedFace() {
    awaitingReveal = false;
    stopFaceTurn();
    stopAnimation();
    showFace('front');
    publishState();
    if (!reducedMotion.matches) {
      trackFaceTurn(rotateFace(0, 180, scanTurnDuration), () => {
        if (!carousel.active) centerViewer();
      });
    }
  }

  function revealPhoto() {
    window.clearTimeout(revealTimer);
    if (!dialog.open || closing || !isCard() || flight || carousel.active || gesture || !awaitingReveal || photoState !== 'ready') return;
    const wait = reducedMotion.matches ? 0 : revealAfter - performance.now();
    if (wait > 0) revealTimer = window.setTimeout(revealPhoto, wait);
    else showScannedFace();
  }

  function clearNeighbor() {
    delete neighbor.dataset.photoFace;
    delete neighbor.dataset.photoPaper;
    delete neighbor.dataset.lenticular;
    delete neighbor.dataset.photoLandscape;
    neighborImage.removeAttribute('src');
    neighborBack.removeAttribute('src');
  }

  function resetCarousel() {
    carousel.reset();
    neighborDirection = undefined;
    clearNeighbor();
    sliding = false;
    queuedDirection = undefined;
  }

  function centerViewer() {
    stopAnimation();
    sensorCenter = sensorReading;
    sensorPose = {x: 0, y: 0};
    target = {x: 0, y: 0};
    pose = {...target};
    paintPose();
  }

  function armCarousel(direction: CarouselDirection) {
    if (!gallery || neighborDirection === direction) return;
    if (!carousel.active) {
      stopAnimation();
      window.clearTimeout(revealTimer);
      startingTilt = {...pose};
    }
    neighborDirection = direction;
    clearNeighbor();
    const index = gallery.index + direction;
    const adjacent = gallery.items[index];
    if (adjacent) setBackImage(neighborBack, adjacent.back, adjacent.backExample, adjacent.backThumb);
    neighbor.toggleAttribute('data-photo-landscape', Boolean(adjacent?.lenticularFrames));
    carousel.start(direction, Boolean(adjacent));
    neighbor.dataset.photoPaper = String(isPaperVariant(galleryVariant(gallery, index)));
    const cached = scans.get(index);
    if (cached) {
      if (adjacent?.lenticularFrames) {
        const decoded = scans.decoded(index);
        const draw = decoded && prepareLenticular(neighborLens, decoded, adjacent.lenticularFrames);
        if (draw) {
          draw(0);
          neighbor.dataset.lenticular = '';
          neighbor.dataset.photoFace = 'front';
        }
        return;
      }
      orientCardScan(neighborImage, cached.landscape);
      neighborImage.src = cached.src;
      neighbor.dataset.photoFace = 'front';
    }
  }

  function dragGallery(drag: Drag, dx: number, dy: number) {
    if (!gallery || closing || flight || sliding) return false;
    const x = Math.abs(dx);
    const y = Math.abs(dy);
    if (!drag.axis && Math.max(x, y) > tapTolerance) {
      if (x > y * 1.15) drag.axis = 'horizontal';
      else if (y > x * 1.15) drag.axis = 'vertical';
    }
    if (drag.axis !== 'horizontal') return false;
    armCarousel(dx <= 0 ? 1 : -1);
    carousel.drag(x);
    return true;
  }

  function finishDrag(drag: Drag, dx: number, dy: number, released: boolean) {
    if (released) dragGallery(drag, dx, dy);
    if (drag.axis !== 'horizontal' || !carousel.active || sliding || neighborDirection === undefined) return false;
    settleGallery(neighborDirection, released && carousel.crossedThreshold(Math.abs(dx)));
    return true;
  }

  function finishArrival() {
    const queued = queuedDirection;
    queuedDirection = undefined;
    if (queued) navigate(queued);
    revealPhoto();
  }

  function prepareGalleryPage() {
    const active = gallery;
    const paging = galleryPaging;
    if (!active?.loadMore || !paging || closing || active.index < active.items.length - 3) return;
    paging.pending ??= active.loadMore(paging.controller.signal).then(page => {
      if (!dialog.open || closing || gallery !== active) return false;
      active.items = [...active.items, ...page.items];
      if (!page.more) active.loadMore = undefined;
      if (!carousel.active) scans.prepare(active);
      publishState();
      return Boolean(page.items.length);
    }, () => false).finally(() => { paging.pending = undefined; });
    return paging.pending;
  }

  function settleGallery(direction: CarouselDirection, commit: boolean) {
    if (!gallery) return;
    const index = gallery.index + direction;
    const next = commit ? gallery.items[index] : undefined;
    sliding = true;
    carousel.settle(Boolean(next), () => {
      sliding = false;
      neighborDirection = undefined;
      const featured = neighbor.dataset.photoFace === 'front' ? scans.get(index) : undefined;
      clearNeighbor();
      centerViewer();
      revealAfter = performance.now() + settlePause;
      if (next && gallery) {
        stopFaceTurn();
        gallery.index = index;
        label = next.label;
        labelLanguage = next.labelLanguage;
        originalName = next.originalName;
        rarity = next.rarity;
        origin?.classList.remove('is-photo-origin');
        origin = null;
        image.removeAttribute('src');
        clearScanTurn(image);
        clearScanTurn(lensCanvas);
        clearScanTurn(backImage);
        lensFrames = next.lenticularFrames;
        frame.toggleAttribute('data-photo-landscape', Boolean(lensFrames));
        const decoded = featured && lensFrames ? scans.decoded(index) : undefined;
        setLenticular(decoded);
        setBackImage(backImage, next.back, next.backExample, next.backThumb);
        if (featured && !lensFrames) {
          orientCardScan(preview, featured.landscape);
          preview.src = featured.src;
        } else preview.removeAttribute('src');
        showFace(featured ? 'front' : 'back');
        awaitingReveal = !featured;
        setPhotoState('loading');
        const sequence = ++openSequence;
        void loadPhoto(galleryImages(gallery), sequence);
        if (!sensorListening) void enableSensor(sequence);
        scans.prepare(gallery);
        void prepareGalleryPage();
      }
      finishArrival();
    });
  }

  function navigate(direction: CarouselDirection) {
    if (!dialog.open || !gallery || closing) return;
    if (sliding || carousel.active || flight) {
      queuedDirection = direction;
      return;
    }
    if (!gallery.items[gallery.index + direction]) {
      if (direction === 1) void prepareGalleryPage()?.then(added => { if (added) navigate(direction); });
      return;
    }
    armCarousel(direction);
    settleGallery(direction, true);
  }

  function selectVariant(id: string) {
    const item = gallery?.items[gallery.index];
    if (!gallery?.writeVariant || !item?.wish || closing || !dialog.open || carousel.active
      || galleryVariant(gallery)?.id === id || !item.variants?.some(variant => variant.id === id)) return;
    const previousPhotos = fullScanUrls(galleryImages(gallery));
    gallery.writeVariant(item.wish.key, id);
    const photos = galleryImages(gallery);
    if (JSON.stringify(previousPhotos) === JSON.stringify(fullScanUrls(photos))) {
      publishState();
      return;
    }
    stopFlight();
    stopFaceTurn();
    centerViewer();
    restoreThumbnail();
    origin = null;
    scans.forget(gallery.index);
    preview.removeAttribute('src');
    image.removeAttribute('src');
    revealAfter = performance.now() + settlePause;
    awaitingReveal = true;
    showFace('back');
    setPhotoState('loading');
    const sequence = ++openSequence;
    void loadPhoto(photos, sequence);
    if (!sensorListening) void enableSensor(sequence);
    finishArrival();
  }

  function open({photos, label: caption, labelLanguage: language, originalName: original, rarity: cardRarity,
    card, back, backExample, backThumb, thumbnail, input, gallery: requestGallery, review, showFlipControl, lenticularFrames}: PhotoRequest) {
    if (dialog.open) return;
    const sequence = ++openSequence;
    revealAfter = 0;
    dialog.classList.toggle("is-card",card);
    dialog.classList.toggle("is-scan-review", Boolean(review));
    dialog.dataset.photoInput = input;
    opener = thumbnail;
    label = caption;
    labelLanguage = language;
    originalName = original;
    rarity = cardRarity;
    gallery = requestGallery && {...requestGallery};
    galleryPaging = gallery ? {controller: new AbortController()} : undefined;
    const currentCard = gallery?.items[gallery.index];
    const chosenBack = currentCard?.back;
    if (card) setBackImage(backImage, chosenBack === undefined ? back : chosenBack,
      currentCard?.backExample ?? backExample, currentCard?.backThumb ?? backThumb);
    else backImage.removeAttribute('src');
    lensFrames = card && !review ? currentCard?.lenticularFrames ?? lenticularFrames : undefined;
    frame.toggleAttribute('data-photo-landscape', Boolean(lensFrames));
    const lensThumb = lensFrames ? thumbnail.querySelector<HTMLImageElement>('[data-lenticular-source]') ?? undefined : undefined;
    const hasLensPreview = setLenticular(lensThumb);
    const hasThumbPreview = card && !review && (hasLensPreview || loadThumbPreview(thumbnail));
    const startsFront = Boolean((gallery || showFlipControl) && (hasThumbPreview || review));
    centerViewer();
    awaitingReveal = card && !startsFront;
    if (card) showFace(startsFront ? 'front' : 'back');
    setPhotoState("loading");
    dialog.showModal();
    syncPageScroll();
    if (!review && motionAllowed()) {
      origin = thumbnail;
      const start = thumbnailTransform();
      if (start && origin) {
        origin.classList.add("is-photo-origin");
        const landing = startsFront ? 180 : hasThumbPreview ? 360 : 0;
        const turnTime = !startsFront && hasThumbPreview ? 210 : 0;
        const steps = [{at:0,transform:start,angle:hasThumbPreview ? 180 : landing}];
        if (turnTime) steps.push({at:turnTime,transform:start,angle:landing});
        steps.push({at:turnTime+390,transform:"none",angle:landing});
        travel(steps, () => {
          centerViewer();
          finishArrival();
        });
      }
    }
    if (card) void enableSensor(sequence);
    void loadPhoto(photos, sequence);
    if (gallery) scans.prepare(gallery);
    void prepareGalleryPage();
  }

  return {
    open,
    navigate,
    stepLenticular,
    selectVariant,
    flip: flipCard,
    close: closePhoto,
    dispose() {
      listeners.abort();
      ++openSequence;
      window.clearTimeout(revealTimer);
      window.clearTimeout(navTimer);
      stopFlight();
      stopFaceTurn();
      resetCarousel();
      scans.clear();
      galleryPaging?.controller.abort();
      resetTilt?.cancel();
      stopAnimation();
      stopSensor();
      restoreThumbnail();
      clearPointerFocus?.();
      if (dialog.open) dialog.close();
      syncPageScroll();
    },
  };
}
