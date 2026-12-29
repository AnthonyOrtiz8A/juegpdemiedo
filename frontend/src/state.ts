import type { Item } from "./inventory";
import type { TeamSignal, Obstacle } from "../../shared/map";
import type { GamePhase, PlayerView, RoomView } from "./types";

export interface Point2 {
  x: number;
  z: number;
}

export interface VaultState {
  slide:boolean;
  sx: number;
  sz: number;
  dx: number;
  dz: number;
  length: number;
  t: number;
  duration: number;
}

export interface JoyState {
  x: number;
  y: number;
  active: boolean;
}

export interface SoundState {
  distance?:number;
  yaw: number;
  until: number;
}

export interface InteractionTarget {
  id: string;
  action: "E" | "SPACE" | "Q";
  label: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  y: number;
  color: number;
  distance: number;
  reach: number;
  reachable: boolean;
  job?: {kind:string;target:string};
  kind?: "panel" | "door" | "heal" | "carry" | "drop" | "scare";
  obstacle?: Obstacle;
  rescueId?: number;
  pickupId?: string;
  playerId?: string;
  carryId?: string;
}

export interface GameState {
  room: RoomView | null;
  me: PlayerView | undefined;
  connected: boolean;
  phase: GamePhase;
  simReady: boolean;
  yaw: number;
  pitch: number;
  selectedItem: Item;
  flashlightOn: boolean;
  touchMode: "walk" | "sprint" | "crouch";
  paused: boolean;
  tabletOpen: boolean;
  watchId: string;
  tabletCam: number;
  pan: number;
  tilt: number;
  zoom: boolean;
  lastSend: number;
  lastFrame: number;
  lastRender: number;
  smoothedFrame: number;
  qualityCheckAt: number;
  bobPhase: number;
  signal?: TeamSignal & { until: number };
  signalReady: number;
  nextBeat: number;
  lastHudKey: string;
  vault: VaultState | null;
  pos: Point2;
  sound: SoundState;
  keys: Set<string>;
  joy: JoyState;
  currentTarget: InteractionTarget | null;
  lastTargetKey: string;
  lookPointer: number;
  lookX: number;
  lookY: number;
  joyPointer: number;
}

// Estado mutable compartido. Es el único punto de escritura para que los
// módulos no dependan entre sí en cadena.
export const state: GameState = {
  room: null,
  me: undefined,
  connected: false,
  phase: "lobby",
  simReady: false,
  yaw: 0,
  pitch: 0,
  selectedItem: "flashlight",
  flashlightOn: true,
  touchMode: "walk",
  paused: false,
  tabletOpen: false,
  watchId:"",
  tabletCam: 0,
  pan: 0,
  tilt: 0,
  zoom: false,
  lastSend: 0,
  lastFrame: 0,
  lastRender: 0,
  smoothedFrame: 16.7,
  qualityCheckAt: 0,
  bobPhase: 0,
  signalReady: 0,
  nextBeat: 0,
  lastHudKey: "",
  vault: null,
  pos: { x: 0, z: 0 },
  sound: { yaw: 0, until: 0 },
  keys: new Set<string>(),
  joy: { x: 0, y: 0, active: false },
  currentTarget: null,
  lastTargetKey: "",
  lookPointer: -1,
  lookX: 0,
  lookY: 0,
  joyPointer: -1,
};

export function isCrouching(): boolean {
  return state.touchMode === "crouch" || state.keys.has("KeyC") || state.keys.has("ControlLeft") || state.keys.has("ControlRight");
}

export function playing(): boolean {
  return state.connected && !state.paused && state.room !== null && !state.room.introMs && !state.room.duel && state.room.phase === "playing" && state.me !== undefined && !state.me.respawning && state.simReady;
}
