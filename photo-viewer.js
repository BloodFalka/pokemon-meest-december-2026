"use strict";

(() => {
  const dialogs = [...document.querySelectorAll("dialog")];
  const root = document.documentElement;
  const hasStableGutter = CSS.supports("scrollbar-gutter","stable");
  let scrollPosition = null;

  function lockPageScroll() {
    const modalOpen = dialogs.some((dialog) => dialog.open);
    if (modalOpen && !scrollPosition) {
      scrollPosition = {x:window.scrollX, y:window.scrollY};
      root.style.setProperty("--modal-top", -scrollPosition.y + "px");
      if (!hasStableGutter) root.style.setProperty("--modal-gutter", window.innerWidth-root.clientWidth + "px");
      root.classList.add("modal-open");
    } else if (!modalOpen && scrollPosition) {
      root.classList.remove("modal-open");
      root.style.removeProperty("--modal-top");
      root.style.removeProperty("--modal-gutter");
      window.scrollTo({left:scrollPosition.x, top:scrollPosition.y, behavior:"instant"});
      scrollPosition = null;
    }
  }

  const modalObserver = new MutationObserver(lockPageScroll);
  for (const dialog of dialogs) modalObserver.observe(dialog, {attributeFilter:["open"]});

  const dialog = document.querySelector("#photo-dialog");
  const stage = dialog.querySelector(".photo-stage");
  const frame = dialog.querySelector(".photo-frame");
  const surface = dialog.querySelector(".photo-surface");
  const turn = dialog.querySelector(".photo-turn");
  const preview = dialog.querySelector(".photo-preview");
  const image = dialog.querySelector("#large-photo");
  const caption = dialog.querySelector("#photo-caption");
  const photoStatus = dialog.querySelector("#photo-status");
  const hint = dialog.querySelector("#photo-hint");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const touchScreen = window.matchMedia("(any-pointer: coarse)");
  const tapTolerance = 9;
  const dismissDistance = 72;
  const clamp = (value) => Math.max(-1, Math.min(1, value));
  const isCard = () => dialog.classList.contains("is-card");
  const motionAllowed = () => dialog.open && isCard() && !reducedMotion.matches;
  const canTilt = () => motionAllowed() && !flight && !closing;

  let pose = {x:0,y:0};
  let target = pose;
  let velocity = {x:0,y:0};
  let previousFrame = null;
  let animation = 0;
  let gesture = null;
  let ignoreClick = false;
  let backdropTouch = null;
  let ignoreBackdropClick = false;
  let sensorPose = {x:0,y:0};
  let sensorCenter = null;
  let sensorTimer = 0;
  let sensorListening = false;
  let permission = null;
  let permissionRequest;
  let openSequence = 0;
  let revealTimer = 0;
  let origin = null;
  let flight = null;
  let faceTurn = null;
  let closing = false;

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

  function travel(steps,onFinish) {
    const duration = steps.at(-1).at;
    const options = {duration,fill:"both"};
    const timing = (at) => ({offset:at/duration,easing:"ease-in-out"});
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

  function turnFrame(angle) {
    return {transform:`rotateY(${angle}deg)`};
  }

  function stopFaceTurn() {
    faceTurn?.cancel();
    faceTurn = null;
  }

  function loadThumbPreview(thumbnail) {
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
    const hasFront = surface.dataset.photoState === "ready" || preview.hasAttribute("src") || loadThumbPreview(origin);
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
    surface.animate([{transform:tiltTransform},{transform:"none"}],{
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
    surface.style.setProperty("--foil-opacity", .12 + energy*.60);
    surface.style.setProperty("--glare-opacity", .08 + energy*.31);
  }

  function stopAnimation() {
    window.cancelAnimationFrame(animation);
    animation = 0;
    previousFrame = null;
    velocity = {x:0,y:0};
  }

  function animate(timestamp) {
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
    for (const axis of ["x","y"]) {
      const offset = pose[axis]-target[axis];
      const rate = velocity[axis]+frequency*offset;
      const next = target[axis]+(offset+rate*seconds)*decay;
      pose[axis] = clamp(next);
      velocity[axis] = next === pose[axis] ? (velocity[axis]-frequency*rate*seconds)*decay : 0;
    }
    paintPose();
    animation = window.requestAnimationFrame(animate);
  }

  function tilt(x,y) {
    if (!canTilt()) return;
    target = {x:clamp(x),y:clamp(y)};
    if (!animation) animation = window.requestAnimationFrame(animate);
  }

  function fromPointer(event) {
    const bounds = frame.getBoundingClientRect();
    tilt(2*(event.clientX-bounds.left)/bounds.width-1, 2*(event.clientY-bounds.top)/bounds.height-1);
  }

  stage.addEventListener("pointermove",(event)=>{
    const movingCard = event.pointerId === gesture?.id;
    if (movingCard && Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y) > tapTolerance) ignoreClick = true;
    if (event.pointerType !== "touch" || movingCard) fromPointer(event);
  });
  stage.addEventListener("pointerleave",()=>{
    if (!gesture) tilt(sensorPose.x,sensorPose.y);
  });
  frame.addEventListener("pointerdown",(event)=>{
    if (!canTilt() || !event.isPrimary || event.button !== 0 || gesture) return;
    gesture = {id:event.pointerId, x:event.clientX, y:event.clientY};
    ignoreClick = false;
    frame.setPointerCapture(event.pointerId);
    if (event.pointerType !== "mouse") fromPointer(event);
  });
  function endDrag(event) {
    if (gesture?.id !== event.pointerId) return;
    if (event.type !== "pointerup" || Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y) > tapTolerance) ignoreClick = true;
    gesture = null;
    if (event.pointerType !== "mouse") tilt(sensorPose.x,sensorPose.y);
  }
  frame.addEventListener("pointerup",endDrag);
  frame.addEventListener("pointercancel",endDrag);
  frame.addEventListener("lostpointercapture",endDrag);
  frame.addEventListener("click",(event)=>{
    if (!event.detail || !ignoreClick) flipCard();
  });
  frame.addEventListener("keydown",(event)=>{
    if (isCard() && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (!event.repeat) flipCard();
      return;
    }
    const steps = {ArrowUp:[0,-.22],ArrowDown:[0,.22],ArrowLeft:[-.22,0],ArrowRight:[.22,0]};
    const step = steps[event.key];
    if (!canTilt() || !step) return;
    event.preventDefault();
    tilt(target.x+step[0],target.y+step[1]);
  });

  function handleOrientation(event) {
    if (!canTilt() || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
    if (sensorCenter?.angle !== angle) {
      sensorCenter = {angle, beta:event.beta, gamma:event.gamma};
      window.clearTimeout(sensorTimer);
      updateHint();
    }
    const radians = angle*Math.PI/180;
    const difference = (value,center) => ((value-center+540)%360)-180;
    const response = (delta) => clamp(Math.sign(delta)*Math.max(0,Math.abs(delta)-1.5)/24);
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

  async function enableSensor(sequence) {
    const sensor = window.DeviceOrientationEvent;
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

  dialog.addEventListener("pointerdown",(event)=>{
    if (event.pointerType === "touch" && !event.isPrimary) {
      backdropTouch = null;
      ignoreBackdropClick = true;
      return;
    }
    if (!event.isPrimary) return;
    backdropTouch = null;
    ignoreBackdropClick = false;
    if (event.pointerType !== "touch" || closing || frame.contains(event.target) || event.target.closest("button")) return;
    backdropTouch = {id:event.pointerId, x:event.clientX, y:event.clientY};
  });

  function trackBackdropTouch(event) {
    if (event.pointerId !== backdropTouch?.id) return;
    const horizontal = Math.abs(event.clientX-backdropTouch.x);
    const vertical = event.clientY-backdropTouch.y;
    if (Math.hypot(horizontal,vertical) > tapTolerance) ignoreBackdropClick = true;
    if (event.type !== "pointerup") return;
    backdropTouch = null;
    if (vertical >= dismissDistance && vertical > horizontal*1.4) closePhoto();
  }

  dialog.addEventListener("pointermove",trackBackdropTouch);
  dialog.addEventListener("pointerup",trackBackdropTouch);
  dialog.addEventListener("pointercancel",(event)=>{
    if (event.pointerId !== backdropTouch?.id) return;
    backdropTouch = null;
    ignoreBackdropClick = true;
  });
  dialog.addEventListener("click",(event)=>{
    if (!ignoreBackdropClick && (event.target === dialog || event.target === stage)) closePhoto();
  });
  dialog.querySelector("form").addEventListener("submit",(event)=>{
    event.preventDefault();
    closePhoto();
  });
  dialog.addEventListener("cancel",(event)=>{
    event.preventDefault();
    closePhoto();
  });
  dialog.addEventListener("close",()=>{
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
    image.alt = "";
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
    stopSensor();
    updateHint();
    stopAnimation();
    pose = target = {x:0,y:0};
    paintPose();
    if (isCard()) showFace(surface.dataset.photoState === "ready" ? "front" : "back");
  });

  function updateHint() {
    if (!isCard()) {
      hint.textContent = "";
      return;
    }
    const touch = touchScreen.matches;
    const flip = surface.dataset.photoState === "ready"
      ? (touch ? "Торкнися, щоб перевернути" : "Клацни, щоб перевернути")
      : "";
    const movement = reducedMotion.matches ? "" : touch
      ? (sensorCenter ? "Нахиляй телефон" : "Проведи пальцем для нахилу")
      : "Рухай курсором для нахилу";
    hint.textContent = [flip,movement].filter(Boolean).join(" · ");
  }

  function showFace(face) {
    surface.dataset.photoFace = face;
    frame.setAttribute("aria-pressed",String(face === "back"));
    image.setAttribute("aria-hidden",String(face === "back"));
  }

  function turnToFace(face) {
    const start = turnAngle();
    const end = face === "front" ? 180 : start >= 180 ? 360 : 0;
    stopFaceTurn();
    showFace(face);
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
    if (!dialog.open || !isCard() || flight || closing || surface.dataset.photoState !== "ready") return;
    window.clearTimeout(revealTimer);
    turnToFace(surface.dataset.photoFace === "front" ? "back" : "front");
  }

  function setPhotoState(state) {
    surface.dataset.photoState = state;
    const loading = state === "loading";
    stage.setAttribute("aria-busy",String(loading));
    photoStatus.classList.toggle("visually-hidden",loading && isCard());
    photoStatus.textContent = loading ? "Завантажую фото…"
      : state === "failed" ? "Не вдалося завантажити фото." : "";
    if (isCard()) frame.setAttribute("aria-disabled",String(state !== "ready"));
    updateHint();
  }

  async function loadPhoto(src,sequence) {
    image.src = src;
    try {
      await image.decode();
    } catch {
      if (dialog.open && sequence === openSequence && !closing) setPhotoState("failed");
      return;
    }
    if (!dialog.open || sequence !== openSequence || closing) return;
    setPhotoState("ready");
    revealPhoto(sequence);
  }

  function revealPhoto(sequence) {
    if (!isCard() || flight || surface.dataset.photoState !== "ready") return;
    if (reducedMotion.matches) showFace("front");
    else revealTimer = window.setTimeout(()=>{
      if (dialog.open && sequence === openSequence && !closing) turnToFace("front");
    },80);
  }

  function open(src,label,card,thumbnail) {
    if (dialog.open) return;
    const sequence = ++openSequence;
    dialog.classList.toggle("is-card",card);
    frame.tabIndex = card ? 0 : -1;
    const hasThumbPreview = card && !reducedMotion.matches && loadThumbPreview(thumbnail);
    if (card) {
      frame.setAttribute("role","button");
      frame.setAttribute("aria-label","Перевернути карту");
      frame.setAttribute("aria-describedby","photo-hint");
      showFace("back");
    } else {
      frame.removeAttribute("role");
      frame.removeAttribute("aria-label");
      frame.removeAttribute("aria-describedby");
      frame.removeAttribute("aria-pressed");
      frame.removeAttribute("aria-disabled");
      image.removeAttribute("aria-hidden");
    }
    caption.textContent = label.replace(/^(Зображення карти |Фото (лота )?Mercari [—–-] )/u,"");
    image.alt = label;
    setPhotoState("loading");
    dialog.showModal();
    lockPageScroll();
    if (motionAllowed()) {
      origin = thumbnail;
      const start = thumbnailTransform();
      if (start) {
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
    void loadPhoto(src,sequence);
  }

  window.photoViewer = {open};
})();
