import {pollPad} from "./gamepad";
import {pad} from "./padAxes";
import { Box3, Raycaster, Vector2, Vector3 } from "three";
import { REVIEW_CODE } from "../../shared/room";
import { reviewTools, type TestPose } from "./reviewTools";
import type { ActionResult } from "./network";
import { startReview } from "./review";
import { GATE_HITS } from "../../shared/intro";
import { syncDuel, renderDuel } from "./duel";
import { syncIntro, renderIntro } from "./intro";
import { follow, pulse } from "./animation";
import { impact } from "./actionMotion";
import { createMeter } from "./meter";
import {options} from "./preferences";
import { syncShift, peek, shiftAction, showJournal } from "./shift";
import {AutoResolution} from "./autoResolution";
import {showFinale,finaleActive} from "./finale";
import type {GameEndEvent} from "./network";
import { openProtocol } from "./protocol";
import { stations, colors, radioRequirement, stationHeight } from "../../shared/expansion";
import { syncAed } from "./aed";
import { AED, AED_REACH, AED_STROKES, nearAed, isBody, stationAt, ADRENALINE, nearStand, drawersFor, TIPPABLE, CARTS, cartAt, doorKey, pickupHeight, roomName, PANEL, powered, DOORS, floorY, collisionLayout, OBSTACLES, SECURITY_CAMERAS, SCARE_RANGE, LAB_GATE, SPEED, distanceToBoxCenter, findVault, hasLineOfSight, inLight, nearestHideSpot, resolveMove, wrapAngle } from "../../shared/map";
import type { Difficulty, Obstacle, TurnReport } from "../../shared/map";
import { syncFightAudio, soundStep, injurySound, breathe, heartbeat, spatialSound, playEffect, unlockAudio } from "./audio";
import { $, canvas, isTouch, shell } from "./dom";
import { ownedItems, type Item } from "./inventory";
import * as hud from "./hud";
import { releasePointerLock, resetInput, stopSprint } from "./input";
import { net, socket, socketId } from "./network";
import { getScene } from "./runtime";
import { isCrouching, playing, state } from "./state";
import type { InteractionTarget } from "./state";
import type { GamePhase, PickupKind, PlayerView, RoomView } from "./types";

const obstacleLabels: Record<string, string> = { bed: "cama", gurney: "camilla", cart: "carrito", cabinet: "armario", bench: "banco" };
let layout = OBSTACLES;
let lastClosed = "-";
const OUTLINE_RANGE = 5;
const REACH = { pickup: 1.9, hide: 1.6, vault: 1.3, player: 2.4, scare: SCARE_RANGE };

export function closeTablet(): void {
  if (!state.tabletOpen) return;
  state.tabletOpen = false;
  hud.setTabletOverlay(false);
  hud.setCameraZoom(false);
  if (state.me && state.room?.phase === "playing") {
    getScene().setPlayers(state.room.players,state.me.id);
  }
}

export function toggleTablet(): void {
  const me = state.me;
  if (!playing() || state.vault || me?.carriedBy || !me || me.role !== "survivor" || (!me.hasTablet && !me.caught) || me.activity) return;
  unlockAudio();
  if (state.tabletOpen) {
    closeTablet();
    return;
  }
  if (!me.caught && me.battery <= 0) {
    hud.showToast("Sin batería para la tableta.");
    return;
  }
  resetInput();
  if (document.pointerLockElement === canvas) releasePointerLock();
  state.tabletOpen = true;
  playEffect("tablet");
  if (state.room) getScene().setPlayers(state.room.players,me.id,true);
  hud.setTabletOverlay(true);
  hud.selectCamera(state.tabletCam);
}

export function setPaused(next: boolean): void {
  if (next && state.room?.introMs) return;
  if (state.paused === next) return;
  state.paused = next;
  if (next){meter(performance.now(),false);syncShift();}
  if (state.room?.practice && state.phase==="playing") socket.emit("practice:pause",next);
  hud.setPauseOverlay(next);
  if (next) {
    resetInput();
    closeTablet();
    if(state.room?.review)reviewTools(state.room,layout,(pose,route)=>{
      socket.emit("review:move",{pose,route},(result:ActionResult)=>{
        if(!result.ok){$("#pause-note").textContent=result.message??"No se pudo viajar.";return;}
        if(route){
          $<HTMLSelectElement>("#route-choice").value=route;
          state.flashlightOn=true;
          state.selectedItem="flashlight";
          state.lastHudKey="";
        }
        state.pitch=pose.pitch;
        setPaused(false);
      });
    },backToReview);
    if(state.room?.review)for(const kind of ["slam","sweep"]){
      $("#test-"+kind).onclick=()=>socket.emit("review:finish",kind,(r:ActionResult)=>{
        if(r.ok)setPaused(false);
        else $("#pause-note").textContent=r.message??"No disponible.";
      });
    }
    if (document.pointerLockElement === canvas) releasePointerLock();
  }
}

export function resetToSetup(): void {
  leaveReview();
  const scene = getScene();
  $("#flash-blind").hidden=true;
  $("#watch").hidden=$("#activity").hidden=true;
  shell.classList.remove("watching");
  syncIntro(0,scene);
  syncDuel(undefined,false);
  syncFightAudio();
  state.room = null;
  syncShift();
  state.me = undefined;
  state.phase = "lobby";
  state.simReady = false;
  state.vault = null;
  state.flashlightOn = true;
  closeTablet();
  setPaused(false);
  resetInput();
  scene.setFlashlight(false);
  scene.setMonsterTarget(0, 0, 0, false, false, false);
  scene.setPlayers([], "");
  scene.setPickups([]);
  $("#setup-screen").hidden = false;
  $("#lobby-panel").hidden = true;
  $<HTMLSelectElement>("#monster-player").value = "";
  $("#game-hud").hidden = true;
  $("#end-screen").hidden = true;
  $("#room-chip").hidden = true;
  shell.classList.remove("is-injured", "is-hidden", "is-stunned");
  $<HTMLButtonElement>("#solo").disabled = !state.connected;
  $<HTMLButtonElement>("#create-room").disabled = !state.connected;
  hud.updateJoinButton();
  releasePointerLock();
}

export function enterPhase(next: GamePhase): void {
  if(next!=="playing"){
    $("#watch").hidden=$("#activity").hidden=true;
    shell.classList.remove("watching");
  }
  const previous = state.phase;
  state.phase = next;
  if (next === "playing" && previous !== "playing") {
    state.simReady = false;
    $<HTMLSelectElement>("#route-choice").value="main";
    state.tabletCam = 0;
    state.watchId="";
    state.vault = null;
    state.flashlightOn = true;
    state.paused = false;
    hud.setPauseOverlay(false);
    closeTablet();
    resetInput();
    state.pitch = 0;
    state.selectedItem = "flashlight";
    $("#end-screen").hidden = true;
    state.signal = undefined;
    state.signalReady = 0;
    $("#team-signal").hidden = true;
    state.nextBeat = state.sound.until = 0;
    hideMotion = null;
    state.lastHudKey = "";
  }
  if (next === "lobby" && previous !== "lobby") {
    state.simReady = false;
    state.vault = null;
    state.flashlightOn = true;
    closeTablet();
    setPaused(false);
    resetInput();
    $("#end-screen").hidden = true;
    getScene().setFlashlight(false);
    getScene().setPlayers([], "");
    getScene().setPickups([]);
    getScene().resetEffects();
    getScene().setRole("survivor");
    getScene().setMonsterTarget(0, 0, 0, false, false, false);
    shell.classList.remove("is-injured", "is-hidden", "is-stunned");
    releasePointerLock();
  }
}

// Dos etapas suavizan las muestras a 20 Hz sin retrasar el giro de la cabeza.
const carriedTarget = {x:0,z:0};
let hideMotion: { start: number; x: number; z: number; eye: number } | null = null;
export function renderRoom(next: RoomView): void {
  leaveReview();
  if(next.phase==="playing" && !next.extra?.core?.operator && next.rageIn>0 && !state.room?.rageIn && state.room?.phase==="playing"){
    const hunter=next.players.find(p=>p.role==="monster");
    if(hunter?.x!=null && hunter.z!=null && hunter.id!==socketId())spatialSound(hunter.x,hunter.z,"rage");
    else playEffect("rage");
  }
  const previousDuel=state.room?.duel;
  const leavingIntro = !!state.room?.introMs && !next.introMs;
  const radioEnded = !!state.room?.radioMs && !next.radioMs;
  const previous = state.me;
  const scene = getScene();
  state.room = next;
  const signature = next.mode+next.closed.join(",")+"|"+next.blocked.join(",");
  if (signature !== lastClosed) {
    layout = collisionLayout(next.closed,next.blocked,!!next.extra);
    scene.syncDoors(next.closed);
    lastClosed = signature;
  }
  state.me = next.players.find((player) => player.id === socketId());
  $("#room-chip-code").textContent = next.code;
  $("#room-chip").hidden = false;
  $<HTMLButtonElement>("#create-room").disabled = true;
  $<HTMLButtonElement>("#join-room").disabled = true;
  enterPhase(next.phase);
  const fresh=next.duel?.id!==previousDuel?.id;
  if(fresh){
    resetInput();
    state.vault=null;
    closeTablet();
    if(next.duel){
      breathe(performance.now(),100,true);
      $<HTMLDialogElement>("#archive").close();
      $<HTMLDialogElement>("#journal").close();
      $<HTMLDialogElement>("#options").close();
      if(state.paused && !next.practice)setPaused(false);
    }
    const self=state.me;
    if(self && self.x!==null && self.z!==null){
      state.pos.x=self.x; state.pos.z=self.z;
    }
  }
  syncFightAudio(next);
  syncDuel(next.duel,fresh,next.paused);
  syncIntro(next.introMs ?? 0,scene,next.radioMs,state.me?.role==="monster");
  if (radioEnded && next.practice && state.paused && next.phase==="playing") socket.emit("practice:pause",true);
  if (leavingIntro) {
    if(next.extra && state.me?.role==="survivor")hud.showToast(isTouch?"Toca el objetivo o Diario para elegir tu ruta.":"Pulsa J para elegir tu ruta de escape.",5000);
    if(state.me?.role==="monster" && next.phase==="playing")scene.shatterGlass();
    resetInput();
    if (next.practice && document.hidden && next.phase==="playing") setPaused(true);
  }
  if(next.phase!=="won")shell.classList.remove("escaped");
  syncShift();
  scene.setTitleMode(next.phase === "lobby");

  if (next.phase === "lobby") {
    hud.renderLobby(next, socketId());
    return;
  }

  $("#setup-screen").hidden = true;
  $("#game-hud").hidden = next.phase !== "playing";
  const me = state.me;
  if (!me) return;

  if(previous?.activity && !me.activity && me.x!==null && me.z!==null) {
    state.pos.x=me.x;state.pos.z=me.z;
  }
  if (me.carriedBy && previous?.carriedBy !== me.carriedBy) {
    carriedTarget.x = state.pos.x;
    carriedTarget.z = state.pos.z;
  }
  if (previous && previous.hidden !== me.hidden && !me.respawning && !me.caught && state.simReady) {
    hideMotion = { start: performance.now(), x:scene.camera.position.x, z:scene.camera.position.z,
      eye:scene.camera.position.y - floorY(scene.camera.position.x) };
    scene.reach(me.id,true,"hide");
  }
  if (!state.simReady && next.phase === "playing" && me.x !== null && me.z !== null) {
    state.pos.x = me.x;
    state.pos.z = me.z;
    state.yaw = me.yaw;
    if(next.review){
      state.pitch=reviewPitch;
      hud.showToast("Prueba privada sin logros · Abre la pausa para viajar o preparar una salida.",5000);
    }
    state.bobPhase=0;
    Object.assign(view,{height:eyeHeight(),weight:0,run:0,lift:0,land:-1000});
    scene.resetEffects();
    state.simReady = true;
    resetInput();
  }
  if (!next.introMs && next.phase==="playing" && me.role==="monster" && (leavingIntro || previous?.role!=="monster"))
    hud.showToast(next.gateHits!==undefined ?
      (isTouch?"Acércate a la compuerta y toca Golpear tres veces.":"Acércate a la compuerta y golpéala tres veces con Q o clic izquierdo.") :
      (isTouch?"Sigue los ruidos y toca la calavera para atacar.":"Sigue los ruidos y ataca de cerca con Q."), 4200);

  const role = me.role;
  if (role !== state.lastHudKey) {
    state.lastHudKey = role;
    hud.applyRoleLayout(role);
  }
  const blind=$("#flash-blind");
  blind.hidden=!next.blindIn || next.phase!=="playing";
  if(!blind.hidden){
    blind.style.background=options.flicker?"#dae6e9":"#282d31";
    blind.style.opacity=String(Math.min(1,next.blindIn!/1050));
  }
  if(previous?.caught && !me.caught){
    closeTablet();
    state.watchId="";
    resetInput();
    state.flashlightOn=true;
    if(me.x!==null && me.z!==null){state.pos.x=me.x;state.pos.z=me.z;}
  }
  const watching=me.caught && next.phase==="playing";
  if(watching && !previous?.caught){ state.watchId="";releasePointerLock();resetInput(); }
  shell.classList.toggle("watching",watching);
  $("#watch").hidden=!watching;
  scene.setPanel(next.panel);
  scene.syncEquipment(next,me);
  if (state.tabletOpen && (next.phase !== "playing" || role !== "survivor" || (!me.caught && (!me.hasTablet || me.battery<=0)) ||
      me.respawning || (previous?.hidden && !me.hidden) || me.carriedBy)) closeTablet();
  if (watching && !next.players.some(p=>p.id===state.watchId && !p.caught)) {
    state.watchId=next.players.find(p=>p.role==="survivor" && !p.caught)?.id??"";
  }
  scene.setPlayers(next.players, me.id, state.tabletOpen || !!next.duel,watching && !state.tabletOpen ? state.watchId : "");
  if (state.tabletOpen) hud.updateSignal();
  scene.setPickups(next.pickups);
  scene.setBattery(me.battery);

  const monster = next.players.find((player) => player.role === "monster");
  if ((role === "monster" && !next.duel) || !monster || monster.x === null || monster.z === null) {
    scene.setMonsterTarget(0, 0, 0, false, false, false);
  } else {
    // La profundidad de la escena oculta al celador detrás de muros y puertas.
    scene.setMonsterTarget(monster.x, monster.z, monster.yaw, true, next.monsterStunned, next.monsterDashing || next.rageIn>0);
  }

  hud.updateVitals(me);
  if (next.phase === "playing") {
    updateInteractionTarget();
    const canJump = me.role === "survivor" && !me.injured && !me.carrying && !me.carriedBy && !me.hidden &&
      !!findVault(state.pos.x,state.pos.z,state.yaw,layout);
    if (role === "survivor") hud.updateInventory(me, next, !!medkitRecipient());
    hud.updateControls(me,next,canJump);
  }
  syncAed();
  hud.updateStatus(me, next);
  shell.classList.toggle("is-injured", me.injured);
  shell.classList.toggle("is-hidden", me.hidden);
  shell.classList.toggle("is-safe", role === "survivor" && me.safe);
  shell.classList.toggle("is-stunned", role === "monster" && next.monsterStunned);
}

export function signalTeam(): void {
  const { me, room } = state;
  const now = performance.now();
  if (!playing() || !room || room.practice || !me || me.role !== "survivor" || me.caught ||
      me.activity || state.tabletOpen || state.signalReady > now || room.players.length < 3) return;
  state.signalReady = now + 2500;
  socket.emit("team:signal", me.injured ? undefined : state.currentTarget?.pickupId);
}

const extendedSelected=()=>$('[data-mode="extended"]').getAttribute("aria-pressed")==="true";
let reviewPitch=0;
let review:ReturnType<typeof startReview>|undefined;
function leaveReview(){
  if(!review)return;
  review.stop();
  review=undefined;
  lastClosed="-";
  $<HTMLInputElement>("#room-code").value="";
  hud.updateJoinButton();
}

function openReview(extended:boolean){
  review=startReview(getScene(),extended,leaveReview,(mode,seed,pose:TestPose)=>{
    if(!socket.connected)return hud.showToast("Conéctate al servidor para probar la partida.");
    unlockAudio();
    const button=$<HTMLButtonElement>("#review-test");
    button.disabled=true;
    socket.emit("room:create",{name:$<HTMLInputElement>("#player-name").value,mode:mode?"extended":"original",review:true,seed,pose},(result:ActionResult)=>{
      button.disabled=false;
      if(result.ok)reviewPitch=pose.pitch;
      else hud.showToast(result.message??"No se pudo iniciar la prueba.");
    });
  });
}

function backToReview(){
  if(!state.room?.review)return;
  const extended=!!state.room.extra;
  socket.emit("review:leave",(result:ActionResult)=>{
    if(!result.ok)return hud.showToast("No se pudo cerrar la prueba.");
    resetToSetup();
    shell.classList.remove("escaped");
    openReview(extended);
  });
}

export function createRoom(solo = false): void {
  if(review)return;
  unlockAudio();
  const mode=extendedSelected()?"extended":"original";
  net.createRoom($<HTMLInputElement>("#player-name").value, mode, solo, (result) => {
    if (result.ok && solo) startGame();
    if (!result.ok) hud.showToast(result.message ?? "No se pudo crear la sala.");
  });
}

export function joinRoom(): void {
  if(state.room || review)return;
  const code=$<HTMLInputElement>("#room-code").value;
  if(code===REVIEW_CODE){
    openReview(extendedSelected());
    return;
  }
  unlockAudio();
  net.joinRoom(code, $<HTMLInputElement>("#player-name").value, (result) => {
    if (!result.ok) hud.showToast(result.message ?? "No se pudo entrar en la sala.");
  });
}

export function startGame(): void {
  unlockAudio();
  const monsterId = $<HTMLSelectElement>("#monster-player").value || undefined;
  const bot=monsterId==="bot";
  const level=$<HTMLSelectElement>(bot?"#bot-level":"#difficulty").value as Difficulty;
  net.startGame(level, bot?undefined:monsterId, bot, (result) => {
    if (!result.ok) hud.showToast(result.message ?? "No se pudo iniciar la partida.");
  });
}

export async function copyRoomCode(): Promise<void> {
  if (!state.room) return;
  try {
    await navigator.clipboard.writeText(state.room.code);
    hud.showToast("Código copiado.");
  } catch {
    hud.showToast(`Código de sala: ${state.room.code}`);
  }
}

export function returnToLobby(): void {
  if(state.room?.review)return backToReview();
  $("#end-screen").hidden = true;
  net.returnToLobby();
}

function aimDistance(x: number, z: number, y: number, maxDistance = OUTLINE_RANGE, ignoreId?: string): number | null {
  const dx = x - state.pos.x;
  const dz = z - state.pos.z;
  const distance = Math.hypot(dx, dz);
  if (distance > maxDistance) return null;
  if (distance < 0.25) return distance;
  const facing = (-Math.sin(state.yaw) * dx - Math.cos(state.yaw) * dz) / distance;
  if (facing < 0.72) return null;
  const elevation = Math.atan2(y + floorY(x) - floorY(state.pos.x) - eyeHeight(), distance);
  if (distance > 1.6 && Math.abs(wrapAngle(elevation - state.pitch)) > 0.7) return null;
  if (!hasLineOfSight(state.pos.x, state.pos.z, x, z, ignoreId, layout)) return null;
  return distance;
}

function withReach(base: Omit<InteractionTarget, "reach" | "reachable" | "distance">, distance: number, reach: number): InteractionTarget {
  return { ...base, distance, reach, reachable: distance <= reach };
}

function hideTarget(spot: Obstacle, distance: number, monster = false): InteractionTarget {
  const closet = spot.hide === "closet";
  return withReach({
    id: `hide:${spot.id}`,
    action: "E",
    label: monster ? `Registrar ${closet ? "armario" : "cama"}` : closet ? "Entrar en el armario" : "Esconderse bajo la cama",
    x: spot.x,
    z: spot.z,
    width: spot.w + 0.22,
    depth: spot.d + 0.22,
    height: closet ? 2.35 : 1.18,
    y: closet ? 1.17 : 0.59,
    color: 0x9fbe96,
    obstacle: spot,
  }, distance, REACH.hide);
}

function vaultTarget(spot: Obstacle, distance: number): InteractionTarget {
  return withReach({
    id: `vault:${spot.id}`,
    action: "SPACE",
    label: isCrouching() && spot.kind==="gurney"?"Deslizarse bajo la camilla":`Saltar ${obstacleLabels[spot.kind] ?? "obstáculo"}`,
    x: spot.x,
    z: spot.z,
    width: spot.w + 0.2,
    depth: spot.d + 0.2,
    height: spot.kind === "cabinet" ? 2.3 : 1.2,
    y: spot.kind === "cabinet" ? 1.15 : 0.6,
    color: 0xc7d0c2,
    obstacle: spot,
  }, distance, REACH.vault);
}

function pickupTarget(item: { id: string; kind: PickupKind; x: number; z: number }, distance: number): InteractionTarget {
  return withReach({
    id: `pickup:${item.id}`,
    action: "E",
    label: `Recoger ${hud.PICKUP_LABELS[item.kind]}`,
    x: item.x,
    z: item.z,
    width: item.kind === "tablet" ? 0.72 : 0.62,
    depth: item.kind === "tablet" ? 0.5 : 0.62,
    height: 0.62,
    y: pickupHeight(item.kind,item.id),
    color: item.kind === "adrenaline" ? 0x45ffe0 : item.kind === "tablet" ? 0x9fbe96 : 0xd59a68,
    pickupId: item.id,
  }, distance, REACH.pickup);
}

const touchRay=new Raycaster(), hitBox=new Box3(), hitPoint=new Vector3();
export function aimTouch(x:number,y:number):boolean{
  if(!playing() || review || state.tabletOpen || state.me?.hidden || $("#journal").hasAttribute("open"))return false;
  const rect=canvas.getBoundingClientRect();
  touchRay.setFromCamera(new Vector2((x-rect.left)*2/rect.width-1,1-(y-rect.top)*2/rect.height),getScene().camera);
  return !!updateInteractionTarget(true);
}
function updateInteractionTarget(touch=false) {
  const aim=touch?(x:number,z:number,_y:number,max=OUTLINE_RANGE,ignore?:string)=>{
    const d=Math.hypot(state.pos.x-x,state.pos.z-z);
    return d<=max && hasLineOfSight(state.pos.x,state.pos.z,x,z,ignore,layout)?d:null;
  }:aimDistance;
  const { me, room, pos } = state;
  let target: InteractionTarget | null = null;
  let best = Infinity;
  // Use the same ranking for the outline, the touch label and the actual action.
  // In reach beats far away; within reach, prefer what's under the crosshair.
  function offer(candidate: InteractionTarget, bias = 0): void {
    if(touch){
      if(!candidate.reachable || candidate.id==="drop")return;
      const {x,z,width,height,depth}=candidate,y=floorY(x)+candidate.y;
      hitBox.min.set(x-width/2,y-height/2,z-depth/2);
      hitBox.max.set(x+width/2,y+height/2,z+depth/2);
      hitBox.expandByScalar(.045);
      if(!touchRay.ray.intersectBox(hitBox,hitPoint))return;
      const score=hitPoint.distanceTo(touchRay.ray.origin)+(candidate.pickupId?-.22:0);
      if(score<best){best=score;target=candidate;}
      return;
    }
    const dx = candidate.x-pos.x, dz = candidate.z-pos.z;
    const facing = (-Math.sin(state.yaw)*dx-Math.cos(state.yaw)*dz)/Math.max(.001,Math.hypot(dx,dz));
    const score = (candidate.reachable ? 0 : 12) + (1-facing)*1.55 + candidate.distance + bias;
    if (score < best) { best = score; target = candidate; }
  }
  if (playing() && me && room && !me.activity && !me.caught && !me.carriedBy && !state.tabletOpen && !state.vault) {
    if (me.hidden) {
      const spot = nearestHideSpot(pos.x,pos.z,2.2,undefined,layout);
      if (spot) target = { ...hideTarget(spot,0), id:"hide-exit", label:"Salir del refugio" };
    } else {
      const monster = me.role === "monster";
      if (room.rescueId && !me.carrying) {
        const beast = room.players.find(p=>p.role==="monster");
        if (beast?.x != null && beast.z != null) {
          const distance = Math.hypot(beast.x-pos.x,beast.z-pos.z);
          if (distance<=ADRENALINE.reach && hasLineOfSight(pos.x,pos.z,beast.x,beast.z,undefined,layout)) {
            offer(withReach({id:"rescue:"+room.rescueId, rescueId:room.rescueId,
              action:"E",label:"Empujar al monstruo",x:beast.x,z:beast.z,y:1.1,
              width:1,height:2.2,depth:1,color:0x45ffe0},distance,ADRENALINE.reach),-10);
          }
        }
      }
      const atStation=!monster && nearAed(pos);
      if(atStation && !room.aed){
        const dropping=me.carrying && room.players.some(p=>p.id===me.carrying && isBody(p));
        const ready=!room.shift.outage && !me.carrying && room.players.some(p=>isBody(p) &&
          !p.carriedBy && p.x!==null && p.z!==null && nearAed({x:p.x,z:p.z}));
        const d=aim(AED.x,AED.z,1.35,AED_REACH);
        if((dropping || ready) && d!==null && (touch || state.pitch>-.53))
          offer(withReach({id:dropping?"aed-drop":"aed",action:"E",
            label:dropping?"Dejar el cuerpo en el suelo":"Tomar las palas del desfibrilador",
            ...AED,y:1.35,width:1.24,height:1.08,depth:.48,color:0x58ffcb,
            kind:dropping?"drop":undefined,job:dropping?undefined:{kind:"aed",target:"pads"}},d,AED_REACH),-5);
      }
      if (me.carrying) {
        const partner = room.players.find(p => p.id === me.carrying);
        offer(withReach({ id:"drop", action:"E", label:"Soltar a " + partner?.name, kind:"drop",
          x:pos.x,z:pos.z,width:.1,height:.1,depth:.1,y:0,color:0x97af94 },0,0), 1.8);
      }
      const equipment=(kind:string,id:string,x:number,z:number,y:number,label:string,reach:number,size:number)=>{
        const distance=Math.hypot(x-pos.x,z-pos.z);
        if(distance>4.5 || !hasLineOfSight(pos.x,pos.z,x,z,undefined,layout)) return;
        if(distance>.9 && aim(x,z,y,4.5)===null) return;
        offer(withReach({id:kind+":"+id,action:"E",label,x,z,y,width:size,depth:size,height:size,
          color:0x9addca,job:{kind,target:id}},distance,reach),-.65);
      };
      if(!me.carrying){
        const ex=room.extra;
        if(ex && (!monster || room.gateHits===undefined)){
          if(!monster)for(const station of stations){
            const d=stationAt(station,ex);
            if(d.id==="clearance" && (!ex.core?.digits.length || ex.core.unlocked))continue;
            if(d.id==="reactor" && (!ex.core?.unlocked || ex.core.operator))continue;
            if(d.id.startsWith("wheel-") && (!ex.done.includes("chains") || ex.done.includes("sluice")))continue;
            const radio=d.id==="console" && ex.done.includes("console");
            if((ex.done.includes(d.id) && (!radio || ex.done.includes("call"))) || (d.slot!==undefined && d.slot>=room.shift.notes.length) ||
                (d.id==="keypad" && room.shift.exitIn>=0)) continue;
            const dist=Math.hypot(d.x-pos.x,d.z-pos.z),y=stationHeight(d.id);
            if(dist>4 || (dist>.88 && aim(d.x,d.z,y,4,d.id)===null) ||
              !hasLineOfSight(pos.x,pos.z,d.x,d.z,d.id,layout)) continue;
            offer(withReach({id:"ext:"+d.id,action:"E",label:radio?"Sintonizar y pedir rescate":d.name,x:d.x,z:d.z,y,
              width:1,height:1.1,depth:.8,color:0x7fe8c5,job:{kind:"extension",target:d.id}},dist,2.4),-1);
          }
        }
        if(!monster){
          for(const d of drawersFor(!!ex))if(!room.shift.searched.includes(d.id))
            equipment("search",d.id,d.x,d.z,.94,"Registrar cajón",2.25,1.23);
          TIPPABLE.forEach((d,i)=>{
            if(!room.shift.tipped.includes(i)) equipment("tip",String(i),d.x,d.z,1.23,"Volcar soporte",2.25,.46);
          });
        }
        SECURITY_CAMERAS.forEach((cam,i)=>{
          if(room.broken.includes(i)===monster) return;
          equipment("camera",String(i),cam.x,cam.z,cam.height??3.24,
            (monster?"Romper":"Reparar")+" cámara "+(i+1),2.6,.66);
        });
        if(!monster) for(const d of CARTS){
          const blocked=room.blocked.includes(d.id);
          const cart=cartAt(d,blocked);
          equipment(blocked?"pull":"push",d.id,cart.x,cart.z,.68,
            blocked?"Retirar mueble":"Empujar y bloquear "+roomName(d),2.2,1.12);
        }
      }
      if(monster && room.gateHits!==undefined){
        const d=LAB_GATE;
        const distance=aim(d.x,d.z,1.55,9,d.id);
        if(distance!==null){
          const target=withReach({id:d.id,action:"Q",label:"Golpear compuerta · "+room.gateHits+"/"+GATE_HITS,
            x:d.x,z:d.z,width:d.w,height:3.24,depth:d.d,y:1.62,color:0xffbc70},d.x-pos.x,2.15);
          target.reachable=target.reachable && pos.x<d.x && Math.abs(pos.z-d.z)<=1.55;
          offer(target,-2);
        }
      }
      for (const door of DOORS) {
        const distance = aim(door.x,door.z,1.32,3.6,door.id);
        if (distance === null) continue;
        const closed = room.closed.includes(door.id);
        const key=doorKey(door.id,!!room.extra);
        // Desde dentro se interactúa con el mueble, sin que la puerta capture el botón.
        if(!monster && room.blocked.includes(door.id) && (pos.x-door.x)*Math.sign(door.x)>0) continue;
        const label=room.blocked.includes(door.id) ? monster?"Derribar puerta":"Puerta bloqueada" :
          closed && key && !monster && !room.cards.includes(key) ? "Falta tarjeta "+colors[key] :
          (closed?"Abrir ":"Cerrar ")+roomName(door);
        offer(withReach({id:"door:"+door.id,action:"E",label,
          kind:"door",obstacle:door,x:door.x,z:door.z,width:Math.max(.34,door.w),height:2.43,depth:Math.max(.34,door.d),y:1.21,color:0xf4b47e},
          distanceToBoxCenter(door,pos.x,pos.z),2),closed ? -.36 : .85);
      }
      if (!me.carrying) {
        for (const p of room.players) {
          if (p.id===me.id || p.role!=="survivor" || p.hidden || p.respawning || p.x===null || p.z===null) continue;
          if(p.caught){
            if(atStation && nearAed({x:p.x,z:p.z}) && isBody(p) && !p.carriedBy && room.aed){
              if(room.aed.mine && room.aed.strokes===AED_STROKES && (touch || state.pitch<-.24)){
                const d=aim(p.x,p.z,.18,2.4);
                if(d!==null)offer(withReach({id:"shock:"+p.id,action:"E",label:"Reanimar a "+p.name,
                  x:p.x,z:p.z,y:.2,width:1.72,height:.46,depth:.85,color:0x7aeacf,
                  job:{kind:"revive",target:p.id}},d,2.4),-5);
              }
              continue;
            }
            if(!monster && isBody(p) && !p.carriedBy && !me.injured){
              const d=aim(p.x,p.z,.2,2.4);
              if(d!==null)offer(withReach({id:"body:"+p.id,kind:"carry",action:"E",label:"Cargar el cuerpo de "+p.name,
                x:p.x,z:p.z,y:.18,width:1.15,height:.38,depth:1.15,color:0x7aeacf,carryId:p.id},d,2.4),-1.3);
            }
            continue;
          }
          if (monster ? p.safe : (!p.injured || !!p.carriedBy || (!me.medkits && me.injured))) continue;
          const distance = aim(p.x,p.z,1.1,3.3);
          if (distance === null) continue;
          const kind = monster?"scare":me.medkits?"heal":"carry";
          const verb = monster?"Asustar":me.medkits?"Curar":"Ayudar";
          offer(withReach({id:kind+":"+p.id,action:monster?"Q":"E",label:verb+" a "+p.name,kind,
            x:p.x,z:p.z,width:.74,height:1.82,depth:.74,y:.91,color:monster?0xd45e39:0xa5d7ad,playerId:p.id,carryId:p.id},
            distance,monster?REACH.scare:REACH.player),-1.25);
        }
        if (!monster) {
          const panelDistance = aim(PANEL.x,PANEL.z,1.48,4);
          if (room.shift.exitIn<0 && panelDistance !== null && !(room.extra && powered(room.panel))) {
            const label = powered(room.panel)?"Iniciar generador":!room.panel.lever ? (me.parts.lever ? "Abrir tablero" : "Falta la palanca") :
              me.parts.switch || me.parts.cable ? "Instalar piezas" : "Revisar tablero";
            offer(withReach({id:"panel",action:"E",kind:"panel",label,...PANEL,
              width:.39,height:1.2,depth:1.1,y:1.49,color:0xffce65},panelDistance,2),-.72);
          }
          for (const item of room.pickups) {
            if (item.collected || item.flightMs || (item.kind==="battery" && me.battery>=99)) continue;
            const distance = Math.hypot(item.x-pos.x,item.z-pos.z);
            if (distance>OUTLINE_RANGE) continue;
            if (distance <= 1.35 ? !hasLineOfSight(pos.x,pos.z,item.x,item.z,undefined,layout)
                : aim(item.x,item.z,pickupHeight(item.kind,item.id))===null) continue;
            offer(pickupTarget(item,distance),-.86);
          }
        }
        for (const spot of layout) {
          if (!spot.hide && (!spot.vault || monster || me.injured)) continue;
          if (aim(spot.x,spot.z,spot.hide==="closet"?1.2:.82,4.3,spot.id)===null) continue;
          const distance = distanceToBoxCenter(spot,pos.x,pos.z);
          if (spot.hide) offer(hideTarget(spot,distance,monster));
          else offer(vaultTarget(spot,distance),1.12);
        }
      }
    }
  }
  if(touch && !target)return false;
  presentTarget(target);
  return !!target;
}

function presentTarget(target: InteractionTarget | null): void {
  state.currentTarget = target;
  const outlined = target && target.kind !== "drop" && target.id !== "hide-exit";
  getScene().setHighlight(outlined ? { x:target.x, z:target.z, width:target.width, depth:target.depth,
    height:target.height, y:target.y, color:target.reachable?target.color:0x788681 } : null);
  const room=state.room;
  const monster=state.me?.role==="monster";
  const door=target?.kind==="door" ? target.obstacle?.id : undefined;
  const card=door && room?.closed.includes(door) && doorKey(door,!!room.extra);
  const locked=door && !monster && (room?.blocked.includes(door) || (card && !room?.cards.includes(card)));
  const prompt=target?.reachable && !locked && !(monster && room?.monsterStunned) &&
    !(target.action==="Q" && room && (room.blindIn || room.monsterScareReadyIn>0)) ? target : null;
  const key = prompt ? [prompt.id,prompt.action,prompt.label].join("|") : "";
  if (key === state.lastTargetKey) return;
  state.lastTargetKey = key;
  hud.updateInteractionPrompt(prompt);
}

function medkitRecipient(): PlayerView | undefined {
  const me = state.me;
  if (!me?.medkits || me.carrying) return;
  return state.room?.players.find(p => p.id !== me.id && p.role === "survivor" &&
    !p.hidden && !p.caught && !p.respawning && p.x !== null && p.z !== null &&
    aimDistance(p.x, p.z, 1.1, REACH.player) !== null);
}

export function selectItem(item: Item): void {
  const {me, room} = state;
  if (!playing() || !me || !room || me.caught || me.role !== "survivor" || state.tabletOpen ||
      !ownedItems(me).includes(item)) return;
  state.selectedItem = item;
  hud.updateInventory(me, room, !!medkitRecipient());
}

export function useItem(item = state.selectedItem): void {
  const {me, room} = state;
  if(me?.role==="monster" && room?.gateHits!==undefined)return scare();
  if (!playing() || !me || !room || me.role !== "survivor" || me.caught || me.activity ||
      (me.hidden && item !== "tablet") || me.carriedBy || state.vault || state.tabletOpen) return;
  selectItem(item);
  switch (item) {
    case "flashlight":
      if (!room.flashlightDisabled) toggleFlashlight();
      break;
    case "tablet": toggleTablet(); break;
    case "adrenaline": if(me.doses && !room.adrenalineIn) net.adrenaline(); break;
    case "flashbang":
      if(me.flashbangs && !room.flareReadyIn && !me.carrying)socket.emit("action:flashbang");
      break;
    case "flare": useFlare(); break;
    case "medkit": me.injured ? healSelf() : giveMedkit(); break;
  }
}

export function giveMedkit(): void {
  const me = state.me;
  if (!playing() || !me || me.caught || me.hidden || me.carriedBy || me.carrying || me.role !== "survivor" || !me.medkits) return;
  const friend = medkitRecipient();
  if (friend) net.give(friend.id);
  else hud.showToast("Acércate y mira a un compañero para darle el botiquín.");
}

export function healSelf(): void {
  const me = state.me;
  if (!playing() || !me || me.caught || me.hidden || !me.injured || me.role !== "survivor") return;
  if (!me.medkits) return hud.showToast("Busca un botiquín o pide ayuda a un compañero.");
  net.heal(me.id);
}

export function interact(): void {
  const me = state.me;
  const room = state.room;
  if (!playing() || !room || !me || me.activity || me.caught || me.carriedBy || state.vault || state.tabletOpen) return;
  unlockAudio();
  const target = state.currentTarget;
  if (target?.action === "E") {
    if (!target.reachable && me.injured && me.medkits) return healSelf();
    if (!target.reachable) return;
    if(target.job?.kind==="aed"){
      socket.emit("aed:take",(r:ActionResult)=>{
        if(!r.ok)hud.showToast(r.message??"Equipo ocupado.");
        else playEffect("pickup");
      });
      return;
    }
    if(target.job?.kind==="revive"){
      socket.emit("action:revive",target.job.target,(r:ActionResult)=>{
        if(!r.ok)hud.showToast(r.message??"No se pudo reanimar.");
      });
      return;
    }
    if(target.rescueId) return net.rescue(target.rescueId);
    if(room.shift.outage && (target.kind==="panel" && powered(room.panel) ||
       target.job?.kind==="extension" && ["keypad","console","clearance","pump","reactor"].includes(target.job.target))){
      return hud.showToast("Sin corriente · "+Math.ceil(room.shift.outage/1000)+" s");
    }
    if(target.job?.kind==="extension"){
      if(target.job.target==="reactor")return openProtocol(true);
      if(target.job.target==="clearance"){
        const c=room.extra?.core;
        if(c?.digits.length!==3 || c.fuses<2 || !powered(room.panel))return hud.showToast("Necesitas 3 tarjetas negras, 2 fusibles y electricidad.");
        return openProtocol(false);
      }
      if(target.job.target==="cutters")return showJournal("safe");
      if(target.job.target==="console" && room.extra?.done.includes("console")){
        const reason=radioRequirement(room.extra.done,powered(room.panel),room.cards);
        if(reason)return hud.showToast(reason);
        return showJournal("dispatch");
      }
      if(target.job.target==="keypad"){
        if(!powered(room.panel))return hud.showToast("Restaura la electricidad en el sótano.");
        return showJournal("generator");
      }
      return shiftAction("extension",target.job.target);
    }
    if(target.job && ["search","tip"].includes(target.job.kind))return shiftAction(target.job.kind,target.job.target);
    if (target.job) return net.work(target.job.kind,target.job.target);
    if (target.kind === "door" && target.obstacle) {
      net.door(target.obstacle.id);
      return;
    }
    if (target.kind === "drop") {
      net.drop((result) => {
        if (!result.ok && result.message) hud.showToast(result.message, 1800);
      });
      return;
    }
    if (target.kind === "carry" && target.carryId) {
      net.carry(target.carryId, (result) => {
        if (!result.ok && result.message) hud.showToast(result.message, 1800);
      });
      return;
    }
    if (target.kind === "heal" && target.playerId) {
      net.heal(target.playerId);
      return;
    }
    if (target.kind === "panel") {
      if(!powered(room.panel))return net.repair();
      return room.extra?showJournal():showJournal("generator");
    }
    if (target.pickupId) {
      net.collect(target.pickupId);
      return;
    }
    if (target.id === "hide-exit" || target.obstacle) {
      net.hide(target.obstacle?.id, (result) => {
        if (result.ok && me.role !== "monster") playEffect("hide");
        if (result.ok && me.role === "monster" && target.obstacle?.hide === "closet") playEffect("search");
        if (result.message) hud.showToast(result.message, 2600);
      });
      return;
    }
  }
  if (target?.reachable && target.action === "SPACE") return vault();
  if (me.injured && me.medkits) return healSelf();
  hud.showToast("Mira hacia una puerta, objeto o refugio cercano.", 1400);
}

function toggleFlashlight(): void {
  const me = state.me;
  if (state.paused || !me || me.role === "monster" || me.caught || me.hidden) return;
  unlockAudio();
  if (me.battery <= 0) {
    hud.showToast("Linterna agotada. Busca una batería.");
    return;
  }
  state.flashlightOn = !state.flashlightOn;
  if (state.room) hud.updateInventory(me, state.room, !!medkitRecipient());
  getScene().reach(me.id,true,"switch");
  playEffect(state.flashlightOn ? "on" : "off");
}

function useFlare(): void {
  const me = state.me;
  if (!playing() || !me || me.role !== "survivor") return;
  if (me.activity || me.hidden || me.caught || me.carriedBy || (state.room?.flareReadyIn ?? 0) > 0) return;
  if (me.flares < 1) {
    hud.showToast("No tienes bengalas.");
    return;
  }
  net.flare();
}

export function monsterDash(): void {
  const me = state.me;
  if (!playing() || !me || me.role !== "monster" || state.room?.monsterStunned) return;
  unlockAudio();
  if ((state.room?.monsterDashReadyIn ?? 0) > 0) {
    hud.showToast("El impulso todavía se está recargando.", 1500);
    return;
  }
  net.dash((result) => {
    if (!result.ok && result.message) hud.showToast(result.message, 1500);
  });
}

export function monsterJam(): void {
  const me=state.me;
  if(!playing() || me?.role!=="monster")return;
  unlockAudio();
  if ((state.room?.monsterJamReadyIn ?? 0) > 0) {
    hud.showToast("El apagón todavía se está recargando.", 1500);
    return;
  }
  net.jam((result) => {
    if (!result.ok && result.message) hud.showToast(result.message, 1500);
  });
}

export function scare(): void {
  const me = state.me;
  if (!playing() || !me || me.role !== "monster" || state.room?.monsterStunned) return;
  unlockAudio();
  if ((state.room?.monsterScareReadyIn ?? 0) > 0) {
    if(state.room?.gateHits===undefined)hud.showToast("El monstruo aún se está recuperando.", 1500);
    return;
  }
  const targetId = state.currentTarget?.action === "Q" && state.currentTarget.reachable ? state.currentTarget.playerId : undefined;
  net.scare(targetId, (result) => {
    if (!result.ok && result.message) hud.showToast(result.message, 1800);
  });
}

export function vault(): void {
  const me = state.me;
  if (!playing() || !me || me.role !== "survivor" || me.caught || me.hidden || me.carrying || me.carriedBy || state.vault || me.activity) return;
  unlockAudio();
  if (me.injured) {
    hud.showToast("Con el tobillo torcido no puedes saltar. Usa un botiquín.");
    return;
  }
  const hit = findVault(state.pos.x, state.pos.z, state.yaw, layout);
  if (!hit || hit.length <= 0) {
    hud.showToast("Apunta al obstáculo y comprueba que haya espacio al otro lado.", 1200);
    return;
  }
  state.vault = { slide:isCrouching() && hit.obstacle.kind==="gurney",sx: state.pos.x, sz: state.pos.z, dx: -Math.sin(state.yaw), dz: -Math.cos(state.yaw), length: hit.length, t: 0, duration: hit.length / SPEED.vault };
  net.playerState({ ...state.pos, yaw: state.yaw, pitch: state.pitch, beamYaw: state.yaw,
    sprint: false, flashlight: state.flashlightOn, tablet: false });
  net.vault(state.yaw,state.vault.slide);
  playEffect("vault");
}

export function showSound(worldYaw: number, distance: number, kind: string): void {
  state.sound.yaw = worldYaw;
  state.sound.distance=distance;
  state.sound.until = performance.now() + (kind==="creak"?1550:2750);

  if (state.me?.role === "monster") {
    const labels: Record<string, string> = { door: "Una puerta se ha movido.", vault: "Golpe metálico en el pasillo.", steps: "Pasos apresurados.", limp: "Alguien cojea cerca.", rustle: "Algo se mueve entre las cosas.", flare: "Una luz brillante estalla a lo lejos." };
    hud.showToast(labels[kind] ?? "Ruido en la oscuridad.", 1400);
    // La puerta y la bengala ya llegan con sus coordenadas en eventos globales.
    if (kind === "door" || kind === "flare") return;
  }
  spatialSound(state.pos.x - Math.sin(worldYaw)*distance, state.pos.z - Math.cos(worldYaw)*distance, kind);
}

export function handleCreak(cue: { yaw: number; distance: number }): void {
  showSound(cue.yaw, cue.distance, "creak");

}

let escapeStart=-Infinity;
export function handleGameEnd(event: GameEndEvent): void {
  breathe(performance.now(),100,true);
  setPaused(false);
  resetInput();
  closeTablet();
  $<HTMLDialogElement>("#options").close();
  const escaped=event.route==="main";
  shell.classList.toggle("escaped",escaped);
  escapeStart=escaped?performance.now():-Infinity;
  if(escaped){
    getScene().setExitOpen(true);
    getScene().setFlashlight(false);
  }
  hud.setEndScreen(event.phase, event.message, event.report);
  const f=event.finale;
  for(const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]"))d.close();
  if(f){
    const operator=f.winners?.includes(state.me?.id??"")??(state.me?.id===f.operator);
    const saved=f.saved.includes(state.me?.id??"");
    const won=f.result==="success";
    if(state.me?.role==="survivor"){
      $("#end-result").textContent=saved || (won && operator)?"VICTORIA":"DERROTA";
      $("#end-title").textContent=operator && won?"EL ÚLTIMO TURNO":saved?"A SALVO":f.result==="vain"?"EN VANO":"FIN DEL TURNO";
      if(won && operator)$("#end-copy").textContent=state.room?.review?"Sacrificio completado en modo de prueba.": "Victoria por sacrificio. Desbloqueaste la bata del último turno en Ajustes.";
    }else $("#end-title").textContent=f.result==="failed"?"PROTOCOLO FALLIDO":"NÚCLEO DESTRUIDO";
  }
  showFinale(event);
  releasePointerLock();
}

function simulate(dt: number): { sprint: boolean; moving: boolean } {
  const me = state.me;
  const room = state.room;
  if (!me || !room) return { sprint: false, moving: false };
  if (me.carriedBy && me.x !== null && me.z !== null) {
    const follow = 1 - Math.exp(-26 * dt);
    carriedTarget.x += (me.x - carriedTarget.x) * follow;
    carriedTarget.z += (me.z - carriedTarget.z) * follow;
    const next = resolveMove(state.pos.x + (carriedTarget.x - state.pos.x) * follow,
      state.pos.z + (carriedTarget.z - state.pos.z) * follow, false, layout);
    state.pos.x = next.x;
    state.pos.z = next.z;
  }
  if (me.activity && me.x!==null && me.z!==null) {
    // Absorber la diferencia con la última posición aceptada mientras se trabaja.
    const follow=1-Math.exp(-16*dt);
    state.pos.x+=(me.x-state.pos.x)*follow;
    state.pos.z+=(me.z-state.pos.z)*follow;
  }
  if (me.activity || me.caught || me.hidden || me.carriedBy || state.tabletOpen) {
    state.vault = null;
    return { sprint: false, moving: false };
  }

  if (state.vault) {
    state.vault.t += dt;
    const progress = Math.min(1, state.vault.t / state.vault.duration);
    const next = resolveMove(state.vault.sx + state.vault.dx * state.vault.length * progress, state.vault.sz + state.vault.dz * state.vault.length * progress, true, layout);
    state.pos.x = next.x;
    state.pos.z = next.z;
    if (progress >= 1) state.vault = null;
    return { sprint: true, moving: true };
  }

  const forwardInput = (state.keys.has("KeyW") || state.keys.has("ArrowUp") ? 1 : 0) - (state.keys.has("KeyS") || state.keys.has("ArrowDown") ? 1 : 0) - state.joy.y - pad.y;
  const strafeInput = (state.keys.has("KeyD") || state.keys.has("ArrowRight") ? 1 : 0) - (state.keys.has("KeyA") || state.keys.has("ArrowLeft") ? 1 : 0) + state.joy.x + pad.x;
  const length = Math.hypot(forwardInput, strafeInput);
  const dashing = me.role === "monster" && room.monsterDashing;
  const sprint = me.role === "monster" ? dashing : !me.exhausted && !me.injured && !isCrouching() && (pad.sprint || state.touchMode === "sprint" || state.keys.has("ShiftLeft") || state.keys.has("ShiftRight"));
  if (length < 0.05) return { sprint, moving: false };

  const f = forwardInput / Math.max(1, length);
  const s = strafeInput / Math.max(1, length);
  let speed: number;
  if (me.role === "monster") {
    if (room.monsterStunned) return { sprint: false, moving: false };
    const light = !room.shift.covered && inLight(state.pos.x, state.pos.z);
    speed = room.rageIn>0 ? SPEED.monsterRage : dashing ? (light ? SPEED.monsterPowerLightRun : SPEED.monsterPowerRun) : light ? SPEED.monsterLightWalk : SPEED.monsterDarkWalk;
    if(room.shift.slowed || nearStand(state.pos.x,state.pos.z,room.shift.tipped,layout))speed*=.4;
  } else {
    speed = me.injured || isCrouching() ? SPEED.injured : sprint ? SPEED.run : SPEED.walk;
    if (room.adrenalineIn) speed *= ADRENALINE.speed;
    if (me.carrying) speed *= 0.8;
  }
  const dirX = -Math.sin(state.yaw) * f + Math.cos(state.yaw) * s;
  const dirZ = -Math.cos(state.yaw) * f - Math.sin(state.yaw) * s;
  const oldX = state.pos.x, oldZ = state.pos.z;
  const next = resolveMove(state.pos.x + dirX * speed * dt, state.pos.z + dirZ * speed * dt, false, layout);
  state.pos.x = next.x;
  state.pos.z = next.z;
  return { sprint, moving: Math.hypot(next.x-oldX,next.z-oldZ) > .0001 };
}

// La altura para apuntar sigue la postura sin incluir las oscilaciones de los pasos.
function eyeHeight() {
  const me=state.me;
  if (me?.hidden) return me.hideKind==="bed" ? .36 : 1.5;
  if (me?.caught) return .5;
  return (isCrouching()?1.08:1.65)-(me?.injured ? .12:0)-(me?.carrying ? .09:0)+(me?.carriedBy ? .13:0);
}

const steady=matchMedia("(prefers-reduced-motion: reduce)").matches;
const view={height:1.65,weight:0,run:0,roll:0,pitch:0,lift:0,land:-1000,breath:0};

function stride(now:number,dt:number,moving:boolean,running:boolean,leap:number,me:PlayerView) {
  const crouch=isCrouching();
  const walking=moving && !state.vault && !me.carriedBy;
  const previous=view.lift;
  view.lift=leap;
  if(previous>0 && !state.vault) view.land=now;
  const landing=pulse(now-view.land,0,65,260);
  const rate=me.injured ? 6.3 : crouch ? 5.25 : running ? 11.86 : 7.66;
  if(walking) state.bobPhase+=dt*rate;
  const phase=state.bobPhase;
  view.weight=follow(view.weight,Number(walking),14,dt);
  view.run=follow(view.run,Number(walking && running),10,dt);
  view.height=hideMotion || me.hidden ? eyeHeight() : follow(view.height,eyeHeight(),15,dt);
  view.breath+=dt*(me.exhausted?5:2.45);
  const walk=view.weight*(crouch ? .54:1);
  const limp=me.injured ? Math.max(0,Math.sin(phase))**2*walk : 0;
  const bob=.022*walk+.014*view.run;
  const breathing=Math.sin(view.breath)*(me.exhausted ? .012:.0035)*(1-walk);
  view.roll=steady?0:.007*walk*Math.sin(phase)+.018*limp+.023*leap;
  view.pitch=steady?0:-.023*landing-.009*limp+.003*walk*Math.cos(phase*2);
  return view.height+.69*leap+(steady ? 0 : breathing-bob*Math.cos(phase*2)-.053*limp-.079*landing);
}

const quality=new AutoResolution();
let nextTouchRender = 0;
let meter: ReturnType<typeof createMeter>;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const rawDt = Math.max(0, now - (state.lastFrame || now));
  const dt = Math.min(0.05, Math.max(0.001, rawDt / 1000));
  state.lastFrame = now;
  pollPad(now,dt,!!review);
  if(!playing())injurySound(now,false);
  if(finaleActive())return;

  if(state.room?.duel){
    if(!document.hidden && !state.paused && !state.room.paused && (!isTouch || now+1>=nextTouchRender)){
      renderDuel(getScene(),state.room.duel,now,Math.min(.08,(now-state.lastRender)/1000));
      state.lastRender=now;
      nextTouchRender=Math.max(nextTouchRender,now-8)+1000/60;
    }
    return;
  }
  if (state.room?.introMs) {
    const monster=state.me?.role==="monster";
    if (!document.hidden && (monster ? now+1>=nextTouchRender : now-state.lastRender>=50)) {
      if(monster)nextTouchRender=Math.max(nextTouchRender,now-8)+1000/60;
      renderIntro(getScene(),now,Math.min(.1,(now-state.lastRender)/1000));
      state.lastRender=now;
    }
    return;
  }
  const active = playing() || !!review;
  const skipDraw=isTouch && active && now+1<nextTouchRender;
  if(!active || document.hidden || options.scale)quality.reset();
  if(!review && !skipDraw)updateInteractionTarget();
  const me = state.me;
  if (review) {
    if(document.hidden || review.plan.open || review.endings.open)return;
  } else if (active && me) {
    if (state.tabletOpen && !me.caught && me.battery <= 0) closeTablet();
    const result = simulate(dt);
    if (state.touchMode === "sprint" && (me.exhausted || me.injured || me.hidden || me.activity ||
        me.carriedBy || me.caught || (state.joy.active && !result.moving))) stopSprint();
    getScene().adjustStride(result.moving && result.sprint && !state.vault, dt);
    if (result.moving && !state.vault) soundStep(now,result.sprint,isCrouching(),me.role==="monster",me.injured);
    const silent=me.hidden || me.caught || !!state.room?.shift.holding;
    breathe(now,me.stamina,silent);
    injurySound(now,me.role==="survivor" && me.injured && !silent);
    const survivor = me.role === "survivor";
    const scene = getScene();
    const motion=scene.advanceActions();
    if (motion) $<HTMLProgressElement>("#activity progress").value=motion.progress;
    const leap=state.vault ? Math.sin(Math.PI*state.vault.t/state.vault.duration) : 0;
    const height=stride(now,dt,result.moving,result.sprint,state.vault?.slide?0:leap,me);
    scene.hands(dt,state.bobPhase,result.moving && result.sprint && !state.vault,!!me.carrying,
      !state.tabletOpen && (!me.hidden || !!hideMotion) && !me.caught && !me.carriedBy,leap);
    scene.setFlashlight(!state.tabletOpen && survivor && state.flashlightOn && me.battery > 0 && !me.hidden && !me.caught && !state.room?.flashlightDisabled,!!me.activity);
    if (state.tabletOpen) {
      const cam = SECURITY_CAMERAS[state.tabletCam];
      scene.setPose(cam.x, cam.z, cam.yaw+state.pan, cam.pitch+state.tilt, cam.height ?? 3.24);
    } else if(me.caught) {
      const subject=state.room?.players.find(p=>p.id===state.watchId);
      hud.setText($("#watch-name"),subject?.name??"Esperando");
      if(subject && subject.x!==null && subject.z!==null) scene.observe(subject,dt);
    } else {
      let {x,z} = state.pos;
      let eye = state.vault?.slide?height+(.29-height)*Math.min(1,leap*1.8):height;
      let pitch = state.pitch+view.pitch;
      if (hideMotion) {
        const t = Math.max(0,Math.min(1,(now-hideMotion.start)/540));
        const ease = t*t*(3-2*t);
        const duck = steady ? 0 : pulse(t,0,me.hidden ? .36 : .58,1);
        x += (hideMotion.x-x)*(1-ease);
        z += (hideMotion.z-z)*(1-ease);
        eye = Math.max(.33,eye+(hideMotion.eye-eye)*(1-ease)-.21*duck);
        pitch -= .22*duck;
        if (t===1) hideMotion = null;
      }
      if (!steady) pitch-=.144*leap;
      if(motion && !steady){
        const force=Math.sin(motion.progress*Math.PI)**2;
        if(motion.kind==="push" || motion.kind==="pull") {pitch-=.13*force;eye-=.18*force;}
        if(motion.kind==="breach") {pitch+=.065*impact(motion)-.024*force;eye-=.15*force;}
      }
      const lean=!survivor && !me.activity?peek():0;
      if(lean){
        const pos=resolveMove(x+Math.cos(state.yaw)*lean*.35,z-Math.sin(state.yaw)*lean*.35,false,layout);
        x=pos.x;z=pos.z;
      }
      scene.setPose(x,z,state.yaw,pitch,eye,view.roll-lean*.08);
    }

    if (!me.caught && !me.activity && now - state.lastSend > 50) {
      state.lastSend = now;
      net.playerState({ x: state.pos.x, z: state.pos.z, yaw: state.yaw, sprint: result.sprint && result.moving, flashlight: survivor && state.flashlightOn && !me.hidden, beamYaw: state.yaw, pitch: state.pitch, crouching: survivor && isCrouching(), tablet: survivor && state.tabletOpen });
    }

    hud.updateRadar(now);
    hud.pointToSignal(now);

    if (survivor && state.room) {
      const monster = state.room.players.find((player) => player.role === "monster");
      if (monster && monster.x !== null && monster.z !== null && !me.caught) {
        const distance = Math.hypot(monster.x - state.pos.x, monster.z - state.pos.z);
        if (distance < 14 && now >= state.nextBeat) {
          heartbeat(distance);
          state.nextBeat = now + 420 + distance * 55;
        }
      }
    }
    $("#lock-hint").hidden = pad.active || isTouch || document.pointerLockElement === canvas;
  } else {
    $("#lock-hint").hidden = true;
    getScene().hands(dt,0,false,false,false);
    if (state.phase === "lobby") getScene().titlePose(now);
    else if(state.phase==="won" && Number.isFinite(escapeStart) && !steady){
      const t=Math.min(1,(now-escapeStart)/1400);
      const u=t*t*(3-2*t);
      getScene().setPose(0,-43.8-u*3.55,0,-.09*(1-t),1.56+.05*Math.sin(t*19));
    }
  }

  if (!document.hidden && (!state.paused || getScene().scaring) && now - state.lastRender >= (active || getScene().scaring || now-escapeStart<1400 ? 0 : 100)) {
    const scene = getScene();
    if (isTouch && active) {
      if (skipDraw) return;
      const interval = 1000 / 60;
      nextTouchRender = Math.max(nextTouchRender, now - interval / 2) + interval;
    } else nextTouchRender = 0;
    const elapsed = (now - state.lastRender) / 1000;
    if(active && !options.scale){
      const scale=quality.sample(elapsed*1000,scene.renderScale);
      if(scale!==scene.renderScale)scene.setRenderScale(scale);
    }
    review?.update(now,Math.min(.05, elapsed));
    scene.update(active ? (isTouch ? Math.min(.05, elapsed) : dt) : Math.min(.15, elapsed));
    scene.render();
    meter(now,options.metrics && !state.paused && state.phase==="playing",state.tabletOpen);
    state.lastRender = now;
  }
}

export function startLoop(): void {
  meter=createMeter(socket,$(".connection"),$("#camera-feed"));
  requestAnimationFrame(frame);
}
