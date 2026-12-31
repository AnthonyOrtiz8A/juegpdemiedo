import type {EscapeRoute,Evacuee} from "../../shared/book";
import {profile} from "./profile";
import { expandSnapshot, snapshotVersion } from "../../shared/snapshot";
import type {Difficulty, TeamSignal, TurnReport} from "../../shared/map";
import {options} from "./preferences";
import { io, type Socket } from "socket.io-client";
import { spatialSound, playEffect, unlockAudio } from "./audio";
import { PICKUP_LABELS, showFear, showToast, updateConnection } from "./hud";
import { $, isTouch } from "./dom";
import { getScene } from "./runtime";
import { state } from "./state";
import type { GamePhase, PickupKind, RoomView } from "./types";

export interface ActionResult {
  ok: boolean;
  message?: string;
}

export interface SoundCue {
  yaw: number;
  distance: number;
  kind: string;
}

export interface CreakCue {
  yaw: number;
  distance: number;
}

export interface PickupFoundEvent {
  playerId: string;
  kind: PickupKind;
}

export interface InjuredEvent {
  playerId: string;
  name: string;
}

export interface HealedEvent {
  helperId: string;
  targetId: string;
  helper: string;
  target: string;
}

export interface HidingFoundEvent {
  name: string;
}

export interface FlareUsedEvent {
  flash?:boolean;
  playerId: string;
  fromX: number;
  fromZ: number;
  name: string;
  x: number;
  z: number;
}

export interface CarryEvent {
  carried: boolean;
  carrierId: string;
  targetId: string;
  carrier: string;
  target: string;
}

export interface JammedEvent {
  name: string;
  pulses?: number;
}

export interface DashedEvent {
  x: number;
  z: number;
  name: string;
}

export interface ScaredEvent {
  playerId: string;
  name: string;
  lives: number;
  out: boolean;
}

export interface CaughtEvent {
  playerId: string;
  name: string;
}

export interface GameEndEvent {
  route?:EscapeRoute;
  evacuees:Evacuee[];
  finale?:{name:string;operator:string;solo:boolean;result:string;saved:string[];winners?:string[]};
  report: TurnReport;
  phase: GamePhase;
  message: string;
}

export interface PlayerStatePayload {
  x: number;
  z: number;
  yaw: number;
  sprint: boolean;
  flashlight: boolean;
  beamYaw: number;
  pitch: number;
  crouching?: boolean;
  tablet: boolean;
}

export interface NetworkHandlers {
  onRoomUpdate(room: RoomView): void;
  onDisconnectReset(): void;
  resetInput(): void;
  onSoundCue(cue: SoundCue): void;
  onSoundCreak(cue: CreakCue): void;
  onGameEnd(event: GameEndEvent): void;
}

const envUrl = import.meta.env.VITE_SERVER_URL as string | undefined;
const endpoint = new URL(envUrl?.trim() || `${window.location.protocol}//${window.location.hostname}:3001`);
const socketPath = endpoint.pathname.replace(/\/+$/, "") ||
  (endpoint.hostname.endsWith(".vercel.app") ? "/api/game" : "/socket.io");
export function connectPlayer(owner=false): Socket {
  return io(endpoint.origin, {
    path: socketPath,
    addTrailingSlash: socketPath !== "/api/game",
    transports: ["websocket"],
    auth: { snapshot: snapshotVersion, profile:owner?profile:undefined },
    forceNew: true,
    timeout: 8000,
    reconnectionAttempts: Infinity,
    reconnectionDelayMax: 3500,
  });
}
export const socket = connectPlayer(true);

export function socketId(): string | undefined {
  return socket.id;
}

export const net = {
  createRoom(name: string, mode:import("../../shared/expansion").Mode, solo:boolean, acknowledge: (result: ActionResult) => void): void {
    socket.emit("room:create", {name,mode,solo}, acknowledge);
    socket.emit("profile:set",options.look);
  },
  joinRoom(code: string, name: string, acknowledge: (result: ActionResult) => void): void {
    socket.emit("room:join", {code,name}, acknowledge);
    socket.emit("profile:set",options.look);
  },
  startGame(level: Difficulty, monsterId: string | undefined, bot: boolean, acknowledge: (result: ActionResult) => void): void {
    socket.emit("game:start", {level, intro:true, monsterId, bot}, acknowledge);
  },
  returnToLobby(): void {
    socket.emit("room:lobby");
  },
  playerState(payload: PlayerStatePayload): void {
    socket.emit("player:state", payload);
  },
  adrenaline():void {
    socket.emit("action:adrenaline",(result:ActionResult)=>{
      if(!result.ok) return showToast(result.message ?? "No puedes usar adrenalina ahora.");
      getScene().reach(socket.id!,true,"heal");
      playEffect("syringe");
      showToast("Adrenalina · Corre sin cansarte y empuja al celador si atrapa a alguien.",3200);
    });
  },
  rescue(id:number):void {
    socket.emit("duel:rescue",id,(result:ActionResult)=>{
      if(result.ok) getScene().reach(socket.id!,true,"strike");
      else showToast(result.message ?? "El forcejeo terminó.");
    });
  },
  collect(id: string): void {
    socket.emit("action:collect", id, (result: ActionResult) => {
      if (!result.ok && result.message) showToast(result.message, 1350);
    });
  },
  work(kind:string,target:string): void {
    socket.emit("action:work",{kind,target},(r:ActionResult)=>{if(r.message) showToast(r.message);});
  },
  rage(): void {
    socket.emit("monster:rage",(r:ActionResult)=>{if(!r.ok) showToast("La Furia requiere corriente y solo se usa una vez.");});
  },
  door(id: string): void {
    socket.emit("action:door", id, (result: ActionResult) => {
      if (!result.ok && result.message) showToast(result.message,1400);
      if(result.ok && !state.room?.blocked.includes(id)) getScene().reach(socket.id!,true,"give");
    });
  },
  hide(id: string | undefined, acknowledge: (result: ActionResult) => void): void {
    socket.emit("action:hide", id ?? null, acknowledge);
  },
  give(targetId: string): void {
    socket.emit("action:give", { targetId });
  },
  heal(targetId: string): void {
    socket.emit("action:heal", { targetId });
  },
  carry(targetId: string, acknowledge: (result: ActionResult) => void): void {
    socket.emit("action:carry", { targetId }, acknowledge);
  },
  drop(acknowledge: (result: ActionResult) => void): void {
    socket.emit("action:drop", acknowledge);
  },
  repair(): void {
    socket.emit("action:repair", (result: ActionResult) => {
      if (result.ok) { playEffect("panel");getScene().reach(socket.id!,true,"switch"); }
      if (result.message) showToast(result.message,2400);
    });
  },
  vault(yaw: number, slide:boolean): void {
    socket.emit("action:vault", yaw, slide);
  },
  flare(): void {
    socket.emit("action:flare");
  },
  dash(acknowledge: (result: ActionResult) => void): void {
    socket.emit("monster:dash", acknowledge);
  },
  jam(acknowledge: (result: ActionResult) => void): void {
    socket.emit("monster:jam", acknowledge);
  },
  scare(targetId: string | undefined, acknowledge: (result: ActionResult) => void): void {
    socket.emit("monster:scare", { targetId }, acknowledge);
  },
};

export function bindNetwork(handlers: NetworkHandlers): void {
  const expire=()=>{
    handlers.onDisconnectReset();
    showToast("Terminó la reserva de tu plaza. Vuelve a entrar en la sala.",4500);
  };
  socket.on("room:expired",expire);
  socket.on("connect", () => {
    updateConnection(true);
    if(state.room && !socket.recovered) expire();
    else if(socket.recovered) showToast("Conexión recuperada.");
  });
  socket.on("disconnect", () => {
    handlers.resetInput();
    updateConnection(false);
    if (state.room) showToast("Reconectando… Tu plaza se reserva durante 45 segundos.",45000);
  });
  socket.on("team:signal",(signal: TeamSignal)=>{
    if(state.room?.phase!=="playing" || state.me?.role!=="survivor") return;
    state.signal = { ...signal, until:performance.now()+8500 };
    playEffect(signal.kind==="help" ? "help" : "signal");
  });
  socket.on("world:sound",({x,z,kind})=>{
    if(kind==="gateHit" || kind==="gateBreak")getScene().react("strike",state.me?.role==="monster");
    spatialSound(x,z,kind);
  });
  socket.on("escape:alarm",(message:string)=>{playEffect("evacuate");showToast(message,4400);});
  socket.on("equipment:notice",(message:string)=>showToast(message));
  socket.on("connect_error", () => updateConnection(false));
  socket.on("room:update", (room: RoomView) => handlers.onRoomUpdate(expandSnapshot(room)));
  socket.on("game:started", () => {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    unlockAudio();

  });
  socket.on("parts:received", (name: string) => showToast("Recibiste las piezas de " + name + ".",3200));
  socket.on("player:snap", (data: { x: number; z: number; lives?: number; yaw?:number }) => {
    if(data.yaw!==undefined) {
      state.yaw=data.yaw;
      state.pitch=0;
      handlers.resetInput();
    }
    if (data.lives !== undefined) {
      state.yaw = state.pitch = 0;
      showToast(data.lives === 1 ? "Te queda 1 vida." : "Te quedan " + data.lives + " vidas.", 3200);
    }
    state.pos.x = data.x;
    state.pos.z = data.z;
    state.vault = null;
  });
  socket.on("sound:cue", (cue: SoundCue) => handlers.onSoundCue(cue));
  socket.on("sound:creak", (cue: CreakCue) => handlers.onSoundCreak(cue));
  socket.on("pickup:found", (event: PickupFoundEvent) => {
    getScene().reach(event.playerId, event.playerId === socket.id);
    const player = state.room?.players.find((item) => item.id === event.playerId);
    if(state.room?.extra && ["blue","yellow","red","purple","white"].includes(event.kind)){
      showToast(PICKUP_LABELS[event.kind]+" · Acceso para todo el equipo",3000);
    } else if (event.kind==="blue" || event.kind==="amber") {
      showToast(PICKUP_LABELS[event.kind]+" · acceso a "+(event.kind==="blue"?"Archivo":"Laboratorio")+" para todo el equipo.");
    } else if ((event.kind==="report-a" || event.kind==="report-b") && state.me?.role==="survivor") {
      showToast(PICKUP_LABELS[event.kind]+" · Código guardado en el diario del equipo.");
    } else if (event.kind==="radio" && state.me?.role==="survivor") {
      showToast("Radios disponibles para el equipo. Ya pueden hablar a distancia.");
    } else if (event.kind === "tablet" && state.me?.role === "survivor") {
      showToast("Cámaras disponibles para todo el equipo. " + (isTouch ? "Elige Tableta y toca Cámaras." : "Pulsa Tab."),3200);
    } else {
      showToast((player?.name ?? "Alguien") + " recogió " + PICKUP_LABELS[event.kind] + ".");
    }
    const effect = ["switch","lever","cable","tablet"].includes(event.kind) ? "pickup" : "supply";
    if (event.playerId === socket.id) playEffect(effect);
    else if (player?.x != null && player.z != null && state.me?.role==="survivor") spatialSound(player.x,player.z,effect);
  });
  socket.on("player:injured", (event: InjuredEvent) => {
    showToast(event.playerId === socket.id ? "¡Te torciste el tobillo! Necesitas un botiquín." : `${event.name} se ha torcido el tobillo.`, 3400);
    if (event.playerId === socket.id) playEffect("injury");
  });
  socket.on("medkit:received", (name: string) => showToast(name + " te dio un botiquín."));
  socket.on("medkit:given", (name:string)=>{
    getScene().reach(socket.id!,true,"give");
    showToast("Le diste un botiquín a "+name+".");
  });
  socket.on("player:healed", (event: HealedEvent) => {
    getScene().reach(event.helperId,event.helperId===socket.id,"heal");
    if (socket.id===event.helperId || socket.id===event.targetId) playEffect("heal");
    showToast(event.helper === event.target ? `${event.helper} se curó el tobillo.` : `${event.helper} atendió a ${event.target}.`);
  });
  socket.on("hiding:found", (event: HidingFoundEvent) => showToast(`El monstruo abrió el refugio de ${event.name}.`));
  socket.on("hiding:open", ({ id }: { id: string }) => getScene().openRefuge(id));
  socket.on("hiding:searched", ({kind}: {kind: "bed" | "closet"}) => {
    showToast("Algo está registrando tu escondite…", 2000);
    if (kind === "closet") playEffect("search");
  });
  socket.on("flare:used", (event: FlareUsedEvent) => {
    getScene().reach(event.playerId,event.playerId===socket.id,"throw");
    getScene().addFlare(event.x, event.z, event.fromX, event.fromZ,event.flash);
    if(!event.flash)showToast(`${event.name} lanzó una bengala.`);
    spatialSound(event.x,event.z,"flare");
  });
  socket.on("player:carry", (event: CarryEvent) => {
    if (event.carried) {
      getScene().reach(event.carrierId,event.carrierId===socket.id,"give");
      if (event.targetId === socket.id) showToast(`${event.carrier} te está cargando. No puedes moverte.`, 3200);
      else if (event.carrierId === socket.id && state.room?.players.find(p=>p.id===event.targetId)?.caught) showToast("Deja el cuerpo junto al desfibrilador · Sótano −1, al fondo de Taller",4500);
      else if (event.carrierId === socket.id) showToast(`Cargas a ${event.target}. Vas un 20% más lento. Usa Soltar para dejarlo.`, 3200);
      else showToast(`${event.carrier} está cargando a ${event.target}.`);
      if (event.targetId === socket.id || event.carrierId === socket.id) playEffect("carry");
    } else {
      if (event.targetId === socket.id) showToast(`${event.carrier} te ha dejado en el suelo.`, 2400);
      else if (event.carrierId === socket.id) showToast(`Has dejado a ${event.target}.`, 2000);
    }
  });
  socket.on("monster:jammed", (event: JammedEvent) => {
    showToast(event.name === state.me?.name ? `Las linternas parpadean durante 5 s. Avanza entre destellos.` : "Las linternas parpadean. El monstruo está cerca.", 3200);
    getScene().react("jam",state.me?.role==="monster");
    playEffect("jam");
  });
  socket.on("monster:dashed", (event: DashedEvent) => {
    if (event.name === state.me?.name) showToast("Encarre activo. Eres más rápido que los supervivientes.", 2200);
    else showToast("Algo acelera en la oscuridad.", 1800);
    spatialSound(event.x,event.z,"dash");
  });
  socket.on("player:scared", (event: ScaredEvent) => {
    getScene().react("strike",state.me?.role==="monster");
    if (event.playerId === socket.id) {
      $<HTMLDialogElement>("#options").close();
      state.flashlightOn = true;
      state.yaw = state.pitch = 0;
      state.selectedItem = "flashlight";
      showFear(event.out ? "SIN VIDAS" : "");
      if(!event.out)playEffect("scare");
    } else {
      showToast(event.out ? `${event.name} se quedó sin vidas.` : `${event.name} fue asustado. Le quedan ${event.lives} vidas.`, 2800);
      if(!event.out)playEffect("distantScare");
    }
  });
  socket.on("game:caught", (event: CaughtEvent) => {
    showToast(event.playerId === socket.id ? "El monstruo te atrapó." : `${event.name} fue atrapado.`, 3200);
    playEffect("distantScare");
  });
  socket.on("game:end", (event: GameEndEvent) => handlers.onGameEnd(event));
}
