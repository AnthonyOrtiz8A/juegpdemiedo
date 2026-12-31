import type { Difficulty, Activity, Parts, HideKind, PickupKind } from "../../shared/map";

export type Role = "survivor" | "monster";
export type GamePhase = "lobby" | "playing" | "won" | "lost";
export type { HideKind, PickupKind } from "../../shared/map";

export interface PlayerView {
  sliding:boolean;
  id: string;
  name: string;
  role: Role;
  x: number | null;
  z: number | null;
  yaw: number;
  pitch: number;
  crouching: boolean;
  battery: number;
  medkits: number;
  doses: number;
  flares: number;
  flashbangs:number;
  hasTablet: boolean;
  look: number;
  stamina: number;
  exhausted: boolean;
  activity: Activity | null;
  injured: boolean;
  caught: boolean;
  hidden: boolean;
  hideKind: HideKind | null;
  carriedBy: string | null;
  carrying: string | null;
  sprint: boolean;
  parts: Parts;
  respawning: boolean;
  jump: number;
  lives: number;
  safe: boolean;
  flashlight: boolean;
}

export interface PickupView {
  id: string;
  kind: PickupKind;
  flightMs?:number;
  x: number;
  z: number;
  collected: boolean;
}

export interface RoomView {
  mode:import("../../shared/expansion").Mode;
  extra?:import("../../shared/expansion").ExpansionView;
  adrenalineIn?:number;
  rescueId?:number;
  grapple?:string;
  grappleElapsed?:number;
  blindIn?:number;
  aed?:import("../../shared/map").AedView;
  finishing?:{kind:import('../../shared/duel').Finisher;elapsed:number};
  duel?:import("../../shared/duel").DuelView;
  shift:import("../../shared/map").ShiftView;
  code: string;
  phase: GamePhase;
  hostId: string;
  review?:boolean;
  practice?: Difficulty;
  botDifficulty?: Difficulty;
  introMs?: number;
  gateHits?:number;
  radioMs?: number;
  paused: boolean;
  panel: Parts;
  players: PlayerView[];
  pickups: PickupView[];
  closed: string[];
  cards: string[];
  broken: number[];
  blocked: string[];
  rageIn: number;
  rageUsed: boolean;
  flareReadyIn: number;
  monsterStunned: boolean;
  flareActive: boolean;
  pushed?:boolean;
  flashlightJammed: boolean;
  flashlightDisabled: boolean;
  flashlightFlicker: boolean;
  monsterDashing: boolean;
  trace?: {yaw?:number;cooldown:number};
  monsterJamReadyIn: number;
  monsterDashReadyIn: number;
  monsterScareReadyIn: number;
}