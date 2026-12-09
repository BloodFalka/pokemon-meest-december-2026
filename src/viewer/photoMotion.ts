import { publicAsset } from '../data/format';
import type { GalleryPhoto, PhotoGallery, PhotoRequest, ViewerState } from './models';

type Point = {id: number; x: number; y: number};
type Face = ViewerState['face'];
type PhotoState = ViewerState['photoState'];
type FlightStep = {at: number; transform: string; angle: number; opacity?: number};

interface ViewerElements {
  dialog: HTMLDialogElement;
  stage: HTMLDivElement;
  frame: HTMLDivElement;
  surface: HTMLDivElement;
  turn: HTMLDivElement;
  preview: HTMLImageElement;
  image: HTMLImageElement;
  form: HTMLFormElement;
}

export function connectPhotoMotion(
  {dialog, stage, frame, surface, turn, preview, image, form}: ViewerElements,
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
  const motionAllowed = () => dialog.open && isCard() && !reducedMotion.matches;
  const canTilt = () => motionAllowed() && !flight && !closing;

  let pose = {x:0,y:0};
  let target = pose;
  let velocity = {x:0,y:0};
  let previousFrame: number | null = null;
  let animation = 0;
  let gesture: Point | null = null;
  let ignoreClick = false;
  let backdropTouch: Point | null = null;
  let ignoreBackdropClick = false;
  let sensorPose = {x:0,y:0};
  let sensorCenter: {angle: number; beta: number; gamma: number} | null = null;
  let sensorTimer = 0;
  let sensorListening = false;
  let permission: PermissionState | null = null;
  let permissionRequest: Promise<PermissionState> | undefined;
  let openSequence = 0;
  let revealTimer = 0;
  let origin: HTMLElement | null = null;
  let flight: {move: Animation; spin: Animation} | null = null;
  let faceTurn: Animation | null = null;
  let resetTilt: Animation | null = null;
  let photoState: PhotoState = "idle";
  let photoFace: Face = "back";
  let label = "";
  let rarity: string | undefined;
  let closing = false;
  let gallery: PhotoGallery | undefined;
  let sliding = false;
  let queuedDirection: -1 | 1 | undefined;
  let navTimer = 0;
  let wheelDistance = 0;
  let wheelConsumed = false;
  const neighbors = new Map<string, HTMLImageElement>();

  function thumbnailTransform() {
    if (!origin?.isConnected) return null;
    const thumbnail = origin.getBoundingClientRect();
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

  function stopFaceTurn() {
    faceTurn?.cancel();
    faceTurn = null;
  }

  function loadThumbPreview(thumbnail: HTMLElement | null) {
    const thumbImage = thumbnail?.classList.contains("image-ready") && thumbnail.querySelector("img");
    if (!thumbImage) return false;
    preview.src = thumbImage.currentSrc || thumbImage.src;
    return true;
  }

  function closePhoto() {
    if (!dialog.open || closing) return;
    if (!motionAllowed()) {
      dialog.close();
      return;
    }
    closing = true;
    window.clearTimeout(revealTimer);
    stopSensor();
    stopAnimation();
    const transform = getComputedStyle(frame).transform;
    const tiltTransform = getComputedStyle(surface).transform;
    const angle = turnAngle();
    stopFlight();
    stopFaceTurn();
    const destination = thumbnailTransform();
    const hasFront = photoState === "ready" || preview.hasAttribute("src") || loadThumbPreview(origin);
    const frontIsVisible = angle > 90 && angle < 270;
    const returnAngle = hasFront ? 180 : 0;
    const fade = hasFront && !frontIsVisible ? 75 : 0;
    const steps = fade ? [
      {at:0,transform,angle},
      {at:fade,transform,angle,opacity:0},
      {at:fade,transform,angle:returnAngle,opacity:0},
      {at:fade*2,transform,angle:returnAngle},
    ] : [{at:0,transform,angle:returnAngle}];
    steps.push({at:fade*2+390,transform:destination ?? "scale(.87)",angle:returnAngle,opacity:destination ? 1 : 0});
    showFace(hasFront ? "front" : "back");
    dialog.style.setProperty("--photo-exit-delay",fade*2+"ms");
    dialog.dataset.photoTransition = "closing";
    pose = target = {x:0,y:0};
    paintPose();
    resetTilt?.cancel();
    resetTilt = surface.animate([{transform:tiltTransform},{transform:"none"}],{
      duration:260,easing:"ease-out",
    });
    travel(steps,()=>dialog.close());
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
    const frequency = target.x || target.y ? 23 : 15;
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

  function tilt(x: number, y: number) {
    if (!canTilt()) return;
    target = {x:clamp(x),y:clamp(y)};
    if (!animation) animation = window.requestAnimationFrame(animate);
  }

  function fromPointer(event: PointerEvent) {
    const bounds = frame.getBoundingClientRect();
    tilt(2*(event.clientX-bounds.left)/bounds.width-1, 2*(event.clientY-bounds.top)/bounds.height-1);
  }

  listen(stage, "pointermove",(event)=>{
    const movingCard = gesture?.id === event.pointerId;
    if (movingCard && gesture && Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y) > tapTolerance) ignoreClick = true;
    if (event.pointerType !== "touch" || movingCard) fromPointer(event);
  });
  listen(stage, "pointerleave",()=>{
    if (!gesture) tilt(sensorPose.x,sensorPose.y);
  });
  listen(frame, "pointerdown",(event)=>{
    if ((!canTilt() && !gallery) || !event.isPrimary || event.button !== 0 || gesture || closing) return;
    gesture = {id:event.pointerId, x:event.clientX, y:event.clientY};
    ignoreClick = false;
    frame.setPointerCapture(event.pointerId);
    if (event.pointerType !== "mouse") fromPointer(event);
  });
  function endDrag(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (event.type !== "pointerup" || Math.hypot(dx,dy) > tapTolerance) ignoreClick = true;
    gesture = null;
    if (event.type === "pointerup" && gallery && event.pointerType !== "mouse" && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy)*1.25) {
      navigate(dx < 0 ? 1 : -1);
    }
    if (event.pointerType !== "mouse") tilt(sensorPose.x,sensorPose.y);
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
    if (!canTilt() || event.beta == null || event.gamma == null || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
    if (sensorCenter?.angle !== angle) {
      sensorCenter = {angle, beta:event.beta, gamma:event.gamma};
      window.clearTimeout(sensorTimer);
      updateHint();
    }
    const radians = angle*Math.PI/180;
    const difference = (value: number, center: number) => ((value-center+540)%360)-180;
    const response = (delta: number) => clamp(Math.sign(delta)*Math.max(0,Math.abs(delta)-1.5)/24);
    const x = difference(event.gamma,sensorCenter.gamma);
    const y = difference(event.beta,sensorCenter.beta);
    sensorPose = {
      x:response(x*Math.cos(radians)+y*Math.sin(radians)),
      y:response(y*Math.cos(radians)-x*Math.sin(radians)),
    };
    if (!gesture) tilt(sensorPose.x,sensorPose.y);
  }

  function stopSensor() {
    if (sensorListening) window.removeEventListener("deviceorientation",handleOrientation);
    sensorListening = false;
    sensorCenter = null;
    sensorPose = {x:0,y:0};
    window.clearTimeout(sensorTimer);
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
    if (permission === "denied" || sequence !== openSequence || !motionAllowed() || closing) return;
    sensorListening = true;
    window.addEventListener("deviceorientation",handleOrientation);
    sensorTimer = window.setTimeout(()=>{
      if (!sensorCenter) stopSensor();
    },2500);
  }

  listen(dialog, "pointerdown",(event)=>{
    if (event.pointerType === "touch" && !event.isPrimary) {
      backdropTouch = null;
      ignoreBackdropClick = true;
      return;
    }
    if (!event.isPrimary) return;
    backdropTouch = null;
    ignoreBackdropClick = false;
    if (event.pointerType !== "touch" || closing || !(event.target instanceof Element) || frame.contains(event.target) || event.target.closest("button")) return;
    backdropTouch = {id:event.pointerId, x:event.clientX, y:event.clientY};
  });

  function trackBackdropTouch(event: PointerEvent) {
    if (backdropTouch?.id !== event.pointerId) return;
    const backdropX = backdropTouch.x;
    const horizontal = Math.abs(event.clientX-backdropX);
    const vertical = event.clientY-backdropTouch.y;
    if (Math.hypot(horizontal,vertical) > tapTolerance) ignoreBackdropClick = true;
    if (event.type !== "pointerup") return;
    backdropTouch = null;
    if (gallery && horizontal >= 48 && horizontal > vertical*1.25) navigate(event.clientX < backdropX ? 1 : -1);
    else if (vertical >= dismissDistance && vertical > horizontal*1.4) closePhoto();
  }

  listen(dialog, "pointermove",trackBackdropTouch);
  listen(dialog, "pointerup",trackBackdropTouch);
  listen(dialog, "pointercancel",(event)=>{
    if (backdropTouch?.id !== event.pointerId) return;
    backdropTouch = null;
    ignoreBackdropClick = true;
  });
  listen(dialog, "keydown", event => {
    if (!gallery || event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    if (!event.repeat) navigate(event.key === 'ArrowLeft' ? -1 : 1);
  });
  dialog.addEventListener('wheel', event => {
    if (!gallery || event.ctrlKey || event.metaKey) return;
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
    if (!ignoreBackdropClick && (event.target === dialog || event.target === stage)) closePhoto();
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
    origin?.classList.remove("is-photo-origin");
    origin = null;
    closing = false;
    delete dialog.dataset.photoTransition;
    dialog.style.removeProperty("--photo-exit-delay");
    preview.removeAttribute("src");
    image.removeAttribute("src");
    label = "";
    rarity = undefined;
    gallery = undefined;
    sliding = false;
    queuedDirection = undefined;
    neighbors.clear();
    delete stage.dataset.photoSlide;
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
    pose = {x:0,y:0};
    target = pose;
    paintPose();
  });
  reducedMotion.addEventListener("change",()=>{
    if (!dialog.open || !reducedMotion.matches) return;
    if (closing) {
      dialog.close();
      return;
    }
    stopFlight();
    stopFaceTurn();
    sliding = false;
    queuedDirection = undefined;
    delete stage.dataset.photoSlide;
    stopSensor();
    updateHint();
    stopAnimation();
    pose = target = {x:0,y:0};
    paintPose();
    if (isCard()) showFace(photoState === "ready" ? "front" : "back");
    updateHint();
  }, {signal: listeners.signal});

  function updateHint() {
    if (!isCard()) {
      publish({ label, photoState, hint: "", card: false, face: photoFace });
      return;
    }
    const touch = touchScreen.matches;
    const flip = photoState === "ready"
      ? (touch ? "Торкнися, щоб перевернути" : "Клацни, щоб перевернути")
      : "";
    const movement = gallery ? (touch ? "Гортай свайпом" : "Гортай стрілками або колесом") : reducedMotion.matches ? "" : touch
      ? (sensorCenter ? "Нахиляй телефон" : "Проведи пальцем для нахилу")
      : "Рухай курсором для нахилу";
    publish({ label, rarity, photoState, hint: [flip,movement].filter(Boolean).join(" · "), card: true, face: photoFace,
      position: gallery ? {index: gallery.index, length: gallery.items.length} : undefined });
  }

  function showFace(face: Face) {
    surface.dataset.photoFace = face;
    photoFace = face;
  }

  function turnToFace(face: Face) {
    const start = turnAngle();
    const end = face === "front" ? 180 : start >= 180 ? 360 : 0;
    stopFaceTurn();
    showFace(face);
    updateHint();
    if (reducedMotion.matches || start === end) return;
    const animation = turn.animate([turnFrame(start),turnFrame(end)],{
      duration:540,easing:"cubic-bezier(.37,.09,.27,1)",fill:"both",
    });
    faceTurn = animation;
    animation.finished.then(()=>{
      if (faceTurn === animation) stopFaceTurn();
    },()=>{});
  }

  function flipCard() {
    if (!dialog.open || !isCard() || flight || closing || photoState !== "ready") return;
    window.clearTimeout(revealTimer);
    turnToFace(photoFace === "front" ? "back" : "front");
  }

  function setPhotoState(state: PhotoState) {
    surface.dataset.photoState = state;
    photoState = state;
    updateHint();
  }

  function resetWheel() {
    wheelDistance = 0;
    wheelConsumed = false;
  }

  async function loadPhoto(photos: GalleryPhoto['photos'], sequence: number) {
    const current = () => dialog.open && sequence === openSequence && !closing;
    const urls = new Set(photos.flatMap(({url, thumb}) => thumb ? [url, thumb] : [url]));
    for (const url of urls) {
      if (!current()) return;
      image.src = publicAsset(url);
      try {
        await image.decode();
      } catch {
        continue;
      }
      if (current()) {
        setPhotoState("ready");
        revealPhoto(sequence);
      }
      return;
    }
    if (current()) setPhotoState("failed");
  }

  function revealPhoto(sequence: number) {
    if (!isCard() || flight || photoState !== "ready" || photoFace === "front") return;
    if (reducedMotion.matches) {
      showFace("front");
      updateHint();
    }
    else revealTimer = window.setTimeout(()=>{
      if (dialog.open && sequence === openSequence && !closing) turnToFace("front");
    },80);
  }

  function prepareNeighbors() {
    if (!gallery) return;
    const {items, index} = gallery;
    const nearby = [items[index - 1], items[index + 1]];
    const candidates = nearby.flatMap(item => item?.photos.slice(0, 2) ?? []);
    const urls = new Set(candidates.map(photo => publicAsset(photo.thumb ?? photo.url)));
    for (const url of neighbors.keys()) if (!urls.has(url)) neighbors.delete(url);
    for (const url of urls) {
      if (neighbors.has(url)) continue;
      const thumb = new Image();
      thumb.decoding = 'async';
      thumb.referrerPolicy = 'no-referrer';
      thumb.fetchPriority = 'low';
      thumb.src = url;
      neighbors.set(url, thumb);
    }
  }

  function navigate(direction: -1 | 1) {
    if (!dialog.open || !gallery || closing) return;
    if (sliding) {
      queuedDirection = direction;
      return;
    }
    const index = gallery.index + direction;
    const next = gallery.items[index];
    if (!next) return;
    const sequence = ++openSequence;
    window.clearTimeout(revealTimer);
    const angle = turnAngle();
    const transform = getComputedStyle(frame).transform;
    stopFlight();
    stopFaceTurn();
    stopAnimation();
    const featured = next.photos.map(photo => neighbors.get(publicAsset(photo.thumb ?? photo.url)))
      .find(thumb => thumb?.complete && thumb.naturalWidth);
    const finish = () => {
      sliding = false;
      delete stage.dataset.photoSlide;
      const queued = queuedDirection;
      queuedDirection = undefined;
      if (queued) {
        navigate(queued);
        if (sliding) return;
      }
      revealPhoto(sequence);
    };
    function swap() {
      if (!gallery) return;
      gallery.index = index;
      label = next.label;
      rarity = next.rarity;
      origin?.classList.remove('is-photo-origin');
      origin = null;
      image.removeAttribute('src');
      if (featured) preview.src = featured.src;
      else preview.removeAttribute('src');
      pose = target = {x: 0, y: 0};
      paintPose();
      showFace(featured ? 'front' : 'back');
      setPhotoState('loading');
      void loadPhoto(next.photos, sequence);
      if (!sensorListening) void enableSensor(sequence);
      prepareNeighbors();
      if (!motionAllowed()) { finish(); return; }
      const landing = featured ? 180 : 0;
      stage.dataset.photoSlide = direction > 0 ? 'next' : 'previous';
      travel([
        {at: 0, transform: `translate3d(${direction * 96}px,18px,0) rotateZ(${direction * 12}deg) scale(.83)`, angle: landing - direction * 66, opacity: .05},
        {at: 195, transform: `translate3d(${-direction * 8}px,-6px,0) rotateZ(${-direction * 2}deg) scale(1.025)`, angle: landing + direction * 9},
        {at: 345, transform: 'none', angle: landing},
      ], finish);
    }
    if (!motionAllowed()) { swap(); return; }
    sliding = true;
    travel([
      {at: 0, transform, angle},
      {at: 145, transform: `translate3d(${-direction * 89}px,-13px,0) rotateZ(${-direction * 10}deg) scale(.86)`, angle: angle + direction * 67, opacity: 0},
    ], swap);
  }

  function open({photos, label: caption, rarity: cardRarity, card, thumbnail, gallery: requestGallery}: PhotoRequest) {
    if (dialog.open) return;
    const sequence = ++openSequence;
    dialog.classList.toggle("is-card",card);
    label = caption;
    rarity = cardRarity;
    gallery = requestGallery && {...requestGallery};
    const hasThumbPreview = card && !reducedMotion.matches && loadThumbPreview(thumbnail);
    if (card) showFace("back");
    setPhotoState("loading");
    dialog.showModal();
    syncPageScroll();
    if (motionAllowed()) {
      origin = thumbnail;
      const start = thumbnailTransform();
      if (start && origin) {
        origin.classList.add("is-photo-origin");
        const back = hasThumbPreview ? 360 : 0;
        const turnTime = hasThumbPreview ? 210 : 0;
        const steps = [{at:0,transform:start,angle:hasThumbPreview ? 180 : back}];
        if (turnTime) steps.push({at:turnTime,transform:start,angle:back});
        steps.push({at:turnTime+390,transform:"none",angle:back});
        travel(steps,()=>revealPhoto(sequence));
      }
    }
    if (card) void enableSensor(sequence);
    void loadPhoto(photos, sequence);
    prepareNeighbors();
  }

  return {
    open,
    navigate,
    dispose() {
      listeners.abort();
      ++openSequence;
      window.clearTimeout(revealTimer);
      window.clearTimeout(navTimer);
      stopFlight();
      stopFaceTurn();
      resetTilt?.cancel();
      stopAnimation();
      stopSensor();
      origin?.classList.remove("is-photo-origin");
      if (dialog.open) dialog.close();
      syncPageScroll();
    },
  };
}
