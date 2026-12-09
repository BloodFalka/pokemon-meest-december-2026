"use strict";

(() => {
  const dialogs = [...document.querySelectorAll("dialog")];
  const root = document.documentElement;
  let scrollPosition = null;

  function lockPageScroll() {
    const modalOpen = dialogs.some((dialog) => dialog.open);
    if (modalOpen && !scrollPosition) {
      scrollPosition = {x:window.scrollX, y:window.scrollY};
      root.style.setProperty("--modal-top", -scrollPosition.y + "px");
      root.style.setProperty("--modal-gutter", window.innerWidth-root.clientWidth + "px");
      root.classList.add("modal-open");
    } else if (!modalOpen && scrollPosition) {
      root.classList.remove("modal-open");
      root.style.removeProperty("--modal-top");
      root.style.removeProperty("--modal-gutter");
      window.scrollTo(scrollPosition.x, scrollPosition.y);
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

  function travel(from,to,angles,duration,onFinish) {
    const options = {duration,easing:"cubic-bezier(.28,.12,.24,1)",fill:"forwards"};
    const move = frame.animate([from,to],options);
    const spin = angles && turn.animate(angles.map(degrees=>({transform:`rotateY(${degrees}deg)`})),options);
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

  function closePhoto() {
    if (!dialog.open || closing) return;
    if (!motionAllowed()) {
      dialog.close();
      return;
    }
    closing = true;
    dialog.dataset.photoTransition = "closing";
    window.clearTimeout(revealTimer);
    stopSensor();
    stopAnimation();
    const transform = getComputedStyle(frame).transform;
    const tiltTransform = getComputedStyle(surface).transform;
    const angle = turnAngle();
    stopFlight();
    const destination = thumbnailTransform();
    const thumbFace = origin?.classList.contains("image-ready")
      ? (angle > 150 && angle < 210 ? 540 : 180)
      : Math.round(angle/360)*360;
    pose = target = {x:0,y:0};
    paintPose();
    surface.animate([{transform:tiltTransform},{transform:"none"}],{
      duration:260,easing:"ease-out",
    });
    travel({transform,opacity:1},destination ? {transform:destination,opacity:1}
      : {transform:"scale(.87)",opacity:0},destination ? [angle,thumbFace] : null,410,()=>dialog.close());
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

  dialog.addEventListener("click",(event)=>{
    if (event.target === dialog || event.target === stage) closePhoto();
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
    origin?.classList.remove("is-photo-origin");
    origin = null;
    closing = false;
    delete dialog.dataset.photoTransition;
    preview.removeAttribute("src");
    image.removeAttribute("src");
    image.alt = "";
    setPhotoState("idle");
    stopSensor();
    stopAnimation();
    gesture = null;
    ignoreClick = false;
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
    stopSensor();
    updateHint();
    stopAnimation();
    pose = target = {x:0,y:0};
    paintPose();
    if (isCard() && surface.dataset.photoState === "ready") showFace("front");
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

  function flipCard() {
    if (!dialog.open || !isCard() || flight || closing || surface.dataset.photoState !== "ready") return;
    window.clearTimeout(revealTimer);
    showFace(surface.dataset.photoFace === "front" ? "back" : "front");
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
    if (!isCard()) return;
    if (reducedMotion.matches) showFace("front");
    else if (!flight) revealTimer = window.setTimeout(()=>{
      if (dialog.open && sequence === openSequence && !closing) showFace("front");
    },100);
  }

  function open(src,label,card,thumbnail) {
    if (dialog.open) return;
    const sequence = ++openSequence;
    dialog.classList.toggle("is-card",card);
    frame.tabIndex = card ? 0 : -1;
    if (card) {
      frame.setAttribute("role","button");
      frame.setAttribute("aria-label","Задник карти");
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
        const thumbImage = origin.classList.contains("image-ready") && origin.querySelector("img");
        if (thumbImage) preview.src = thumbImage.currentSrc || thumbImage.src;
        origin.classList.add("is-photo-origin");
        travel({transform:start},{transform:"none"},thumbImage ? [180,360] : null,490,()=>{
          if (surface.dataset.photoState === "ready") showFace("front");
        });
      }
    }
    if (card) void enableSensor(sequence);
    void loadPhoto(src,sequence);
  }

  window.photoViewer = {open};
})();
