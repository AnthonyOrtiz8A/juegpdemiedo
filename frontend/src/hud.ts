import {pad} from "./padAxes";
import { REVIEW_CODE } from "../../shared/room";
import { GATE_HITS, GATE_HIT_MS } from "../../shared/intro";
import { coreHint } from "./protocol";
import { safeClues, airParts, cargoParts, pumpParts, humidTunnel, BIO_Z, colors, flights, stairAt, zone, floorNames, BIO, PSY, ROOF, PAD, DRAIN, documents } from "../../shared/expansion";
import { placeOf,stationAt, ADRENALINE, DASH_COOLDOWN, SCARE_COOLDOWN, JAM_COOLDOWN, LAB, WEST_EDGE, EXIT_POINT, EXIT_RADIUS, PRACTICE_LEVELS, type TurnReport, doorKey, PICKUP_LABELS, PARTS, SCARE_MS, powered, roomName, wardAt, yawTo, BASE_EDGE, LANDING, MAX_LIVES, SECURITY_CAMERAS, wrapAngle } from "../../shared/map";
import { $, drawIcons, isTouch, shell } from "./dom";
import { getScene } from "./runtime";
import { items, itemOrder, ownedItems, itemAction } from "./inventory";
import { state } from "./state";
import type { InteractionTarget } from "./state";
import type { GamePhase, PlayerView, Role, RoomView } from "./types";

let lastToastTimer = 0;
let fearTimer = 0;

export { PICKUP_LABELS };

export function setText(element: HTMLElement, value: string): void {
  if (element.textContent !== value) element.textContent = value;
}

export function safeText(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]!);
}

export function showToast(message: string, duration = 2800): void {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(lastToastTimer);
  lastToastTimer = window.setTimeout(() => toast.classList.remove("visible"), duration);
}

export function showFear(message: string): void {
  setText($("#fear-copy"), message);
  const flash = $("#fear-flash");
  flash.classList.remove("visible");
  void flash.offsetWidth;
  flash.classList.add("visible");
  getScene().triggerFear();
  window.clearTimeout(fearTimer);
  shell.classList.add("scaring");
  fearTimer = window.setTimeout(() => {
    flash.classList.remove("visible");
    shell.classList.remove("scaring");
  }, SCARE_MS);
}

export function updateJoinButton(): void {
  const local = $<HTMLInputElement>("#room-code").value === REVIEW_CODE;
  $<HTMLButtonElement>("#join-room").disabled = !!state.room || (!state.connected && !local);
}

export function updateConnection(isConnected: boolean): void {
  state.connected = isConnected;
  shell.classList.toggle("reconnecting", !isConnected && !!state.room);
  setText($("#connection-label"), isConnected ? "SERVIDOR EN LÍNEA" : "SIN CONEXIÓN");
  document.querySelector(".connection")?.classList.toggle("offline", !isConnected);
  $<HTMLButtonElement>("#solo").disabled = !isConnected || state.room !== null;
  $<HTMLButtonElement>("#create-room").disabled = !isConnected || state.room !== null;
  updateJoinButton();
}

export function setPauseOverlay(paused: boolean): void {
  $("#pause-overlay").hidden = !paused;
  if (!paused) return;
  const practice = state.room?.practice;
  $("#test-tools").hidden=!state.room?.review;
  $("#pause-tip").hidden=!!state.room?.review;
  if(state.room?.review){
    setText($("#pause-title"),"PRUEBAS · 35699");
    setText($("#pause-note"),"Partida privada en pausa · Celador inmóvil · Sin logros");
    return;
  }
  setText($("#pause-title"), practice ? "EN PAUSA" : "MENÚ DE PARTIDA");
  setText($("#pause-note"), practice ? "Práctica · " + PRACTICE_LEVELS[practice].label + " · El tiempo se ha detenido." : (state.room?.botDifficulty?"Todos contra el bot · "+PRACTICE_LEVELS[state.room.botDifficulty].label+" · ":"")+"La partida en línea sigue en curso.");
  setText($("#pause-tip"), state.me?.role==="monster"
    ? "Sigue las pisadas. Si una linterna te paraliza, usa el apagón para liberarte."
    : "Mantén la linterna apuntada al celador para detenerlo. Revisa el diario (J) para encontrar los informes y activar el generador.");
}

export function setTabletOverlay(open: boolean): void {
  $("#tablet-overlay").hidden = !open;
  if (open) {
    $("#toast").classList.remove("visible");
    setText($("#tablet-battery"), state.me?.caught ? "OBS" : Math.ceil(state.me?.battery ?? 0)+"%");
  }
  shell.classList.toggle("tablet-on", open);
}

export function setCameraZoom(zoom: boolean): void {
  state.zoom = zoom;
  getScene().setZoom(zoom,!state.tabletOpen);
  $("#camera-zoom").setAttribute("aria-pressed",String(zoom));
}

export function updateSignal(){
  const broken = state.room?.broken??[];
  $("#signal").hidden=!broken.includes(state.tabletCam);
  $("#tablet-overlay").classList.toggle("offline",!$("#signal").hidden);
  document.querySelectorAll("#camera-list button").forEach((btn,i)=>btn.classList.toggle("broken",broken.includes(i)));
}

function floorLabel(x:number){
  if(stairAt(x))return "Escaleras";
  if(zone(x))return floorNames[zone(x)];
  return x>=LANDING?"P2":x<=LAB.landing?"Lab −2":x<WEST_EDGE?"Sótano":"P1";
}

export function selectCamera(index: number): void {
  const count = SECURITY_CAMERAS.length;
  state.tabletCam = (index+count)%count;
  state.pan = state.tilt = 0;
  setCameraZoom(false);
  updateSignal();
  const cam = SECURITY_CAMERAS[state.tabletCam];
  setText($("#tablet-cam-label"),cam.label);
  setText($("#tablet-floor"),floorLabel(cam.x)+"  /  CAM 0"+(state.tabletCam+1));
  document.querySelectorAll("#camera-list button").forEach((button,i)=>
    button.setAttribute("aria-pressed", String(i===state.tabletCam)));
}

export function setEndScreen(phase: GamePhase, message: string, report: TurnReport): void {
  const monster = state.me?.role === "monster";
  const win = monster ? phase === "lost" : phase === "won";
  setText($("#end-result"), win ? "VICTORIA" : "DERROTA");
  setText($("#end-title"), monster ? win ? "NADIE ESCAPÓ" : "SE TE ESCAPARON" : win ? "A SALVO" : "FIN DEL TURNO");
  setText($("#end-copy"), message);
  const stats = $("#turn-report");
  stats.replaceChildren();
  const time = Math.floor(report.seconds / 60) + ":" + String(report.seconds % 60).padStart(2,"0");
  for (const [key,value] of [["Duración",time],["Objetos",report.collected],["Curas",report.heals],["Sustos",report.scares]]) {
    const group=document.createElement("div");
    const term=document.createElement("dt"), count=document.createElement("dd");
    term.textContent=String(key); count.textContent=String(value);
    group.append(term,count);
    stats.append(group);
  }
  $("#replay").hidden = !state.room?.practice || !!state.room.review;
  setText($("#return-lobby"), state.room?.review?"VOLVER AL VISOR":"VOLVER A LA SALA");
  setText($("#replay"), win ? "JUGAR DE NUEVO" : "REINTENTAR");
  $("#end-screen").hidden = false;
}

export function pointToSignal(now: number): void {
  const {signal,me,room,pos} = state;
  const marker = $("#team-signal");
  if (!signal || !room || !me || state.tabletOpen || me.caught || now >= signal.until) {
    if (!marker.hidden) marker.hidden = true;
    return;
  }
  const sender = room.players.find(p=>p.id===signal.from);
  const help=signal.kind==="help";
  if (!sender || sender.caught || (help && !sender.injured) ||
      (signal.pickupId && !room.pickups.some(p=>p.id===signal.pickupId))) {
    state.signal=undefined;
    marker.hidden=true;
    return;
  }
  const x=help ? sender.x ?? signal.x : signal.x;
  const z=help ? sender.z ?? signal.z : signal.z;
  const dx=x-pos.x, dz=z-pos.z;

  const floor=floorLabel(x)===floorLabel(pos.x)?"":" · "+floorLabel(x);
  const name=sender===me?"Tú":sender.name;
  const label=signal.kind==="help"?"Ayuda":signal.kind==="meet"?"Reunión":PICKUP_LABELS[signal.kind];
  const meters=zone(x)===zone(pos.x)?Math.round(Math.hypot(dx,dz)):0;
  if (marker.hidden) marker.hidden=false;
  marker.classList.toggle("help",help);
  const arrow = $("#team-signal svg");
  arrow.style.visibility=meters<1?"hidden":"";
  arrow.style.transform="rotate("+wrapAngle(state.yaw-yawTo(dx,dz))+"rad)";
  setText($("#team-signal span"),name+" · "+label+floor+(meters?" · "+meters+" m":""));
}

export function updateRadar(now: number): void {
  const ring = $("#sound-radar");
  const {me,room,pos} = state;
  let direction = state.sound.yaw;
  let level = now < state.sound.until ? "noise" : "";
  if (me?.role === "survivor" && level) {
    const d=state.sound.distance??Infinity;
    level=d<=5?"near":d<=11?"mid":d<22?"far":"";
  }
  if (!me || me.caught || me.respawning || state.tabletOpen) level = "";
  if (ring.dataset.level !== level) ring.dataset.level = level;
  if (level) $("#bearing-arrow").style.transform = "rotate("+wrapAngle(state.yaw-direction)+"rad)";
}

export function renderLobby(next: RoomView, localId: string | undefined): void {
  $("#setup-screen").hidden = false;
  $("#lobby-panel").hidden = false;
  $("#game-hud").hidden = true;
  $("#lobby-code").textContent = next.code;
  setText($("#lobby-mode"),next.mode==="extended"?"Con extensiones · "+documents(next.players.length)+" informes · 3 salidas":"Original · 2 informes");
  $("#lobby-list").innerHTML = next.players.map((player, index) => `
    <div class="lobby-person"><span class="person-index">${String(index+1).padStart(2,"0")}</span><b>${safeText(player.name)}</b><span class="ready-mark">${player.id === next.hostId ? "ANFITRIÓN" : "CONECTADO"}</span></div>
  `).join("");
  const isHost = next.hostId === localId;
  const select = $<HTMLSelectElement>("#monster-player");
  const canChoose = isHost && next.players.length > 1;
  $("#monster-choice").hidden = !canChoose;
  const selected = select.value;
  select.replaceChildren(new Option("Aleatorio", ""),new Option("Todos contra el bot","bot"));
  if (canChoose) {
    next.players.forEach((p,i) => select.add(new Option(
      String(i+1).padStart(2,"0")+" · "+p.name+(p.id===localId ? " (tú)" : ""), p.id
    )));
    if (selected==="bot" || next.players.some(p => p.id === selected)) select.value = selected;
    else if (selected) showToast("El jugador elegido salió. Se activó el sorteo.");
  }
  select.onchange=()=>{ $("#bot-choice").hidden=!canChoose || select.value!=="bot"; };
  $("#bot-choice").hidden=!canChoose || select.value!=="bot";
  $<HTMLButtonElement>("#start-game").disabled = !isHost;
  setText($("#start-game span"), next.players.length === 1 ? "PRACTICAR SOLO" : "EMPEZAR PARTIDA");
  setText($("#waiting-note"), next.players.length < 2 ? "Practica contra el celador o espera a tus amigos." : isHost ? `${next.players.length} jugadores en sala.` : "Esperando a que el anfitrión empiece.");
}

export function applyRoleLayout(role: Role): void {
  const roleStamp = $("#role-stamp");
  roleStamp.dataset.role = role;
  roleStamp.innerHTML = role === "monster" ? `<i data-lucide="flame"></i><span>EL MONSTRUO</span>` : `<i data-lucide="users"></i><span>SUPERVIVIENTE</span>`;
  roleStamp.classList.toggle("monster-role", role === "monster");
  drawIcons();
  $("#objective").innerHTML = role === "monster" ? `SIGUE EL RUIDO <b>NO DEJES QUE ESCAPEN</b>` : "";
  $("#desktop-controls").innerHTML = role === "monster" ? `<span>WASD MOVER</span><span>SHIFT ENCARRE</span><span>F FURIA</span><span>R APAGÓN</span><span>Q ASUSTAR</span><span>Z / U ASOMARSE</span><span>E REGISTRAR</span>` : `<span>WASD MOVER</span><span>SHIFT CORRER</span><span>C AGACHARSE</span><span>E INTERACTUAR</span><span>ESPACIO SALTAR</span><span>RUEDA CAMBIAR OBJETO</span>`;
  document.querySelector<HTMLElement>(".action-controls")!.hidden = false;
  $("#parts-held").hidden = true;
  $("#progress-parts").hidden = $("#route-hint").hidden = role === "monster";
  $("#signal-button").hidden = true;
  $("#inventory").hidden = $("#use-button").hidden = role === "monster";
  $("#give-button").hidden = true;
  $("#crouch-button").hidden = role === "monster";
  document.querySelector<HTMLElement>(".battery-chip")!.hidden = role === "monster";
  document.querySelector<HTMLElement>(".lives-chip")!.hidden = role === "monster";
  $("#vault-button").hidden = role === "monster";
  $("#sprint-button").hidden = !isTouch && role !== "monster";
  $("#rage-button").hidden = role !== "monster";
  $("#jam-button").hidden = role !== "monster";
  $("#scare-button").hidden = role !== "monster";
  $<HTMLButtonElement>("#sprint-button").title = role === "monster" ? "Encarre (Shift)" : "Correr";
  getScene().setRole(role);
}

export function updateVitals(me: PlayerView): void {
  setText($("#lives-value"), `${me.lives}/${MAX_LIVES}`);
  $("#lives-value").classList.toggle("low", me.lives <= 1);
  if (state.tabletOpen) {
    setText($("#tablet-battery"),me.caught?"OBS":Math.ceil(me.battery)+"%");
    $("#tablet-battery").classList.toggle("low", me.battery<20);
  }
  setText($("#battery-value"), `${Math.ceil(me.battery)}%`);
  $(".battery-chip").classList.toggle("low", me.battery <= 15);
  $("#battery-fill").style.transform = `scaleX(${me.battery / 100})`;
}

export function updateStatus(me: PlayerView, room: RoomView): void {
  const carriedById = me.carriedBy;
  const carryingId = me.carrying;
  const carrier = carriedById ? room.players.find((player) => player.id === carriedById) : undefined;
  const carried = carryingId ? room.players.find((player) => player.id === carryingId) : undefined;
  let status = "";
  if (me.caught) status = me.lives===0?"SIN VIDAS · PUEDEN REANIMARTE EN EL SÓTANO":"A SALVO EN URGENCIAS";
  else if (carried?.caught) status = "DESFIBRILADOR · SÓTANO −1 · AL FONDO DE TALLER";
  else if (me.safe) status = "REAPARICIÓN SEGURA · EL MONSTRUO NO PUEDE ASUSTARTE";
  else if (me.hidden) status = me.hideKind === "bed" ? "ESCONDIDO BAJO LA CAMA · E PARA SALIR" : "ESCONDIDO EN EL ARMARIO · E PARA SALIR";
  else if (me.carriedBy) status = `${carrier?.name ?? "Alguien"} TE ESTÁ LLEVANDO · ESPERA`;
  else if (me.carrying) status = `LLEVANDO A ${carried?.name ?? "ALGUIEN"} · -20% VELOCIDAD · E PARA DEJAR`;
  else if (me.exhausted) status="SIN ALIENTO · RECUPERA FUERZAS";
  else if (me.injured) status = me.medkits ? "TOBILLO TORCIDO · BOTIQUÍN (H)" : room.practice ? "TOBILLO TORCIDO · BUSCA UN BOTIQUÍN" : isTouch ? "TOBILLO TORCIDO · TOCA AYUDA" : "TOBILLO TORCIDO · PIDE AYUDA (T)";
  else if (me.role === "monster" && room.pushed) status="ATURDIDO POR EL EMPUJÓN";
  else if (me.role === "monster" && room.monsterStunned) status = room.flareActive
    ? "BENGALA · APAGÓN BLOQUEADO"
    : room.monsterJamReadyIn ? "LA LUZ TE PARALIZA" : isTouch ? "TOCA APAGÓN PARA LIBERARTE" : "PULSA R PARA LIBERARTE";
  else if (me.role === "monster" && room.monsterDashing) status = "ENCARRE ACTIVO · CORRES EN CUATRO PATAS";
  else if (me.role === "monster" && room.flashlightJammed) status = room.flashlightFlicker ? "APAGÓN · LAS LINTERNAS PARPADEAN" : "APAGÓN ACTIVO · LINTERNAS APAGADAS";
  else if (room.flashlightFlicker) status = "INTERFERENCIA · LA LINTERNA PARPADEA";
  else if (room.extra && !room.flashlightJammed && humidTunnel(state.pos) && state.flashlightOn && me.role==="survivor" && me.battery>0) status = "HUMEDAD · LINTERNA INESTABLE";
  else if (room.flashlightDisabled) status = "INTERFERENCIA · TU LINTERNA SE APAGÓ";
  else if (me.role === "survivor" && me.battery <= 0) status = "SIN CARGA · BUSCA UNA BATERÍA";
  else if (me.role === "survivor" && room.monsterStunned && !me.hidden) status = "CELADOR INMOVILIZADO";
  else if (me.role === "survivor" && me.battery <= 15) status = "BATERÍA BAJA";
  if (room.adrenalineIn) {
    const hint=room.rescueId ? (isTouch?"ACÉRCATE Y TOCA EMPUJAR":"ACÉRCATE Y PULSA E") : "RESISTENCIA ∞";
    status="ADRENALINA "+Math.ceil(room.adrenalineIn/1000)+" s · "+hint;
  }
  const statusLine = $("#status-line");
  statusLine.hidden = status === "";
  setText(statusLine, isTouch ? status.replace("E PARA SALIR", "TOCA LA MANO PARA SALIR").replace("E PARA DEJAR", "TOCA LA MANO PARA DEJAR").replace("BOTIQUÍN (H)", "ELIGE BOTIQUÍN Y TOCA CURARTE") : status);
}

export function updateInteractionPrompt(target: InteractionTarget | null): void {
  const prompt = $("#interaction-prompt");
  prompt.hidden = !target;
  if (target) {
    const hint = pad.active
      ? (pad.playStation ? {SPACE:"✕",Q:"R2",E:"□"} : {SPACE:"A",Q:"RT",E:"X"})[target.action]
      : isTouch ? ({ SPACE: "↑", Q: "ATAQUE", E: "MANO" } as const)[target.action] : target.id.startsWith("aed") || target.job?.kind==="revive" ? "CLIC / E" : target.action === "SPACE" ? "ESPACIO" : target.action === "Q" ? "Q" : "E";
    setText($("#interaction-key"),hint);
    setText($("#interaction-label"), target.label);
  }
  $<HTMLButtonElement>("#interact-button").classList.toggle("contextual", Boolean(target?.reachable && target.action === "E"));
  $<HTMLButtonElement>("#vault-button").classList.toggle("contextual", Boolean(target?.reachable && target.action === "SPACE"));
  $<HTMLButtonElement>("#scare-button").classList.toggle("contextual", Boolean(target?.reachable && target.action === "Q"));
}

const controlNames: Record<string,string> = {
  signal:"Señalar",give:"Dar",use:"Usar",crouch:"Agachar",
  rage:"Furia",interact:"Mano",jam:"Apagón",scare:"Asustar",sprint:"Correr",vault:"Saltar",
};

export function initControls(): void {
  for (const [key,name] of Object.entries(controlNames)) {
    const button = $<HTMLButtonElement>("#"+key+"-button");
    const label = document.createElement("span");
    label.className = "action-name";
    label.textContent = name;
    const timer = document.createElement("b");
    timer.className = "action-time";
    button.append(label,timer);
  }
  const key = document.createElement("kbd");
  key.className="key-label";
  $("#signal-button").append(key);
  if (isTouch) $(".action-controls").append($("#sprint-button"),$("#vault-button"),$("#use-button"));
  else $(".action-controls").append($("#sprint-button"));
}

function control(id: string, enabled: boolean, ms=0, total=1, name=controlNames[id]): void {
  const selector = "#"+id+"-button";
  const button = $<HTMLButtonElement>(selector);
  const cooling = ms>0;
  if (button.disabled !== (!enabled || cooling)) button.disabled = !enabled || cooling;
  button.classList.toggle("cooling",cooling);
  setText($(selector+" .action-name"),name);
  const seconds = cooling ? (ms>1000 ? Math.ceil(ms/1000) : (Math.ceil(ms/100)/10).toFixed(1))+"s" : "";
  setText($(selector+" .action-time"),seconds);
  if (cooling) button.style.setProperty("--progress",Math.round((1-ms/total)*100)+"%");
  const title = name + (cooling ? " · "+seconds : "");
  if (button.getAttribute("aria-label")!==title) button.setAttribute("aria-label",title);
}

export function updateInventory(me: PlayerView, room: RoomView, friend: boolean): void {
  const owned = ownedItems(me);
  if (!owned.includes(state.selectedItem)) state.selectedItem = "flashlight";
  const selected = state.selectedItem;
  for (const id of itemOrder) {
    const slot = $("#slot-" + id);
    const index = owned.indexOf(id);
    if (slot.hidden !== (index < 0)) slot.hidden = index < 0;
    const icon = $("#use-" + id);
    if (icon.hidden !== (id !== selected)) icon.hidden = id !== selected;
    if (index < 0) continue;
    const pressed = String(id === selected);
    if (slot.getAttribute("aria-pressed") !== pressed) slot.setAttribute("aria-pressed", pressed);
    setText($("#slot-" + id + " kbd"), String(index + 1));
    const count = id === "adrenaline" ? me.doses : id === "flashbang" ? me.flashbangs : id === "flare" ? me.flares : id === "medkit" ? me.medkits : 0;
    setText($("#slot-" + id + " b"), count ? "×" + count : "");
  }
  $("#slot-flashlight").classList.toggle("lit", state.flashlightOn && me.battery > 0 && !room.flashlightDisabled && !me.hidden && !me.activity);
  const action = itemAction(selected, me, state.flashlightOn, room.flashlightDisabled, friend);
  const free = !me.activity && !me.caught && !me.respawning && !me.carriedBy && (!me.hidden || selected === "tablet") &&
    !state.tabletOpen && !state.paused && !state.vault;
  const cooldown = selected === "adrenaline" ? room.adrenalineIn ?? 0 : selected === "flare" || selected==="flashbang" ? room.flareReadyIn : 0;
  control("use", free && action.enabled, cooldown, selected==="adrenaline" ? ADRENALINE.duration : 4000, action.name);
  const title = items[selected].name + " · " + action.name;
  if ($("#use-button").title !== title) $("#use-button").title = title;
  // Un herido puede optar por entregar su botiquín en vez de usarlo.
  const showGive = selected === "medkit" && me.injured && room.players.length >= 3;
  if ($("#give-button").hidden === showGive) $("#give-button").hidden = !showGive;
  if (showGive) control("give", free && !me.hidden && friend && !me.carrying);
}

export function updateControls(me: PlayerView, room: RoomView, canJump: boolean): void {
  const target = state.currentTarget;
  const monster = me.role==="monster";
  const active = !me.activity && !me.caught && !me.respawning && !me.carriedBy && !state.tabletOpen && !state.paused;
  const free = active && !me.hidden && !state.vault;
  const ready = free && !(monster && room.monsterStunned);
  const doorId=target?.kind==="door" ? target.obstacle?.id : undefined;
  const card=doorId && doorKey(doorId,!!room.extra);
  const unavailable=(!!doorId && !monster && room.blocked.includes(doorId)) ||
    (!!card && !room.cards.includes(card));
  const usable = !unavailable && active && !!target?.reachable && target.action==="E" && (!monster || !room.monsterStunned);
  const verb = usable && target ? target.label.split(" ")[0] : controlNames.interact;
  control("interact",usable,0,1,verb === "Esconderse" ? "Ocultar" : verb === "Registrar" ? "Revisar" : verb);
  control("sprint",ready && !me.exhausted && !me.injured,monster?room.monsterDashReadyIn:0,DASH_COOLDOWN,monster?"Impulso":"Correr");
  if (monster) {
    const alert=room.shift.exitIn>=0 || !!(room.extra && (room.extra.heliIn>=0 || room.extra.done.includes("chains")));
    control("rage",ready && alert && !room.rageUsed,room.rageIn,8000);
    const gate=room.gateHits!==undefined;
    setText($("#objective"),gate ? "ROMPE LA COMPUERTA · "+room.gateHits+"/"+GATE_HITS : room.rageIn ? "FURIA · "+Math.ceil(room.rageIn/1000)+" s" :
      alert && !room.rageUsed ? "FURIA DISPONIBLE" : "IMPIDE LA HUIDA");
    control("scare",ready && !room.blindIn && !!target?.reachable && target.action==="Q",room.monsterScareReadyIn,gate?GATE_HIT_MS:SCARE_COOLDOWN,gate?"Golpear":controlNames.scare);
    control("jam",free && !room.pushed && !room.flareActive,room.monsterJamReadyIn,JAM_COOLDOWN);
  } else {
    const team = !room.practice && room.players.length >= 3;
    const signal = $("#signal-button");
    if (signal.hidden === team) signal.hidden = !team;
    if (team) setText($("#signal-button .key-label"), isTouch ? "" : "T");
    if (team) control("signal", !me.activity && !me.caught && !me.respawning && !state.paused,
      Math.max(0,state.signalReady-performance.now()),2500,me.injured?"Ayuda":target?.pickupId?"Marcar":"Reunir");
    control("vault",free && canJump,0,1,target?.label.startsWith("Deslizar")?"Bajar":"Saltar");
    control("crouch",free);
  }
  $("#energy").hidden=monster || me.stamina>=100;
  $<HTMLProgressElement>("#energy progress").value=me.stamina;
  $("#energy").classList.toggle("empty",me.exhausted);
  $("#activity").hidden=!me.activity;
  if(me.activity){
    setText($("#activity span"),({push:"Empujando mueble",pull:"Retirando mueble",breach:"Derribando puerta",camera:monster?"Rompiendo cámara":"Reparando cámara"})[me.activity.kind]);
  }
  const upstairs = state.pos.x >= LANDING;
  const ward = wardAt(state.pos.x,state.pos.z);
  const level = state.pos.x<=LAB.landing?"−2  ·  LABORATORIO 02":state.pos.x<LAB.top?"ESCALERAS  ·  LABORATORIO":state.pos.x<WEST_EDGE?"−1  ·  SERVICIOS":ward ? roomName(ward).toUpperCase() : upstairs ? "02  ·  CIRUGÍA" :
    state.pos.x>BASE_EDGE ? "ESCALERAS" : "01  ·  URGENCIAS";
  const section=zone(state.pos.x);
  setText($("#level-name"),floorNames[section] ?? (room.extra ? level.replace("02  ·  CIRUGÍA","+1 · CIRUGÍA").replace("01  ·  URGENCIAS","0 · URGENCIAS") : level));
  if (!monster) {
    const {panel} = room;
    const found = {...panel};
    for (const p of room.players) for (const k of PARTS) found[k] += p.parts[k];
    const own = PARTS.filter(k=>me.parts[k]).map(k=> k==="switch" ? "Switch ×"+me.parts[k] : k==="cable" ? "Cable" : "Palanca");
    const bag = $("#parts-held");
    for(const key of room.cards) own.push(colors[key][0].toUpperCase()+colors[key].slice(1));
    const cargo=cargoParts.filter(part=>room.extra?.carriers?.[part.id]===me.id);
    if(cargo.length)own.push(cargo.length===1?cargo[0].name:"Equipo ×"+cargo.length);
    bag.hidden = isTouch || !own.length;
    setText(bag, "Llevas " + own.join(" · "));
    const ready = room.shift.exitIn>=0;
    const bars=$("#progress-parts").children;
    const installed=panel.lever+panel.cable+panel.switch;
    const total=found.lever+found.cable+found.switch;
    for(let i=0;i<bars.length;i++){
      const color=i<installed?"installed":i<total?"found":"";
      if(bars[i].className!==color) bars[i].className=color;
    }
    const survivors=room.players.filter(p=>p.role==="survivor" && !p.caught);
    const looseReport=room.pickups.find(p=>p.kind==="report-a" || p.kind==="report-b");
    const reportOnFloor=looseReport?"Recoge "+PICKUP_LABELS[looseReport.kind]+" · "+placeOf(looseReport):"";
    const ex=room.extra;
    if(ex){
      const has=(key:string)=>ex.done.includes(key);
      const notes=room.shift.notes;
      const route=$<HTMLSelectElement>("#route-choice").value;
      const core=ex.core;
      if(core && (core.operator || route==="core")){
        setText($("#objective"),core.operator?"ÚLTIMO TURNO · "+(core.solo?"Contención":"A salvo "+core.saved.length):"ÚLTIMO TURNO · Tarjetas "+core.digits.length+"/3 · Fusibles "+core.fuses+"/2");
        setText($("#route-hint"),coreHint(core));
        return;
      }
      const air=route==="air",drain=route==="drain";
      const destination=air?(ex.heliIn>=0?PAD:null):drain?(has("sluice")?DRAIN:null):ready?EXIT_POINT:null;
      const atExit=destination?survivors.filter(p=>!p.respawning && p.x!==null && p.z!==null &&
        Math.hypot(p.x-destination.x,p.z-destination.z)<EXIT_RADIUS).length:0;
      const count=notes.filter(Boolean).length+"/"+notes.length;
      const installed=airParts.filter(p=>has(p.mount)).length;
      const valves=pumpParts.filter(p=>has(p.mount)).length;
      const heading=air?"HELIPUERTO":drain?"DESAGÜE":"URGENCIAS";
      const progress=destination?atExit+"/"+survivors.length+" en la salida":air?"Equipo "+installed+"/4 · Informes "+count:
        drain?"Válvulas "+valves+"/2 · "+(has("cutters")?"Cizalla ✓":"Clave "+(ex.safe?.filter(Boolean).length??0)+"/2"):
        "Informes "+count+" · Piezas "+total+"/5";
      setText($("#objective"),heading+" · "+progress);
      const powerHint=total<5?"Busca piezas para el generador · "+total+"/5":"Instala las piezas en el sótano";
      const card=(kind:string)=>{
        const item=room.pickups.find(p=>p.kind===kind);
        return "Tarjeta "+colors[kind]+(item?" · "+placeOf(item):"");
      };
      const report=notes.findIndex(n=>!n);
      const reportHint=reportOnFloor || (report===0&&!room.cards.includes("blue")?card("blue"):report===1&&!room.cards.includes("red")?card("red"):
        "Informe · "+["Archivo","Laboratorio +1","Psiquiatría +2","Contención −3"][report]);
      const gate=flights.find(f=>room.closed.includes(f.id) && Math.hypot(f.x-state.pos.x,f.z-state.pos.z)<3);
      const remaining=(air?airParts:pumpParts).filter(p=>!has(p.mount));
      const pending=remaining.find(p=>ex.carriers?.[p.id]===me.id)??remaining.find(p=>!has(p.id))??remaining[0];
      function partHint(){
        if(!pending)return "";
        if(has(pending.id))return (air?"Central −3":"Bombas −3")+" · Instalar "+pending.name;
        if("card" in pending && typeof pending.card==="string" && !room.cards.includes(pending.card))return card(pending.card);
        if(pending.id==="antenna-b" && !has("vault"))return "Abre el archivo de Psiquiatría";
        return pending.name+" · "+placeOf(stationAt(pending,ex));
      }
      const clue=safeClues.find(c=>!has(c.id));
      const hint=gate?(gate.id==="seal" && !core?.unlocked?"Control de acceso · Laboratorio −2":ex.disabled===gate.id?"Reja bloqueada · "+Math.ceil(ex.repairIn/1000)+" s":card(gate.key)):
        air?ex.heliIn>=0?"Sube a la H de la azotea":pending?partHint():!powered(panel)?powerHint:
          !room.cards.includes("white")?card("white"):report>=0?reportHint:"Llama por la radio de Contención −3":
        drain?has("sluice")?"Reúnanse tras la compuerta":has("chains")?(state.pos.z<BIO_Z-50 && section===BIO?
          (survivors.length===1?"Gira una válvula":"Giren las dos válvulas")+" · 8 s":"Cruza el laberinto"):
          pending?partHint():!powered(panel)?powerHint:!has("pump")?"Apaga las bombas en Contención":
          clue?"Clave · "+placeOf(stationAt(clue,ex)):!has("cutters")?"Abre la caja fuerte al oeste de Contención":
          ex.drainIn>0?"Drenando · "+Math.ceil(ex.drainIn/1000)+" s":"Corta las cadenas":
        ready?"Reúnanse en Urgencias":report>=0?reportHint:!powered(panel)?powerHint:"Introduce el código en Urgencias";
      setText($("#route-hint"),hint);
      return;
    }
    const atExit=ready ? survivors.filter(p=>!p.respawning && p.x!==null && p.z!==null &&
      Math.hypot(p.x-EXIT_POINT.x,p.z-EXIT_POINT.z)<EXIT_RADIUS).length : 0;
    setText($("#objective"), ready ? "EN LA SALIDA  "+atExit+"/"+survivors.length :
      "Palanca "+found.lever+"/1 · Cable "+found.cable+"/1 · Switch "+found.switch+"/3");
    const [a,b]=room.shift.notes;
    const hint = state.pos.x<LAB.top ? "Sube al sótano por la compuerta" : ready ? (room.shift.exitIn>0?"Regresa a Urgencias · salida norte":"Reúnanse en la salida") :
      reportOnFloor?reportOnFloor:
      !a && room.cards.includes("blue")?"Registra los cajones de Archivo · 01":
      !b && room.cards.includes("amber")?"Registra el Laboratorio · 02":
      !a || !b?"Busca las tarjetas · Diario "+(a||b?"1":"0")+"/2":
      total<5?"Busca piezas en las habitaciones":
      state.pos.x<WEST_EDGE?powered(panel)?"Introduce el código en el generador":"Instala las piezas en el generador":
      "Baja por Mantenimiento o Morgue";
    setText($("#route-hint"),hint);
  }
}
