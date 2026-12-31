import {initPad} from "./gamepad";
import {options} from "./preferences";
import {socket, net} from "./network";
import { $, canvas, isTouch, shell } from "./dom";
import { unlockAudio } from "./audio";
import { selectCamera, setCameraZoom } from "./hud";
import { SECURITY_CAMERAS } from "../../shared/map";
import { playing, state } from "./state";
import { rubPaddles, rubbing } from "./aed";
import { itemOrder, ownedItems, type Item } from "./inventory";

export interface InputActions {
  selectItem(item: Item): void;
  useItem(item?: Item): void;
  toggleTablet(): void;
  closeTablet(): void;
  interact(): void;
  aimTouch(x:number,y:number):boolean;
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

// El segundo dedo no siempre genera un clic mientras se arrastra el joystick.
export function bindAction(button: HTMLElement, action: () => void): void {
  button.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch" || button.matches(":disabled")) return;
    event.preventDefault();
    action();
  });
  button.addEventListener("click", event => {
    // Conserva ratón, teclado y activación accesible sin repetir el toque.
    if (event.detail && (("pointerType" in event && event.pointerType === "touch") ||
        (isTouch && !("pointerType" in event)))) return;
    action();
  });
}

function setTouchMode(mode: typeof state.touchMode): void {
  state.touchMode = mode;
  for (const id of ["sprint", "crouch"]) {
    const button = $("#"+id+"-button");
    button.classList.toggle("selected", mode === id);
    if (state.me?.role === "survivor") button.setAttribute("aria-pressed", String(mode === id));
    else button.removeAttribute("aria-pressed");
  }
}

export function stopSprint(): void {
  if (state.touchMode === "sprint") setTouchMode("walk");
}

function resetJoystick(): void {
  stopSprint();
  state.joy.active = false;
  state.joy.x = 0;
  state.joy.y = 0;
  state.joyPointer = -1;
  $("#joystick-knob").style.transform = "translate(0, 0)";
}

let wheelInput: string | number | undefined;
function releaseWheel(input = wheelInput): void {
  if (wheelInput === undefined || input !== wheelInput) return;
  wheelInput = undefined;
  if (socket.connected) socket.emit("drain:release");
}

export function resetInput(): void {
  releaseWheel();
  state.keys.clear();
  setTouchMode("walk");
  state.lookPointer = -1;
  resetJoystick();
}

export function initInput(actions: InputActions): void {
  const interact = (input: string | number) => {
    const target = state.currentTarget;
    if (target?.reachable && target.job?.target.startsWith("wheel-")) {
      if (wheelInput !== undefined) return;
      wheelInput = input;
    }
    actions.interact();
  };
  initPad({...actions,interact:()=>interact("Pad")},()=>releaseWheel("Pad"));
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
    if ($("#protocol").hasAttribute("open") || $("#pack").hasAttribute("open") || $("#journal").hasAttribute("open") || !state.connected || $<HTMLDialogElement>("#options").open || document.activeElement instanceof HTMLInputElement) return;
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
    if (state.me?.role === "survivor" && /^(Digit|Numpad)[1-6]$/.test(event.code)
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
    if (event.code === "KeyE") interact(event.code);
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
  window.addEventListener("keyup", event => {
    state.keys.delete(event.code);
    releaseWheel(event.code);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseWheel(); });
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
    if(rubbing() && (event.buttons&1)){rubPaddles(event.movementX);return;}
    if (Math.abs(event.movementX) > 250 || Math.abs(event.movementY) > 250) return;
    state.yaw -= event.movementX * 0.0022 * options.sensitivity;
    state.pitch = Math.max(-1.2, Math.min(1.2, state.pitch - event.movementY * 0.0022 * options.sensitivity));
  });

  let tap:{x:number;y:number;target:string}|undefined;
  canvas.addEventListener("pointerdown", (event) => {
    if (state.room?.introMs || state.paused || (state.room?.phase !== "playing" && !shell.classList.contains("reviewing")) || state.lookPointer !== -1) return;
    if (!isTouch && document.pointerLockElement === canvas && event.button === 0) {
      if(rubbing())return;
      const target=state.currentTarget;
      if(target?.reachable && (target.id==="aed-drop" || target.job?.kind==="aed" ||
          target.job?.kind==="revive" || target.id.startsWith("body:"))){
        actions.interact();
        return;
      }
      actions.useItem();
      return;
    }
    if (!isTouch && (event.pointerType !== "mouse" || document.pointerLockElement === canvas)) return;
    canvas.setPointerCapture(event.pointerId);
    state.lookPointer = event.pointerId;
    tap=undefined;
    if(!rubbing() && (isTouch && event.pointerType!=="mouse" || !isTouch && event.button===0) &&
       actions.aimTouch(event.clientX,event.clientY) && state.currentTarget &&
       (isTouch || state.currentTarget.id.startsWith("aed") || state.currentTarget.job?.kind==="revive" || state.currentTarget.id.startsWith("body:"))){
      if(state.currentTarget.job?.target.startsWith("wheel-"))interact(event.pointerId);
      else tap={x:event.clientX,y:event.clientY,target:state.currentTarget.id};
    }
    state.lookX = event.clientX;
    state.lookY = event.clientY;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (state.lookPointer !== event.pointerId || document.pointerLockElement === canvas) return;
    if(rubPaddles(event.clientX-state.lookX)){
      tap=undefined;
      state.lookX=event.clientX;
      state.lookY=event.clientY;
      return;
    }
    if(tap && Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>10)tap=undefined;
    const sensitivity = options.sensitivity * (isTouch ? 0.005 : 0.0034);
    state.yaw -= (event.clientX - state.lookX) * sensitivity;
    state.pitch = Math.max(-1.1, Math.min(1.1, state.pitch - (event.clientY - state.lookY) * sensitivity * 0.72));
    state.lookX = event.clientX;
    state.lookY = event.clientY;
  });
  const endLook = (event: PointerEvent): void => {
    releaseWheel(event.pointerId);
    if(state.lookPointer!==event.pointerId)return;
    state.lookPointer=-1;
    const start=tap;
    tap=undefined;
    if(start && event.type==="pointerup" &&
       Math.hypot(event.clientX-start.x,event.clientY-start.y)<=10 &&
       actions.aimTouch(event.clientX,event.clientY) && state.currentTarget?.id===start.target){
      if(state.currentTarget?.action==="Q")actions.scare();
      else actions.interact();
    }
  };
  canvas.addEventListener("pointerup", endLook);
  canvas.addEventListener("pointercancel", endLook);
  canvas.addEventListener("lostpointercapture",endLook);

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
  const endJoystick = (event: PointerEvent) => {
    if (event.pointerId === state.joyPointer) resetJoystick();
  };
  joystick.addEventListener("pointerup", endJoystick);
  joystick.addEventListener("pointercancel", endJoystick);
  joystick.addEventListener("lostpointercapture", endJoystick);

  bindAction(sprintButton, () => {
    if (!playing() || sprintButton.disabled) return;
    if (state.me?.role === "monster") return actions.monsterDash();
    setTouchMode(state.touchMode === "sprint" ? "walk" : "sprint");
  });
  bindAction(crouchButton, () => {
    if (!playing() || crouchButton.disabled || state.me?.role !== "survivor") return;
    setTouchMode(state.touchMode === "crouch" ? "walk" : "crouch");
  });

  for (const id of itemOrder) {
    bindAction($("#slot-" + id), () => actions.selectItem(id));
  }
  bindAction($("#use-button"), () => actions.useItem());
  bindAction($("#give-button"), actions.giveMedkit);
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
  bindAction($("#signal-button"), actions.signal);
  const hand = $<HTMLButtonElement>("#interact-button");
  hand.addEventListener("pointerdown", event => {
    if (hand.disabled || event.button !== 0) return;
    event.preventDefault();
    hand.setPointerCapture(event.pointerId);
    interact(event.pointerId);
  });
  const endHold = (event: PointerEvent) => releaseWheel(event.pointerId);
  hand.addEventListener("pointerup", endHold);
  hand.addEventListener("pointercancel", endHold);
  hand.addEventListener("lostpointercapture", endHold);
  hand.addEventListener("keydown", event => {
    if (event.code !== "Space" && event.code !== "Enter") return;
    event.stopPropagation();
    event.preventDefault();
    if (!event.repeat) interact(event.code);
  });
  hand.addEventListener("click", event => {
    if (!event.detail) { interact("click"); releaseWheel("click"); }
  });
  bindAction($("#vault-button"), actions.vault);
  bindAction($("#rage-button"), ()=>net.rage());
  $("#watch-cam").addEventListener("click",actions.toggleTablet);
  for(const dir of [-1,1]) $(dir<0?"#watch-prev":"#watch-next").onclick=()=>{
    const list=state.room?.players.filter(p=>p.role==="survivor" && !p.caught)??[];
    const index=list.findIndex(p=>p.id===state.watchId);
    state.watchId=list[(index+dir+list.length)%list.length]?.id??"";
  };
  bindAction($("#jam-button"), actions.monsterJam);
  bindAction($("#scare-button"), actions.scare);

  if (isTouch) {
    $("#mobile-controls").hidden = false;
    $("#desktop-controls").hidden = true;
  }
}
