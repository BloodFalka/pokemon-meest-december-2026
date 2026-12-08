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
      root.classList.add("modal-open");
    } else if (!modalOpen && scrollPosition) {
      root.classList.remove("modal-open");
      root.style.removeProperty("--modal-top");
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
  const image = dialog.querySelector("#large-photo");
  const caption = dialog.querySelector("#photo-caption");
  const photoStatus = dialog.querySelector("#photo-status");
  const hint = dialog.querySelector("#photo-hint");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const touchScreen = window.matchMedia("(any-pointer: coarse)");
  const clamp = (value) => Math.max(-1, Math.min(1, value));
  const canTilt = () => dialog.open && dialog.classList.contains("is-card") && !reducedMotion.matches;

  let pose = {x:0,y:0};
  let target = pose;
  let velocity = {x:0,y:0};
  let previousFrame = null;
  let animation = 0;
  let dragId = null;
  let sensorPose = {x:0,y:0};
  let sensorCenter = null;
  let sensorTimer = 0;
  let sensorListening = false;
  let permission = null;
  let permissionRequest;
  let openSequence = 0;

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
    if (event.pointerType !== "touch" || event.pointerId === dragId) fromPointer(event);
  });
  stage.addEventListener("pointerleave",()=>{
    if (dragId === null) tilt(sensorPose.x,sensorPose.y);
  });
  frame.addEventListener("pointerdown",(event)=>{
    if (!canTilt() || event.pointerType === "mouse" || dragId !== null) return;
    dragId = event.pointerId;
    frame.setPointerCapture(dragId);
    fromPointer(event);
  });
  function endDrag(event) {
    if (dragId !== event.pointerId) return;
    dragId = null;
    tilt(sensorPose.x,sensorPose.y);
  }
  frame.addEventListener("pointerup",endDrag);
  frame.addEventListener("pointercancel",endDrag);
  frame.addEventListener("lostpointercapture",endDrag);
  frame.addEventListener("keydown",(event)=>{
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
      hint.textContent = "Нахиляй телефон або проведи пальцем по карті";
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
    if (dragId === null) tilt(sensorPose.x,sensorPose.y);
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
    if (!touchScreen.matches || !window.isSecureContext || !sensor || !canTilt()) return;
    if (permission === null && typeof sensor.requestPermission === "function") {
      try {
        permissionRequest ??= sensor.requestPermission();
        permission = await permissionRequest;
      } catch {
        permission = "denied";
      }
    }
    if (permission === "denied" || sequence !== openSequence || !canTilt()) return;
    sensorListening = true;
    window.addEventListener("deviceorientation",handleOrientation);
    sensorTimer = window.setTimeout(()=>{
      if (!sensorCenter) stopSensor();
    },2500);
  }

  dialog.addEventListener("click",(event)=>{
    if (event.target === dialog || event.target === stage) dialog.close();
  });
  dialog.addEventListener("close",()=>{
    if (dialog.open) return;
    ++openSequence;
    image.removeAttribute("src");
    image.alt = "";
    setPhotoState("idle");
    stopSensor();
    stopAnimation();
    dragId = null;
    pose = {x:0,y:0};
    target = pose;
    paintPose();
  });
  reducedMotion.addEventListener("change",()=>{
    if (!dialog.open || !reducedMotion.matches) return;
    stopSensor();
    hint.textContent = "";
    stopAnimation();
    pose = target = {x:0,y:0};
    paintPose();
  });

  function setPhotoState(state) {
    surface.dataset.photoState = state;
    const loading = state === "loading";
    const isCard = dialog.classList.contains("is-card");
    stage.setAttribute("aria-busy",String(loading));
    photoStatus.classList.toggle("visually-hidden",loading && isCard);
    photoStatus.textContent = loading ? "Завантажую фото…"
      : state === "failed" ? "Не вдалося завантажити фото." : "";
  }

  async function loadPhoto(src,sequence) {
    image.src = src;
    try {
      await image.decode();
    } catch {
      if (dialog.open && sequence === openSequence) setPhotoState("failed");
      return;
    }
    if (dialog.open && sequence === openSequence) setPhotoState("ready");
  }

  function open(src,label,isCard) {
    const sequence = ++openSequence;
    dialog.classList.toggle("is-card",isCard);
    frame.tabIndex = isCard ? 0 : -1;
    if (isCard) frame.setAttribute("aria-label","Нахил карти клавішами зі стрілками");
    else frame.removeAttribute("aria-label");
    caption.textContent = label.replace(/^(Зображення карти |Фото (лота )?Mercari [—–-] )/u,"");
    image.alt = label;
    setPhotoState("loading");
    hint.textContent = isCard && !reducedMotion.matches
      ? (touchScreen.matches ? "Проведи пальцем по карті" : "Рухай курсором над картою")
      : "";
    dialog.showModal();
    if (isCard) void enableSensor(sequence);
    void loadPhoto(src,sequence);
  }

  window.photoViewer = {open};
})();
