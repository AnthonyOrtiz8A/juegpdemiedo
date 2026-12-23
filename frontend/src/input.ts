import {options} from "./preferences";
import {socket, net} from "./network";
import { $, canvas, isTouch, shell } from "./dom";
import { unlockAudio } from "./audio";
import { selectCamera, setCameraZoom } from "./hud";
import { SECURITY_CAMERAS } from "../../shared/map";
import { playing, state } from "./state";
import { itemOrder, ownedItems, type Item } from "./inventory";

export interface InputActions {
  selectItem(item: Item): void;
  useItem(item?: Item): void;
  toggleTablet(): void;
  closeTablet(): void;
  interact(): void;
  signal(): void;
  healSelf(): void;
  giveMedkit(): void;
  vault(): void;
  scare(): void;
  monsterDash(): void;
  monsterJam(): void;
  setPaused(next: boolean): void;
}

const gameKeys = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight", "Space", "KeyC", "ControlLeft", "ControlRight", "KeyE", "KeyH", "KeyG", "KeyF", "KeyQ", "KeyR", "KeyT", "Tab"]);

export function releasePointerLock(): void {
  try {
    const result = document.exitPointerLock?.() as unknown;
    if (result && typeof (result as Promise<void>).catch === "function") void (result as Promise<void>).catch(() => undefined);
  } catch {
    // El navegador puede rechazar la salida si la pestaña no está activa.
  }
}

function resetJoystick(): void {
  state.joy.active = false;
  state.joy.x = 0;
  state.joy.y = 0;
  state.joyPointer = -1;
  $("#joystick-knob").style.transform = "translate(0, 0)";
}

export function resetInput(): void {
  state.keys.clear();
  state.crouchHeld = false;
  state.sprintHeld = false;
  state.lookPointer = -1;
  resetJoystick();
  $("#crouch-button").classList.remove("selected");
  $("#sprint-button").classList.remove("selected");
}

export function initInput(actions: InputActions): void {
  const closeCamera = () => {
    actions.closeTablet();
    if (!isTouch && !state.me?.caught && !document.pointerLockElement) void canvas.requestPointerLock?.()?.catch(()=>{});
  };
  const joystick = $("#joystick");
  const knob = $("#joystick-knob");
  const crouchButton = $<HTMLButtonElement>("#crouch-button");
  const sprintButton = $<HTMLButtonElement>("#sprint-button");

  const updateJoystick = (clientX: number, clientY: number): void => {
    const bounds = joystick.getBoundingClientRect();
    const dx = clientX - (bounds.left + bounds.width / 2);
    const dy = clientY - (bounds.top + bounds.height / 2);
    const limit = bounds.width * 0.36;
    const length = Math.hypot(dx, dy);
    const scale = length > limit ? limit / length : 1;
    state.joy.x = (dx * scale) / limit;
    state.joy.y = (dy * scale) / limit;
    knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
  };

  window.addEventListener("keydown", (event) => {
    if (state.room?.introMs) {
      if (event.code==="Space" && !event.repeat) {
        event.preventDefault();
        document.getElementById("skip-intro")?.click();
      }
      return;
    }
    if ($("#journal").hasAttribute("open") || !state.connected || $<HTMLDialogElement>("#options").open || document.activeElement instanceof HTMLInputElement) return;
    if (state.me?.caught && state.room?.phase==="playing" && !state.tabletOpen && !state.paused) {
      if(event.code==="ArrowLeft") $("#watch-prev").click();
      if(event.code==="ArrowRight") $("#watch-next").click();
    }
    if (event.code === "Escape" && state.room?.phase === "playing") {
      event.preventDefault();
      if (state.tabletOpen) actions.closeTablet();
      else actions.setPaused(!state.paused);
      return;
    }
    if (state.paused || state.room?.phase !== "playing") return;
    if (state.tabletOpen) {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const slot = Number(event.code.replace(/^(Digit|Numpad)/,"")) - 1;
      if (event.code==="Tab" || gameKeys.has(event.code) || SECURITY_CAMERAS[slot] || event.code==="KeyZ") event.preventDefault();
      if (event.repeat) return;
      if (event.code==="Tab") closeCamera();
      else if (event.code==="ArrowRight") selectCamera(state.tabletCam+1);
      else if (event.code==="ArrowLeft") selectCamera(state.tabletCam-1);
      else if (event.code==="KeyZ") setCameraZoom(!state.zoom);
      else if (SECURITY_CAMERAS[slot]) selectCamera(slot);
      return;
    }
    if (state.me?.role === "survivor" && /^(Digit|Numpad)[1-4]$/.test(event.code)
        && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      const item = ownedItems(state.me)[Number(event.code.slice(-1)) - 1];
      if (item && !event.repeat) actions.selectItem(item);
      return;
    }
    if (!gameKeys.has(event.code)) return;
    event.preventDefault();
    if (event.code === "Tab") {
      if (!event.repeat) state.me?.caught ? actions.toggleTablet() : actions.useItem("tablet");
      return;
    }
    state.keys.add(event.code);
    if (event.repeat) return;
    if (event.code === "KeyT") actions.signal();
    if (event.code === "KeyG") actions.giveMedkit();
    if (event.code === "KeyH") actions.healSelf();
    if (event.code === "KeyF") {
      if(state.me?.role==="monster") net.rage();
      else actions.useItem("flashlight");
    }
    if (event.code === "KeyE") actions.interact();
    if (event.code === "KeyQ") {
      if (state.me?.role === "monster") actions.scare();
      else actions.useItem("flare");
    }
    if (event.code === "KeyR" && !event.ctrlKey && !event.metaKey) {
      if (state.me?.role === "monster") actions.monsterJam();
      else actions.useItem();
    }
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") actions.monsterDash();
    if (event.code === "Space") actions.vault();
  });
  window.addEventListener("keyup", (event) => state.keys.delete(event.code));
  window.addEventListener("blur", resetInput);
  window.addEventListener("pointerdown", unlockAudio, { once: false });
  shell.addEventListener("contextmenu", (event) => event.preventDefault());

  shell.addEventListener("wheel", (event) => {
    const me = state.me;
    if (!playing() || !me || me.role !== "survivor" || me.caught || !event.deltaY ||
        state.tabletOpen || event.ctrlKey || $<HTMLDialogElement>("#options").open) return;
    event.preventDefault();
    const list = ownedItems(me);
    const next = (list.indexOf(state.selectedItem) + Math.sign(event.deltaY) + list.length) % list.length;
    actions.selectItem(list[next]);
  }, { passive: false });
  canvas.addEventListener("click", () => {
    if (playing() && !state.tabletOpen && !state.me?.caught && !isTouch && document.pointerLockElement !== canvas) void canvas.requestPointerLock?.();
  });
  document.addEventListener("pointerlockchange", () => {
    $("#lock-hint").hidden = state.paused || isTouch || document.pointerLockElement === canvas || state.room?.phase !== "playing";
  });
  document.addEventListener("mousemove", (event) => {
    if (state.room?.duel || $<HTMLDialogElement>("#options").open || state.tabletOpen || state.paused || document.pointerLockElement !== canvas || state.room?.phase !== "playing") return;
    if (Math.abs(event.movementX) > 250 || Math.abs(event.movementY) > 250) return;
    state.yaw -= event.movementX * 0.0022 * options.sensitivity;
    state.pitch = Math.max(-1.2, Math.min(1.2, state.pitch - event.movementY * 0.0022 * options.sensitivity));
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (state.room?.introMs || state.paused || state.room?.phase !== "playing" || state.lookPointer !== -1) return;
    if (!isTouch && document.pointerLockElement === canvas && event.button === 0) {
      actions.useItem();
      return;
    }
    if (!isTouch && (event.pointerType !== "mouse" || document.pointerLockElement === canvas)) return;
    canvas.setPointerCapture(event.pointerId);
    state.lookPointer = event.pointerId;
    state.lookX = event.clientX;
    state.lookY = event.clientY;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (state.lookPointer !== event.pointerId || document.pointerLockElement === canvas) return;
    const sensitivity = options.sensitivity * (isTouch ? 0.005 : 0.0034);
    state.yaw -= (event.clientX - state.lookX) * sensitivity;
    state.pitch = Math.max(-1.1, Math.min(1.1, state.pitch - (event.clientY - state.lookY) * sensitivity * 0.72));
    state.lookX = event.clientX;
    state.lookY = event.clientY;
  });
  const endLook = (event: PointerEvent): void => {
    if (state.lookPointer === event.pointerId) state.lookPointer = -1;
  };
  canvas.addEventListener("pointerup", endLook);
  canvas.addEventListener("pointercancel", endLook);

  joystick.addEventListener("pointerdown", (event) => {
    if (state.paused || state.joyPointer !== -1) return;
    joystick.setPointerCapture(event.pointerId);
    state.joyPointer = event.pointerId;
    state.joy.active = true;
    updateJoystick(event.clientX, event.clientY);
  });
  joystick.addEventListener("pointermove", (event) => {
    if (state.joyPointer === event.pointerId) updateJoystick(event.clientX, event.clientY);
  });
  joystick.addEventListener("pointerup", resetJoystick);
  joystick.addEventListener("pointercancel", resetJoystick);
  joystick.addEventListener("lostpointercapture", resetJoystick);

  sprintButton.addEventListener("pointerdown", (event) => {
    if (state.paused || sprintButton.disabled) return;
    if (state.me?.role === "monster") {
      actions.monsterDash();
      return;
    }
    sprintButton.setPointerCapture(event.pointerId);
    state.sprintHeld = true;
    sprintButton.classList.add("selected");
  });
  const endSprint = (): void => {
    state.sprintHeld = false;
    sprintButton.classList.remove("selected");
  };
  sprintButton.addEventListener("pointerup", endSprint);
  sprintButton.addEventListener("pointercancel", endSprint);
  sprintButton.addEventListener("lostpointercapture", endSprint);

  crouchButton.addEventListener("pointerdown", (event) => {
    if (state.paused) return;
    crouchButton.setPointerCapture(event.pointerId);
    state.crouchHeld = true;
    crouchButton.classList.add("selected");
  });
  const endCrouch = (): void => {
    state.crouchHeld = false;
    crouchButton.classList.remove("selected");
  };
  crouchButton.addEventListener("pointerup", endCrouch);
  crouchButton.addEventListener("pointercancel", endCrouch);
  crouchButton.addEventListener("lostpointercapture", endCrouch);

  for (const id of itemOrder) {
    $("#slot-" + id).addEventListener("click", () => actions.selectItem(id));
  }
  $("#use-button").addEventListener("click", () => actions.useItem());
  $("#give-button").addEventListener("click", actions.giveMedkit);
  $("#leave-button").addEventListener("click", () => { socket.disconnect(); location.reload(); });
  $("#close-camera").addEventListener("click", closeCamera);
  $("#prev-camera").addEventListener("click", () => selectCamera(state.tabletCam-1));
  $("#next-camera").addEventListener("click", () => selectCamera(state.tabletCam+1));
  $("#camera-zoom").addEventListener("click", () => setCameraZoom(!state.zoom));
  $("#camera-list").querySelectorAll("button").forEach((button,i)=>{
    button.addEventListener("click", () => selectCamera(i));
  });
  const feed = $("#camera-feed");
  let drag: {id:number; x:number; y:number} | null = null;
  feed.addEventListener("pointerdown",e=>{
    if (!e.isPrimary) return;
    feed.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  feed.addEventListener("pointermove",e=>{
    if (!drag || drag.id!==e.pointerId || !state.tabletOpen) return;
    const speed = options.sensitivity * (state.zoom ? .85 : 1.5) / Math.max(280,feed.clientHeight);
    const pitch = SECURITY_CAMERAS[state.tabletCam].pitch;
    state.pan = Math.max(-1.15,Math.min(1.15,state.pan-(e.clientX-drag.x)*speed));
    state.tilt = Math.max(-1.26-pitch,Math.min(.04-pitch,state.tilt-(e.clientY-drag.y)*speed));
    drag.x=e.clientX;
    drag.y=e.clientY;
  });
  feed.addEventListener("lostpointercapture",()=>{drag=null;});
  $("#pause-button").addEventListener("click", () => actions.setPaused(!state.paused));
  $("#resume-button").addEventListener("click", () => {
    actions.setPaused(false);
    if (!isTouch && state.room?.phase === "playing") void canvas.requestPointerLock?.();
  });
  $("#signal-button").addEventListener("click", actions.signal);
  $("#interact-button").addEventListener("click", actions.interact);
  $("#vault-button").addEventListener("click", actions.vault);
  $("#rage-button").addEventListener("click",()=>net.rage());
  $("#watch-cam").addEventListener("click",actions.toggleTablet);
  for(const dir of [-1,1]) $(dir<0?"#watch-prev":"#watch-next").onclick=()=>{
    const list=state.room?.players.filter(p=>p.role==="survivor" && !p.caught)??[];
    const index=list.findIndex(p=>p.id===state.watchId);
    state.watchId=list[(index+dir+list.length)%list.length]?.id??"";
  };
  $("#jam-button").addEventListener("click", actions.monsterJam);
  $("#scare-button").addEventListener("click", actions.scare);

  if (isTouch) {
    $("#mobile-controls").hidden = false;
    $("#desktop-controls").hidden = true;
  }
}
