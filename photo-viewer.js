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
  const hint = dialog.querySelector("#photo-hint");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const touchScreen = window.matchMedia("(any-pointer: coarse)");
  const clamp = (value) => Math.max(-1, Math.min(1, value));
  const canTilt = () => dialog.open && dialog.classList.contains("is-card") && !reducedMotion.matches;

  let pose = {x:0,y:0};
  let target = pose;
  let animation = 0;
  let dragId = null;
  let sensorPose = {x:0,y:0};
  let sensorCenter = null;
  let sensorTimer = 0;
  let sensorListening = false;
  let permission = null;
  let openSequence = 0;

  function paintPose() {
    const {x,y} = pose;
    const energy = Math.min(1,Math.hypot(x,y));
    surface.style.setProperty("--tilt-x", -y*15 + "deg");
    surface.style.setProperty("--tilt-y", x*17 + "deg");
    surface.style.setProperty("--light-x", 50 + x*39 + "%");
    surface.style.setProperty("--light-y", 50 + y*41 + "%");
    surface.style.setProperty("--shadow-x", -x*20 + "px");
    surface.style.setProperty("--shadow-y", 24 - y*12 + "px");
    surface.style.setProperty("--foil-opacity", .08 + energy*.26);
    surface.style.setProperty("--glare-opacity", .1 + energy*.52);
  }

  function animate() {
    const x = target.x-pose.x;
    const y = target.y-pose.y;
    if (!canTilt() || Math.max(Math.abs(x),Math.abs(y)) < .003) {
      animation = 0;
      pose = target;
      paintPose();
      return;
    }
    pose = {x:pose.x+x*.23, y:pose.y+y*.23};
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
    const x = difference(event.gamma,sensorCenter.gamma);
    const y = difference(event.beta,sensorCenter.beta);
    sensorPose = {
      x:clamp((x*Math.cos(radians)+y*Math.sin(radians))/22),
      y:clamp((y*Math.cos(radians)-x*Math.sin(radians))/22),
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
        permission = await sensor.requestPermission();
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
    stopSensor();
    window.cancelAnimationFrame(animation);
    animation = 0;
    dragId = null;
    pose = {x:0,y:0};
    target = pose;
    paintPose();
  });
  reducedMotion.addEventListener("change",()=>{
    if (!dialog.open || !reducedMotion.matches) return;
    stopSensor();
    hint.textContent = "";
    window.cancelAnimationFrame(animation);
    animation = 0;
    pose = target = {x:0,y:0};
    paintPose();
  });

  function open(src,label,isCard) {
    dialog.classList.toggle("is-card",isCard);
    frame.tabIndex = isCard ? 0 : -1;
    if (isCard) frame.setAttribute("aria-label","Нахил карти клавішами зі стрілками");
    else frame.removeAttribute("aria-label");
    caption.textContent = label.replace(/^(Зображення карти |Фото (лота )?Mercari [—–-] )/u,"");
    image.alt = label;
    image.src = src;
    hint.textContent = isCard && !reducedMotion.matches
      ? (touchScreen.matches ? "Проведи пальцем по карті" : "Рухай курсором над картою")
      : "";
    dialog.showModal();
    if (isCard) void enableSensor(++openSequence);
  }

  window.photoViewer = {open};
})();
