import { connectBook,record } from "./book.js";
import type { EscapeRoute } from "../../shared/book.js";
import { reviewRandom, REVIEW_CODE, type OpenRoom } from "../../shared/room.js";
import { Expansion } from "./expansion.js";
import { CORE_GATE_X, BIO_Z, airParts, cargoParts, humidityOut, colors, documents, gates, PAD, DRAIN, stations, flights, type Mode } from "../../shared/expansion.js";
import { Duel } from "./duel.js";
import { ESCAPE_BONUS, FINISH_MS, DUEL_MS, DECIDE_MS } from "../../shared/duel.js";
import { PracticeHunter } from "./practice.js";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { Shift, jamPhase, JAM_DURATION, JAM_PULSES } from "./shift.js";
import { Defibrillator } from "./defibrillator.js";
import { AED, AED_OUTAGE, nearAed, FLASH, isBody, ADRENALINE, nearStand, GLASS, drawersFor, drawerDrop, DRAWER_FLIGHT_MS, TIPPABLE, JAM_COOLDOWN, DASH_COOLDOWN, SCARE_COOLDOWN, SCARE_RANGE, PRACTICE_LEVELS, type Difficulty, type TurnReport, type TeamSignal, doorKey, CARTS, cartAt, RAGE_MS, BLOCK_MS, SECURITY_CAMERAS, dealLoot, TABLET_POINT, PARTS, PANEL, SCARE_MS, emptyParts, installParts, powered, DOORS, collisionLayout, distanceToBoxCenter, floorY, EXIT_POINT, EXIT_RADIUS, MAX_LIVES, LAB_GATE, MONSTER_SPAWN, OBSTACLES, RESPAWN_POINTS, SPAWN_POINTS, SPEED, findVault, hasLineOfSight, hideExit, nearestHideSpot, resolveMove, wrapAngle, yawTo } from "../../shared/map.js";
import { INTRO_MS, GLASS_MS, GATE_HITS, GATE_HIT_MS, GATE_RELEASE_MS } from "../../shared/intro.js";
import { packPlayer, packPickup, snapshotVersion } from "../../shared/snapshot.js";
import type { Activity, Parts, HideKind, PickupKind } from "../../shared/map.js";

type Role = "survivor" | "monster";
type Phase = "lobby" | "playing" | "won" | "lost";

interface Player {
  review?:boolean;
  id: string;
  name: string;
  role: Role;
  x: number;
  z: number;
  yaw: number;
  beamYaw: number;
  pitch: number;
  crouching: boolean;
  searchReadyAt: number;
  sprint: boolean;
  flashlight: boolean;
  usingTablet: boolean;
  battery: number;
  medkits: number;
  doses: number;
  adrenalineUntil: number;
  flares: number;
  flashbangs:number;
  escapes:number;
  hasTablet: boolean;
  look: number;
  stamina: number;
  exhausted: boolean;
  work: (Omit<Activity,"progress"> & {start:number}) | null;
  injured: boolean;
  caught: boolean;
  hidden: boolean;
  hideId: string | null;
  entry?: { x: number; z: number };
  vaultUntil: number;
  sliding:boolean; holding:boolean; glass:boolean; breathAt:number;
  carriedBy: string | null;
  carrying: string | null;
  parts: Parts;
  respawnAt: number;
  vaultDuration: number;
  lives: number;
  safeUntil: number;
  nextScareAt: number;
  flareReadyAt: number;
  lastStateAt: number;
  lastMoveAt: number;
  skippedIntro?: boolean;
  nextFootstepAt: number;
  nextNoiseAt: number;
  nextCarryNoiseAt: number;
  signalReady: number;
}

interface Pickup {
  id: string;
  kind: PickupKind;
  readyAt?: number;
  x: number;
  z: number;
  collected: boolean;
}

const BOT_ID = "practice-hunter";

interface Room {
  mode:Mode;
  extra?:Expansion;
  shift:Shift;
  hunter?: PracticeHunter;
  cooperative?: boolean;
  unlisted?:boolean;
  reviewSeed?:number;
  review?:boolean;
  trace?: {yaw:number;until:number;ready:number};
  pausedAt: number;
  introUntil?: number;
  gateHits?:number;
  duel?: Duel;
  aed?:Defibrillator;
  previewOrigin?:ReviewPose;
  flashes?:{x:number;z:number;at:number}[];
  blindUntil?:number;
  pushedUntil?:number;
  startedAt: number;
  report: TurnReport;
  closed: string[];
  cards: string[];
  broken: number[];
  blocks: Map<string,number>;
  rageUntil: number;
  rageUsed: boolean;
  layout: typeof OBSTACLES;
  doorReady: Map<string, number>;
  code: string;
  hostId: string;
  phase: Phase;
  players: Map<string, Player>;
  pickups: Pickup[];
  panel: Parts;
  monsterStunned: boolean;
  flareUntil: number;
  jamUntil: number;
  jamPhase: ReturnType<typeof jamPhase>;
  jamReadyAt: number;
  dashUntil: number;
  dashReadyAt: number;

}

interface JoinResult {
  ok: boolean;
  code?: string;
  playerId?: string;
  message?: string;
}

interface ActionResult {
  ok: boolean;
  message?: string;
  out?: boolean;
}

const port = Number(process.env.PORT ?? 3001);
const allowedOrigins = (process.env.CLIENT_ORIGIN ?? "*").split(",").map((item) => item.trim()).filter(Boolean);
const httpServer = createServer((request, response) => {
  if (request.url === "/health" || request.url === "/api/game") {
    response.writeHead(200, { "content-type": "text/plain" });
    response.end("ok");
    return;
  }
  response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
  response.end("Pasillo Ciego backend en línea");
});
// Vercel routes the upgrade to the function itself. Keep ordinary GETs on
// /api/game available for the health check and pass upgrades to Engine.IO.
httpServer.on("upgrade", (request) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname === "/api/game" || url.pathname === "/api/game/") {
    request.url = "/socket.io/" + url.search;
  }
});
const io = new Server(httpServer, {
  cors: { origin: allowedOrigins.includes("*") ? "*" : allowedOrigins },
  allowRequest: (request, done) => {
    const origin = request.headers.origin;
    done(null, !origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin));
  },
  connectionStateRecovery:{maxDisconnectionDuration:60000},
  pingInterval: 10000,
  pingTimeout: 8000,
});

const pendingLeave = new Map<string,ReturnType<typeof setTimeout>>();
const rooms = new Map<string, Room>();
const roomOfPlayer = new Map<string, Room>();
const TICK = 0.05;
const SPRINT_DRAIN = 16 / 1.35; // 35 % más de carrera con la barra completa.
// Porcentaje de carga por segundo. Las cámaras suspenden la linterna.
const BATTERY_DRAIN = { flashlight: 100/90, tablet: 100/78 };
const MAX_SPEED = 6.6;
const MAX_DASH_SPEED = 7.2;
const MAX_VAULT_SPEED = 9.5;
const HUSH_COOLDOWN = 30000;
const DECOY_COOLDOWN = 16000;

const DASH_DURATION = 2000;
const RESPAWN_SHIELD = 2800;
const CARRY_SPEED_FACTOR = 0.8;

function makeCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  } while (code === REVIEW_CODE || rooms.has(code));
  return code;
}

function freshPlayer(id: string, name: string, index: number): Player {
  return {
    id,
    name: name.trim().slice(0, 18) || `Jugador ${index + 1}`,
    role: "survivor",
    x: SPAWN_POINTS[2].x,
    z: SPAWN_POINTS[2].z,
    yaw: 0,
    beamYaw: 0,
    pitch: 0,
    crouching: false,
    searchReadyAt: 0,
    sprint: false,
    flashlight: true,
    usingTablet: false,
    battery: 100,
    medkits: 0,
    doses: 0, adrenalineUntil: 0,
    flares: 0, flashbangs:0, escapes:0,
    hasTablet: false, look:index%5, stamina:100, exhausted:false, work:null,
    injured: false,
    caught: false,
    hidden: false,
    hideId: null,
    vaultUntil: 0, sliding:false,holding:false,glass:false,breathAt:0,
    carriedBy: null,
    carrying: null,
    parts: emptyParts(), respawnAt: 0, vaultDuration: 0,
    lives: MAX_LIVES,
    safeUntil: 0,
    nextScareAt: 0,
    flareReadyAt: 0,
    lastStateAt: 0,
    lastMoveAt: 0,
    nextFootstepAt: 0,
    nextNoiseAt: 0,
    nextCarryNoiseAt: 0, signalReady: 0,
  };
}

function findMonster(room: Room): Player | undefined {
  return [...room.players.values()].find((player) => player.role === "monster");
}

function survivorsList(room: Room): Player[] {
  return [...room.players.values()].filter((player) => player.role === "survivor");
}

function releaseCarry(room: Room, carrier: Player, quiet = false): Player | undefined {
  const target = carrier.carrying ? room.players.get(carrier.carrying) : undefined;
  carrier.carrying = null;
  if (target && target.carriedBy === carrier.id) {
    target.carriedBy = null;
    target.sprint = false;
    io.to(target.id).emit("player:snap", { x: target.x, z: target.z });
    if (!quiet) io.to(room.code).emit("player:carry", { carried: false, carrierId: carrier.id, targetId: target.id, carrier: carrier.name, target: target.name });
  }
  return target;
}

function hideKindOf(player: Player, layout: Room["layout"]): HideKind | null {
  if (!player.hideId) return null;
  return layout.find((item) => item.id === player.hideId)?.hide ?? null;
}

// Ocho parpadeos antes de que la linterna se apague del todo.
function lightsOff(room:Room){
  return room.jamPhase==="dark" || room.jamPhase==="off";
}

function respawnPoint(monster: Player): { x: number; z: number } {
  let best = RESPAWN_POINTS[0];
  let bestScore = -Infinity;
  for (const point of [...RESPAWN_POINTS, { x: 0, z: -28.5 }, { x: 0, z: -8.5 }]) {
    const safe = resolveMove(point.x, point.z, false);
    const score = Math.min(16, Math.hypot(safe.x - monster.x, safe.z - monster.z)) + Math.random() * 1.5;
    if (score > bestScore) {
      best = safe;
      bestScore = score;
    }
  }
  return best;
}

function publicPlayer(player: Player, viewer: Player, layout: Room["layout"], flashlightDisabled: boolean, now: number) {
  const concealed = viewer.role === "monster" && player.role === "survivor" && player.hidden;
  return {
    id: player.id,
    name: player.name,
    role: player.role,
    x: concealed ? null : player.x,
    z: concealed ? null : player.z,
    yaw: player.yaw,
    pitch: player.pitch,
    crouching: player.crouching,
    battery: player.battery,
    medkits: player.medkits,
    doses: player.doses,
    flares: player.flares, flashbangs:player.flashbangs,
    hasTablet: player.hasTablet,
    look: player.look, stamina:Math.round(player.stamina), exhausted:player.exhausted,
    activity: player.work && {kind:player.work.kind,target:player.work.target,duration:player.work.duration,
      progress:Math.min(1,(now-player.work.start)/player.work.duration)},
    injured: player.injured,
    caught: player.caught,
    hidden: player.hidden,
    hideKind: hideKindOf(player,layout),
    carriedBy: player.carriedBy,
    carrying: player.carrying,
    sprint: player.sprint,
    parts: player.parts,
    respawning: !!player.respawnAt,
    sliding:player.sliding && now<player.vaultUntil,
    jump: player.vaultUntil > now + 220 ? Math.max(0, 1 - (player.vaultUntil - 220 - now) / player.vaultDuration) : 0,
    lives: player.lives,
    safe: player.safeUntil > now,
    flashlight: player.flashlight && !player.hidden && !(player.role === "survivor" && flashlightDisabled),
  };
}

// Solo los clientes del menú reciben el directorio. Se agrupan altas y bajas simultáneas.
const directory="open-lobbies";
let listTimer:ReturnType<typeof setTimeout>|undefined;
function openRooms():OpenRoom[]{
  const result:OpenRoom[]=[];
  for(const r of rooms.values()){
    if(r.phase!=="lobby" || r.unlisted || pendingLeave.has(r.hostId))continue;
    const host=r.players.get(r.hostId);
    if(host)result.push({code:r.code,mode:r.mode,host:host.name,count:[...r.players.keys()].filter(id=>!pendingLeave.has(id)).length});
  }
  return result;
}
function refreshRooms(){
  if(listTimer)return;
  listTimer=setTimeout(()=>{
    listTimer=undefined;
    io.to(directory).emit("rooms:list",openRooms());
  },100);
}
function atStation(room:Room,p:Player){
  return nearAed(p) && hasLineOfSight(p.x,p.z,AED.x,AED.z,undefined,room.layout);
}

function canOperate(room:Room,p:Player,now:number){
  return room.phase==="playing" && p.role==="survivor" && !p.caught && !p.hidden && !p.carrying &&
    !p.carriedBy && !p.usingTablet && !p.work && !p.respawnAt && !pendingLeave.has(p.id) &&
    !room.duel?.participant(p.id) && p.vaultUntil<=now && now>=room.shift.outageUntil && atStation(room,p);
}

function onFloor(room:Room,p:Player){
  return isBody(p) && !p.carriedBy && !pendingLeave.has(p.id) && atStation(room,p);
}

function sendRoomState(room: Room, reliable = true): void {
  if(room.phase==="lobby")refreshRooms();
  const players = [...room.players.values()];
  const now = room.pausedAt || Date.now();
  if(room.aed?.owner){
    const user=room.players.get(room.aed.owner);
    if(!user || room.aed.expired(now) || !canOperate(room,user,now) || !players.some(p=>onFloor(room,p)))room.aed.release();
  }
  const pickups = room.pickups.filter(p=>!p.collected).map(p=>{
    if(!p.readyAt)return p;
    const {readyAt,...item}=p;
    return readyAt>now?{...item,flightMs:readyAt-now}:item;
  });
  let rows: ReturnType<typeof packPickup>[] | undefined;
  const jammed=room.jamPhase!=="normal";
  const flashlightDisabled=lightsOff(room);
  for (const viewer of players) {
    if (viewer.id === BOT_ID || pendingLeave.has(viewer.id)) continue;
    if (!reliable && room.introUntil && !viewer.skippedIntro) continue;
    // Las instantáneas de 20 Hz no deben acumularse al perder la conexión.
    const audience=io.to(viewer.id);
    const compact = !reliable && io.sockets.sockets.get(viewer.id)?.handshake.auth?.snapshot === snapshotVersion;
    const shift=room.shift.view(now,viewer.role==="monster");
    shift.holding=viewer.holding;
    shift.winded=viewer.exhausted;
    if(room.jamPhase==="lit")shift.blackout=0;
    shift.covered=!!shift.blackout && Math.hypot(viewer.x-shift.darkX,viewer.z-shift.darkZ)<11;
    shift.chase=(!room.introUntil || !!viewer.skippedIntro) && !viewer.caught && !viewer.respawnAt && !viewer.hidden && players.some(p=>(!room.introUntil || p.skippedIntro) && p.role!==viewer.role && !p.hidden && !p.caught && !p.respawnAt &&
      Math.hypot(p.x-viewer.x,p.z-viewer.z)<10 && hasLineOfSight(viewer.x,viewer.z,p.x,p.z,undefined,room.layout));
    (reliable ? audience : audience.volatile).emit("room:update", {
      mode:room.mode, extra:room.extra?.view(now,viewer.role==="monster"), code: room.code, shift, grapple:room.duel?.target,
      grappleElapsed:room.duel && now-room.duel.start, duel:room.duel?.view(viewer.id,now),
      adrenalineIn: viewer.adrenalineUntil > now ? viewer.adrenalineUntil-now : undefined,
      aed:room.aed?.view(viewer.id),
      blindIn:viewer.role==="monster" && (room.blindUntil??0)>now ? room.blindUntil!-now:undefined,
      finishing:room.duel?.escaped===false?{kind:room.duel.finisher,elapsed:now-room.duel.start-DECIDE_MS}:undefined,
      rescueId: room.duel && now-room.duel.start<DECIDE_MS && viewer.adrenalineUntil>now &&
        !room.duel.participant(viewer.id) ? room.duel.id : undefined,
      phase: room.phase,
      review:room.review,
      practice: room.review ? "calm" : room.cooperative ? undefined : room.hunter?.difficulty,
      botDifficulty: room.cooperative ? room.hunter?.difficulty : undefined,
      paused: !!room.pausedAt,
      introMs: room.introUntil && !viewer.skippedIntro
        ? Math.max(1,room.introUntil-now-(viewer.role==="monster"?INTRO_MS-GLASS_MS:0)) : undefined,
      gateHits:room.gateHits,
      radioMs: room.introUntil && viewer.role==="survivor" ? Math.max(0, room.introUntil-now) : undefined,
      hostId: room.hostId,
      panel: room.panel,
      players: players.map(item => {
        const view = publicPlayer(item, viewer, room.layout, flashlightDisabled || (!!room.extra && humidityOut(item,now)), now);
        if (room.introUntil && !item.skippedIntro) {
          if(item.role==="monster" && viewer.role==="survivor")view.x=view.z=null;
          if(item.role==="survivor")view.safe=true;
        }
        return compact ? packPlayer(view) : view;
      }),
      pickups: compact ? (rows ??= pickups.map(packPickup)) : pickups,
      closed: room.closed,
      cards:room.cards,broken:room.broken,blocked:[...room.blocks.keys()],
      rageUsed:room.rageUsed,rageIn:Math.max(0,room.rageUntil-now),
      flareReadyIn: Math.max(0, viewer.flareReadyAt - now),
      monsterStunned: room.monsterStunned,
      flareActive: now < room.flareUntil,
      pushed:now<(room.pushedUntil??0) || undefined,
      flashlightJammed: jammed,
      flashlightDisabled:flashlightDisabled || (!!room.extra && viewer.role==="survivor" && humidityOut(viewer,now)),
      flashlightFlicker: room.jamPhase==="lit" || room.jamPhase==="dark",
      monsterDashing: room.dashUntil > now,
      trace: viewer.role==="monster" && room.trace && now<room.trace.ready?
        {yaw:now<room.trace.until?room.trace.yaw:undefined, cooldown:room.trace.ready-now}:undefined,
      monsterJamReadyIn: Math.max(0, room.jamReadyAt - now),
      monsterDashReadyIn: Math.max(0, room.dashReadyAt - now),
      monsterScareReadyIn: Math.max(0, (players.find((item) => item.role === "monster")?.nextScareAt ?? 0) - now),
    });
  }
}

function resetPlayerForLobby(player: Player): void {
  player.role = "survivor";
  player.x = SPAWN_POINTS[2].x;
  player.z = SPAWN_POINTS[2].z;
  player.yaw = 0;
  player.beamYaw = 0;
  player.pitch = 0;
  player.crouching = false;
  player.searchReadyAt = 0;
  player.skippedIntro = false;
  player.nextFootstepAt = 0;
  player.sprint = false;
  player.flashlight = true;
  player.usingTablet = false;
  player.battery = 100;
  player.medkits = 0;
  player.doses = player.adrenalineUntil = 0;
  player.flares = player.flashbangs = player.escapes = 0;
  player.hasTablet = false;
  player.stamina=100; player.exhausted=false; player.work=null;
  player.injured = false;
  player.caught = false;
  player.hidden = false;
  player.hideId = null;
  player.parts = emptyParts();
  player.respawnAt = 0;
  player.vaultUntil = 0; player.sliding=player.holding=player.glass=false;player.breathAt=0;
  player.carriedBy = null;
  player.carrying = null;
  player.lives = MAX_LIVES;
  player.safeUntil = 0;
  player.nextScareAt = 0;
  player.flareReadyAt = 0;
  player.nextCarryNoiseAt = player.signalReady = 0;
}

function resetRoom(room: Room): void {
  room.players.delete(BOT_ID);
  room.hunter = undefined;
  room.cooperative = false;
  room.pausedAt = 0;
  resetEquipment(room);
  room.closed = [];
  room.layout = OBSTACLES;
  room.phase = "lobby";
  room.pickups = [];
  room.panel = emptyParts();
  room.monsterStunned = false;
  room.flareUntil = 0;
  room.jamUntil = 0;
  room.jamPhase = "normal";
  room.jamReadyAt = 0;
  room.dashUntil = 0;
  room.dashReadyAt = 0;
  for (const player of room.players.values()) resetPlayerForLobby(player);
  sendRoomState(room);
}

function finishProtocol(room:Room,result:"success"|"vain"|"overload"|"evacuated"){
  const core=room.extra!.core;
  const guards=survivorsList(room).filter(p=>!p.caught && !p.respawnAt && !pendingLeave.has(p.id) && p.x<CORE_GATE_X);
  const stable=result==="success" || result==="vain";
  const winners=result==="success"?guards.map(p=>p.id):[];
  for(const p of guards){
    if(stable)record(p,"badge:stable");
    if(result==="vain")record(p,"badge:vain");
    if(result==="success")record(p,"exit:core","look:coat",core.solo?"badge:alone":"badge:sacrifice");
  }
  for(const id of core.saved)record(room.players.get(id),"exit:core","badge:memory","badge:escape");
  if(result==="overload")record(findMonster(room),"badge:failed","secret:core");
  for(const p of survivorsList(room)){
    if(core.saved.has(p.id))continue;
    p.lives=0;p.caught=true;p.hidden=false;p.carrying=p.carriedBy=null;
  }
  const count=core.saved.size;
  const message=result==="overload"?"Dos rondas fallidas. El núcleo explotó antes de tiempo.":
    result==="evacuated"?"Todos los supervivientes llegaron a Urgencias.":
    result==="vain"?"Sacrificio en vano. Nadie llegó a la salida.":
    core.solo?"El último turno. Has detenido al celador.":
    "Evacuación completada. A salvo en Urgencias: "+count+".";
  endGame(room,count || result==="success"?"won":"lost",message,undefined,{
    operator:core.operator,name:guards.map(p=>p.name).join(" · "),result,solo:core.solo,saved:[...core.saved],winners
  });
}

function sealCore(room:Room,now:number){
  const core=room.extra!.core;
  if(core.sealed || now<core.sealAt)return;
  core.sealed=true;
  room.closed.push("seal");
  room.layout=collisionLayout(room.closed,[...room.blocks.keys()],true);
  for(const p of room.players.values()){
    if(p.caught || p.respawnAt || Math.abs(p.x-CORE_GATE_X)>.65)continue;
    const side=p.x<CORE_GATE_X?-1:1;
    const point=resolveMove(CORE_GATE_X+side*.67,p.z,false,room.layout);
    Object.assign(p,point);
    io.to(p.id).emit("player:snap",point);
  }
  io.to(room.code).emit("equipment:notice","Núcleo sellado. Quienes se quedaron comparten la estabilización.");
  io.to(room.code).emit("world:sound",{kind:"slam",x:CORE_GATE_X,z:BIO_Z});
}

function updateProtocol(room:Room,now:number){
  const core=room.extra!.core;
  sealCore(room,now);
  const failures=core.failures;
  const result=core.outcome(now);
  if(result){
    finishProtocol(room,result);
    return true;
  }
  if(failures!==core.failures)io.to(room.code).emit("escape:alarm","Primer fallo. Otro fallo provocará la explosión.");
  const humans=survivorsList(room);
  for(const p of humans){
    if(p.caught || p.respawnAt || p.hidden || p.carriedBy || room.duel?.participant(p.id) || pendingLeave.has(p.id))continue;
    if(Math.hypot(p.x-EXIT_POINT.x,p.z-EXIT_POINT.z)>=EXIT_RADIUS)continue;
    if(p.carrying)releaseCarry(room,p,true);
    core.saved.add(p.id);
    core.evacuees.push({id:p.id,name:p.name,look:p.look});
    p.caught=true;
    p.work=null;
    p.flashlight=false;
    io.to(room.code).emit("equipment:notice",p.name+" llegó a Urgencias.");
  }
  // Durante la gracia aún puede salir cualquiera, incluido quien lo activó.
  if(core.saved.size && humans.every(p=>p.caught || (core.sealed && !p.respawnAt && p.x<CORE_GATE_X))){
    finishProtocol(room,humans.some(p=>!p.caught && !pendingLeave.has(p.id))?"success":"evacuated");
    return true;
  }
  return false;
}

function endGame(room: Room, phase: "won" | "lost", message: string,route?:EscapeRoute,finale?:{name:string;operator:string;solo:boolean;result:string;saved:string[];winners:string[]}): void {
  // Capturar antes de reiniciar respawnAt. Los evacuados del núcleo ya son espectadores.
  const evacuees=finale ? room.extra!.core.evacuees : [];
  if(route)for(const p of survivorsList(room)){
    if(p.caught || p.respawnAt || pendingLeave.has(p.id))continue;
    record(p,"exit:"+route,"badge:escape");
    evacuees.push({id:p.id,name:p.name,look:p.look});
  }
  if(!finale && phase==="lost" && survivorsList(room).length && survivorsList(room).every(p=>p.caught))
    record(findMonster(room),"badge:win");
  room.phase = phase;
  room.duel=undefined;
  room.introUntil = undefined;
  for (const player of room.players.values()) {
    player.work=null;
    player.respawnAt=0;
  }
  room.monsterStunned = false;
  room.jamUntil = 0;
  room.jamPhase = "normal";
  room.dashUntil = 0;
  room.report.seconds = Math.max(0, Math.floor((Date.now() - room.startedAt) / 1000));
  io.to(room.code).emit("game:end", { phase, message, report: room.report, finale, route:finale?"core":route, evacuees });
  sendRoomState(room);
}

type ReviewPose={x:number;z:number;yaw:number};
function validPose(v?:ReviewPose):v is ReviewPose{
  return !!v && [v.x,v.z,v.yaw].every(Number.isFinite);
}
function placeReviewer(room:Room,p:Player,pose:ReviewPose){
  Object.assign(p,resolveMove(pose.x,pose.z,false,room.layout));
  p.beamYaw=p.yaw=wrapAngle(pose.yaw);
  p.vaultUntil=0;
  p.lastStateAt=room.pausedAt || Date.now();
}

// Reiniciar evita mezclar temporizadores y condiciones de victoria de dos rutas.
function prepareReview(room:Room,route:EscapeRoute){
  room.phase="lobby";
  startGame(room,BOT_ID);
  room.pausedAt=room.startedAt;
  room.panel={lever:1,cable:1,switch:3};
  room.shift.notes=room.shift.notes.map((_,i)=>String(12+22*i));
  room.cards=Object.keys(colors);
  for(const item of room.pickups){
    if(colors[item.kind] || PARTS.includes(item.kind as keyof Parts) ||
      (route==="core" && (item.kind==="black" || item.kind==="fuse")))item.collected=true;
  }
  const ex=room.extra;
  if(ex){
    if(route==="air")ex.done=airParts.flatMap(p=>[p.id,p.mount]);
    if(route==="drain")ex.done=["valve-a","valve-b","inlet","outlet","pump","cutters","chains"];
    if(route==="core"){
      ex.core.digits=["12","34","56"];
      ex.core.fuses=2;
      ex.core.unlocked=true;
    }
    room.closed=room.closed.filter(id=>!flights.some(f=>f.id===id && f.key) &&
      !id.startsWith("maintenance-") && !(route==="drain" && id==="chains"));
    room.layout=collisionLayout(room.closed,[],true);
  }
}

function startGame(room: Room, monsterId?: string): boolean {
  const players = [...room.players.values()];
  if (players.length < 2 || room.phase !== "lobby") return false;
  const selected = room.hunter ? BOT_ID : monsterId;
  const monsterIndex = selected === undefined ? Math.floor(Math.random() * players.length) : players.findIndex(p => p.id === selected);
  if (monsterIndex < 0) return false;
  const now = Date.now();
  room.startedAt = now;
  room.report = { seconds:0, collected:0, heals:0, scares:0 };
  let survivorIndex = 0;
  players.forEach((player, index) => {
    resetPlayerForLobby(player);
    player.lastStateAt = now;
    if (index === monsterIndex) {
      player.role = "monster";
      player.flashlight = false;
      player.x = MONSTER_SPAWN.x;
      player.z = MONSTER_SPAWN.z;
      player.yaw = player.beamYaw = -Math.PI/2;
    } else {
      const spawn = SPAWN_POINTS[survivorIndex % SPAWN_POINTS.length];
      player.x = spawn.x;
      player.z = spawn.z;
      player.yaw = player.beamYaw = yawTo(TABLET_POINT.x-spawn.x, TABLET_POINT.z-spawn.z);
      survivorIndex += 1;
    }
  });
  resetEquipment(room);
  room.closed = DOORS.map(d => d.id);
  if(room.extra)room.closed.push(...gates.map(g=>g.id),...flights.filter(f=>f.key).map(f=>f.id));
  room.layout = collisionLayout(room.closed,[...room.blocks.keys()],!!room.extra);
  room.doorReady.clear();
  room.phase = "playing";
  const loot=dealLoot(!!room.extra,room.reviewSeed===undefined?Math.random:reviewRandom(room.reviewSeed));
  if(room.extra)room.extra.sites=loot.sites;
  room.pickups = loot.items.map((spawn) => ({ ...spawn, collected: false }));
  room.panel = emptyParts();
  room.monsterStunned = false;
  room.flareUntil = 0;
  room.jamUntil = 0;
  room.jamPhase = "normal";
  room.jamReadyAt = 0;
  room.dashUntil = 0;
  room.dashReadyAt = 0;
  return true;
}

function noiseToMonster(room: Room, source: Player, kind: string, range: number): void {
  const monster = findMonster(room);
  if (!monster || (room.introUntil && !monster.skippedIntro) || monster.id === source.id) return;
  const dx = source.x - monster.x;
  const dz = source.z - monster.z;
  const distance = Math.hypot(dx, dz);
  if (room.hunter) range *= PRACTICE_LEVELS[room.hunter.difficulty].hearing;
  if (distance > range) return;
  if (room.hunter) return room.hunter.hear(source);
  io.to(monster.id).emit("sound:cue", { yaw: yawTo(dx, dz), distance, kind });
}

function passParts(room: Room, owner: Player): void {
  const next = survivorsList(room).find(p => p !== owner && !p.caught);
  if(!next)return;
  if(room.extra?.transfer(owner.id,next.id))io.to(next.id).emit("equipment:notice","Recibiste equipo de "+owner.name+". Revisa el diario.");
  if (!PARTS.some(k => owner.parts[k])) return;
  for (const k of PARTS) next.parts[k] += owner.parts[k];
  owner.parts = emptyParts();
  io.to(next.id).emit("parts:received", owner.name);
}

function attackPlayer(room: Room, monster: Player, target: Player, now: number, acknowledge?: (result: ActionResult) => void): void {
  if (target.carriedBy) {
    const carrier = room.players.get(target.carriedBy);
    if (carrier) releaseCarry(room, carrier, true);
  }
  if (target.carrying) releaseCarry(room, target, true);
  room.dashUntil=0;
  if(target.lives>1){
    monster.nextScareAt=now+SCARE_COOLDOWN;
    acknowledge?.({ok:true,out:false});
    return scarePlayer(room,target,now);
  }
  const duel=room.duel=new Duel(now,target.id,monster.id,target.adrenalineUntil>now,target.escapes*ESCAPE_BONUS);
  for(const p of [monster,target]){
    p.work=null; p.vaultUntil=0;
    p.crouching=p.sprint=p.usingTablet=p.flashlight=p.holding=false;
    if(p.id===BOT_ID) continue;
    const side=duel.participant(p.id)!;
    io.sockets.sockets.get(p.id)?.timeout(900).emit("duel:sync",(err:Error|null)=>{
      if(!err)side.rtt=Math.min(350,Date.now()-now);
    });
  }
  acknowledge?.({ok:true});
  sendRoomState(room);
}

function advanceDuel(room:Room,monster:Player,now:number){
  const d=room.duel;
  if(!d)return;
  const target=room.players.get(d.target);
  if(!target){room.duel=undefined;return;}
  d.advance(now,room.hunter?.difficulty);
  if(now-d.start<(d.escaped===false?DECIDE_MS+FINISH_MS:DUEL_MS))return;
  if(room.review && room.previewOrigin){
    Object.assign(monster,room.previewOrigin);
    room.previewOrigin=undefined;
    room.duel=undefined;
    sendRoomState(room);
    return;
  }
  finishDuel(room,monster,target,now,d.escaped===true);
}

function finishDuel(room:Room,monster:Player,target:Player,now:number,escaped:boolean,rescuer?:Player){
  room.duel=undefined;
  monster.lastStateAt=target.lastStateAt=now;
  monster.nextScareAt=now+SCARE_COOLDOWN;
  if(!escaped)return scarePlayer(room,target,now);
  target.escapes++;
  record(rescuer??target,rescuer?"badge:rescue":"badge:struggle");
  const dx=monster.x-target.x,dz=monster.z-target.z;
  const length=Math.hypot(dx,dz);
  const ux=length>.01?dx/length:Math.sin(monster.yaw);
  const uz=length>.01?dz/length:Math.cos(monster.yaw);
  // Pasos cortos para que el empujón no atraviese paredes o mobiliario.
  const steps=rescuer ? Math.round(ADRENALINE.push*10) : 18;
  for(let i=0;i<steps;i++){
    const x=monster.x+.1*ux,z=monster.z+.1*uz;
    const point=resolveMove(x,z,false,room.layout);
    if(Math.hypot(point.x-x,point.z-z)>.001)break;
    Object.assign(monster,point);
  }
  target.safeUntil=now+2800;
  room.pushedUntil=now+1500;
  room.monsterStunned=true;
  io.to(monster.id).emit("player:snap",{x:monster.x,z:monster.z});
  if(rescuer){
    io.to(room.code).emit("world:sound",{kind:"shove",x:target.x,z:target.z});
    io.to(room.code).emit("equipment:notice",rescuer.name+" empujó al celador y salvó a "+target.name+".");
  }else io.to(room.code).emit("equipment:notice",target.name+" empujó al celador y escapó.");
  sendRoomState(room);
}

function scarePlayer(room:Room,target:Player,now:number){
  target.adrenalineUntil=0;
  target.work=null; target.stamina=100; target.exhausted=false;
  room.report.scares++;
  record(findMonster(room),"badge:hunt");
  target.lives = Math.max(0, target.lives - 1);
  target.injured = false;
  target.hidden = false;
  target.hideId = null;
  target.vaultUntil = 0;target.holding=false;
  target.carriedBy = null;
  target.carrying = null;
  target.sprint = false;
  const out = target.lives === 0;
  target.flashlight = false;
  target.usingTablet = false;
  if (out) {
    target.caught = true;
  } else {
    target.respawnAt = now + SCARE_MS;
    target.safeUntil = target.respawnAt + RESPAWN_SHIELD;
  }

  io.to(room.code).emit("player:scared", {
    playerId: target.id,
    name: target.name,
    lives: target.lives,
    out,
    x: target.x,
    z: target.z,
  });
  if (out) passParts(room, target);

  sendRoomState(room);

  if(room.extra?.core.operator)return;
  if (survivorsList(room).every((item) => item.caught)) {
    endGame(room, "lost", "El hospital se quedó sin supervivientes con vida.");
  }
}

function resetEquipment(room: Room) {
  room.aed=undefined;
  room.duel=undefined; room.pushedUntil=undefined;
  room.previewOrigin=room.flashes=room.blindUntil=undefined;
  room.introUntil = undefined;
  room.gateHits=undefined;
  room.trace=undefined;
  room.extra=room.mode==="extended"?new Expansion():undefined;
  room.shift=new Shift(room.extra ? documents(room.players.size-(room.hunter || room.review?1:0)) : 2);
  room.rageUsed=false;
  room.rageUntil=0;
  room.cards=[];
  room.broken=[];
  room.blocks.clear();
}

function moveCart(room: Room,id:string,block:boolean) {
  const door=CARTS.find(d=>d.id===id)!;
  const cart=cartAt(door,block);
  for(const p of room.players.values()){
    if(p.caught || p.respawnAt) continue;
    if(block && (distanceToBoxCenter(cart,p.x,p.z)<.39 || distanceToBoxCenter(door,p.x,p.z)<.45)) return false;
  }
  if(block){
    room.blocks.set(id,Date.now()+BLOCK_MS);
    if(!room.closed.includes(id)) room.closed.push(id);
  }else room.blocks.delete(id);
  room.layout=collisionLayout(room.closed,[...room.blocks.keys()],!!room.extra);
  for(const p of room.players.values()){
    if(p.hidden || p.caught || distanceToBoxCenter(cart,p.x,p.z)>.36) continue;
    const next=resolveMove(p.x,p.z,false,room.layout);
    p.x=next.x; p.z=next.z;
    io.to(p.id).emit("player:snap",next);
  }
  return true;
}

function beginWork(room:Room,p:Player,kind:Activity["kind"],target:string):ActionResult {
  const fail=(message:string)=>({ok:false,message});
  const now=Date.now(), beast=p.role==="monster";
  if(p.work || p.caught || p.hidden || p.carrying || p.carriedBy || p.vaultUntil>now || (beast && room.monsterStunned))
    return fail("No puedes hacerlo ahora.");
  const near=(o:{x:number;z:number},radius:number,ignore?:string)=>
    Math.hypot(o.x-p.x,o.z-p.z)<=radius && hasLineOfSight(p.x,p.z,o.x,o.z,ignore,room.layout);
  let duration=1250;
  const index=Number(target);
  if(kind==="camera"){
    if(!SECURITY_CAMERAS[index] || !near(SECURITY_CAMERAS[index],2.6)) return fail("Acércate a la cámara.");
    if(room.broken.includes(index)===beast) return fail("La cámara ya cambió de estado.");
    duration=beast?850:1750;
  }else if(kind==="push" || kind==="pull" || kind==="breach"){
    const door=CARTS.find(d=>d.id===target);
    if(!door || room.blocks.has(target)!==(kind!=="push") || beast!==(kind==="breach")) return fail("Acción no disponible.");
    if(beast){
      if(!near(door,2.3,target)) return fail("Acércate a la puerta.");
      duration=room.rageUntil>now?480:1650;
    }else if(!near(cartAt(door,kind==="pull"),2.2)) return fail("Acércate al mueble.");
  }else return fail("Acción desconocida.");
  if([...room.players.values()].some(q=>q.work?.target===target && (q.work.kind===kind || (kind!=="camera" && q.work.kind!=="camera")))) return fail("Ya hay alguien trabajando aquí.");
  p.work={kind,target,start:now,duration};
  p.sprint=false;
  p.flashlight=false;
  noiseToMonster(room,p,"door",15);
  io.to(room.code).emit("world:sound",{x:p.x,z:p.z,kind});
  return {ok:true};
}

function finishWork(room:Room,p:Player,now:number){
  const task=p.work;
  if(!task) return;
  if(p.role==="monster" && room.monsterStunned) {p.work=null;return;}
  if(now<task.start+task.duration) return;
  const {target,kind}=task;
  p.work=null;
  if(kind==="camera"){
    const i=Number(target);
    if(p.role==="monster"){room.broken.push(i);record(p,"badge:blind");}
    else room.broken=room.broken.filter(n=>n!==i);
    io.to(room.code).emit("equipment:notice","Cámara "+(i+1)+(p.role==="monster"?" sin señal":" reparada"));
  }else if(kind==="pull"){
    if(!room.blocks.has(target)) return;
    moveCart(room,target,false);
  }else if(kind==="push"){
    if(!moveCart(room,target,true)) io.to(p.id).emit("equipment:notice","Despeja el umbral para bloquearlo.");
  }else {
    moveCart(room,target,false);
    room.closed=room.closed.filter(id=>id!==target);
    room.layout=collisionLayout(room.closed,[...room.blocks.keys()],!!room.extra);
    room.doorReady.set(target,now+2400);
  }
  const sound=kind==="camera" ? (p.role==="monster"?"broken":"fixed") : kind==="push"?"pushed":kind==="pull"?"pulled":"breached";
  io.to(room.code).emit("world:sound",{x:p.x,z:p.z,kind:sound});
}

function rage(room:Room,player:Player,now:number):ActionResult {
  if(player.role!=="monster" || room.rageUsed || room.monsterStunned || !room.shift.exitAt && !room.extra?.heliAt && !room.extra?.done.includes("chains")) return {ok:false};
  room.rageUntil=now+RAGE_MS;
  room.rageUsed=true;
  io.to(room.code).emit("equipment:notice","¡Furia! El celador acelera y derriba barricadas más rápido.");
  return {ok:true};
}

function toggleDoor(room: Room, player: Player, id: string): ActionResult {
  const door = DOORS.find(d => d.id === id);
  const now = Date.now();
  if (!door || player.work || player.hidden || player.caught || player.carriedBy || (player.role === "monster" && room.monsterStunned)
      || distanceToBoxCenter(door, player.x, player.z) > 2.05 ||
      !hasLineOfSight(player.x, player.z, door.x, door.z, id, room.layout)) {
    return { ok: false, message: "Acércate a la puerta." };
  }
  if ((room.doorReady.get(id) ?? 0) > now) return { ok: false };
  const opening = room.closed.includes(id);
  if (room.blocks.has(id)) {
    if(player.role==="monster") return beginWork(room,player,"breach",id);
    return {ok:false,message:"Una barricada bloquea la puerta."};
  }
  const key = doorKey(id,!!room.extra);
  if (opening && key && !room.cards.includes(key))
    return {ok:false,message:"Falta la tarjeta "+colors[key]+"."};
  if (!opening && [...room.players.values()].some(p => !p.caught && distanceToBoxCenter(door, p.x, p.z) < .52)) {
    return { ok: false, message: "Hay alguien en el umbral." };
  }
  room.doorReady.set(id, now + 450);
  room.closed = opening ? room.closed.filter(key => key !== id) : [...room.closed, id];
  room.layout = collisionLayout(room.closed,[...room.blocks.keys()],!!room.extra);
  noiseToMonster(room, player, "door", 16);
  io.to(room.code).emit("world:sound",{x:door.x,z:door.z,kind:opening?"door":"shut"});
  return { ok: true };
}

function activateJam(room: Room, monster: Player, now: number) {
  record(monster,"badge:dark");
  room.shift.blackout(monster.x,monster.z,now);
  room.shift.botBlackoutAt=0;
  room.jamUntil = now + JAM_DURATION;
  room.jamPhase=jamPhase(JAM_DURATION);
  room.jamReadyAt = now + JAM_COOLDOWN;
  io.to(room.code).emit("monster:jammed", { name: monster.name, duration: JAM_DURATION, readyAt: room.jamReadyAt, pulses: JAM_PULSES });
}

function updateSurvivors(room:Room, alive:Player[], now:number) {
  for (const player of alive) {
    const running=player.sprint && !player.exhausted && now-player.lastMoveAt<180 && !player.carriedBy && !player.hidden;
    player.stamina=now<player.adrenalineUntil ? 100 : Math.min(100,Math.max(0,player.stamina+TICK*(player.holding?-22:running?-SPRINT_DRAIN:10)));
    if(player.stamina<=0){player.exhausted=true;player.sprint=false;}
    else if(player.stamina>=30) player.exhausted=false;
    if(!player.hidden || player.exhausted) player.holding=false;
    const glass=!player.carriedBy && GLASS.some(g=>Math.hypot(player.x-g.x,player.z-g.z)<.82);
    if(glass && !player.glass && !player.crouching){
      noiseToMonster(room,player,"glass",30);
      io.to(room.code).emit("ward:event",{kind:"glass",x:player.x,z:player.z});
    }
    player.glass=glass;
    if (!player.hidden && player.exhausted && now >= player.breathAt) {
      player.breathAt=now+1850;
      noiseToMonster(room,player,"breath",5.5);
    }
    if (player.carriedBy || player.work || player.battery <= 0) continue;
    const lightOn = !player.hidden && player.flashlight && !lightsOff(room) && !(room.extra && humidityOut(player,now));
    if (player.usingTablet || lightOn) {
      const rate = player.usingTablet ? BATTERY_DRAIN.tablet : BATTERY_DRAIN.flashlight;
      player.battery = Math.max(0, player.battery - rate * TICK);
      if (!player.battery) player.flashlight = player.usingTablet = false;
    }
  }
}

function strikeGate(room:Room,monster:Player,now:number):ActionResult {
  if(room.gateHits===undefined || monster.role!=="monster" || room.monsterStunned ||
     now<monster.nextScareAt || monster.work)return {ok:false};
  const dx=LAB_GATE.x-monster.x,dz=LAB_GATE.z-monster.z;
  if(dx<=0 || dx>2.15 || Math.abs(dz)>1.55 || Math.cos(monster.yaw-yawTo(dx,dz))<.65)
    return {ok:false,message:"Acércate y mira la compuerta."};
  monster.nextScareAt=now+GATE_HIT_MS;
  updateSeal(room,++room.gateHits>=GATE_HITS);
  return {ok:true};
}

function updateSeal(room:Room,broken:boolean){
  if(broken){
    room.gateHits=undefined;
    room.closed=room.closed.filter(id=>id!==LAB_GATE.id);
    room.layout=collisionLayout(room.closed,[...room.blocks.keys()],!!room.extra);
  }
  io.to(room.code).emit("world:sound",{x:LAB_GATE.x,z:LAB_GATE.z,kind:broken?"gateBreak":"gateHit"});
  sendRoomState(room);
}

function gameTick(): void {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.phase !== "playing" || room.pausedAt) continue;
    if (room.introUntil) {
      const left=room.introUntil-now;
      const beast=findMonster(room);
      if (left>INTRO_MS-GLASS_MS && beast) {
        const active=survivorsList(room).filter(p=>p.skippedIntro);
        if(active.length){
          for(const p of active)finishWork(room,p,now);
          updateSurvivors(room,active,now);
          sendRoomState(room,false);
        }
        continue;
      }
      if(beast && !beast.skippedIntro){
        beast.skippedIntro=true;
        beast.lastStateAt=now;
        io.to(room.code).emit("world:sound",{x:MONSTER_SPAWN.x,z:MONSTER_SPAWN.z,kind:"glass"});
        sendRoomState(room);
      }
      if(left<=0){
        room.introUntil=undefined;
        for(const p of room.players.values())if(!p.skippedIntro)p.lastStateAt=now;
        sendRoomState(room);
      }
    }
    const players = [...room.players.values()];
    const monster = findMonster(room);
    if (!monster) {
      endGame(room, "won", "El monstruo abandonó la partida. Los supervivientes ganan.");
      continue;
    }
    // Un celador inactivo no debe encerrar piezas ni bloquear el acceso a Contención.
    if(room.gateHits!==undefined && now-room.startedAt>=GATE_RELEASE_MS)updateSeal(room,true);
    if(room.flashes?.length){
      room.flashes=room.flashes.filter(f=>{
        if(f.at>now)return true;
        io.to(room.code).emit("world:sound",{x:f.x,z:f.z,kind:"slam"});
        if(!room.duel && Math.hypot(monster.x-f.x,monster.z-f.z,floorY(monster.x)-floorY(f.x))<=FLASH.radius &&
           hasLineOfSight(f.x,f.z,monster.x,monster.z,undefined,room.layout)){
          room.blindUntil=now+FLASH.blind;
          room.dashUntil=0;
          monster.work=null;
        }
        return false;
      });
    }
    advanceDuel(room,monster,now);
    if(room.phase!=="playing")continue;
    const disabled=room.extra?.disabled;
    if(disabled && room.extra && now>=room.extra.repairAt){
      room.closed=room.closed.filter(id=>id!==disabled);
      room.extra.disabled="";
      room.layout=collisionLayout(room.closed,[...room.blocks.keys()],true);
      sendRoomState(room);
    }
    for(const [id,until] of room.blocks) if(now>=until) moveCart(room,id,false);
    for(const p of players) finishWork(room,p,now);
    if(players.every(p=>p.id===BOT_ID || pendingLeave.has(p.id))) continue;
    const survivors = players.filter((player) => player.role === "survivor");
    for (const p of survivors) {
      if (!p.respawnAt || now < p.respawnAt) continue;
      p.respawnAt = 0;
      Object.assign(p, room.extra?.core.operator ? room.extra.core.respawn() : respawnPoint(monster));
      p.yaw = p.pitch = p.beamYaw = 0;
      io.to(p.id).emit("player:snap", { x: p.x, z: p.z, lives: p.lives });
    }
    const alive = survivors.filter(player=>!player.caught && !player.respawnAt && (!room.introUntil || player.skippedIntro));
    // Una sola fase por tick para la vista, el consumo y el movimiento.
    room.jamPhase=jamPhase(room.jamUntil-now);

    const beamStun = !lightsOff(room) && alive.some((player) => {
      if (!player.flashlight || player.battery <= 0 || player.hidden || (room.extra && humidityOut(player,now))) return false;
      const dx = monster.x - player.x;
      const dz = monster.z - player.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 11) return false;
      const height = floorY(player.x) - floorY(monster.x) + (player.crouching ? 1.08 : 1.65) + Math.tan(player.pitch) * distance;
      if (height < -0.12 * distance || height > 2.25 + 0.12 * distance) return false;
      // Apuntar no basta: un muro o armario entre los dos corta el haz.
      if (!hasLineOfSight(player.x, player.z, monster.x, monster.z, undefined, room.layout)) return false;
      return Math.abs(wrapAngle(yawTo(dx, dz) - player.beamYaw)) < 0.27;
    });
    const s=room.shift;
    const prey=room.duel || now<(room.blindUntil??0)?undefined:room.hunter?.chooseTarget(monster,alive,now,room.layout);
    if(prey && room.hunter && now>=s.hushReady && !room.monsterStunned && !s.exitAt && room.hunter.difficulty!=="calm"){
      const target=prey;
      if(Math.hypot(target.x-monster.x,target.z-monster.z)<12 && !hasLineOfSight(target.x,target.z,monster.x,monster.z,undefined,room.layout)){
        s.quietUntil=now+4000; s.hushReady=now+HUSH_COOLDOWN;
      }
    }
    const event=alive.length?s.incident(now):undefined;
    if(event){
      const p=alive[Math.floor(Math.random()*alive.length)];
      const nearest=event!=="slam"?undefined:DOORS.filter(d=>!room.closed.includes(d.id) && !players.some(q=>distanceToBoxCenter(d,q.x,q.z)<.8))
        .sort((a,b)=>distanceToBoxCenter(a,p.x,p.z)-distanceToBoxCenter(b,p.x,p.z))[0];
      const origin=event==="slam" && nearest?nearest:
        event==="tv" || event==="phone"?{x:5.5,z:1.25}:
        event==="knock"?DOORS.reduce((a,b)=>distanceToBoxCenter(a,p.x,p.z)<distanceToBoxCenter(b,p.x,p.z)?a:b):
        event==="lift"?EXIT_POINT:event==="whisper"?{x:p.x+Math.sin(p.yaw)*1.5,z:p.z+Math.cos(p.yaw)*1.5}:p;
      if(event==="slam" && nearest && distanceToBoxCenter(nearest,p.x,p.z)<10){
        room.closed.push(nearest.id);
        room.layout=collisionLayout(room.closed,[...room.blocks.keys()],!!room.extra);
      }
      if(event==="blackout") s.blackout(p.x,p.z,now);
      io.to(room.code).emit("ward:event",{kind:event,x:origin.x,z:origin.z});
    }
    if(nearStand(monster.x,monster.z,s.tipped(now),room.layout))s.slowedUntil=now+420;
    room.monsterStunned = s.illuminate(beamStun,now) || now < room.flareUntil || now<(room.pushedUntil??0);
    // La interferencia no se cancela aunque iluminen al monstruo mientras se activa.
    if (room.monsterStunned) room.dashUntil = 0;
    // En práctica, el celador gasta el mismo apagón si mantienen el haz.
    if (!room.duel && room.hunter && now>=(room.pushedUntil??0) && beamStun && now>=s.botBlackoutAt && !monster.work &&
        now>=room.flareUntil && now>=room.jamReadyAt) {
      activateJam(room,monster,now);

    }
    if(room.hunter && room.gateHits!==undefined && !room.monsterStunned){
      if(monster.x<LAB_GATE.x-1.4){
        monster.x=Math.min(LAB_GATE.x-1.4,monster.x+TICK*SPEED.monsterDarkWalk);
      }else strikeGate(room,monster,now);
    }
    if(!room.duel && room.hunter && (room.shift.exitAt || room.extra?.heliAt || room.extra?.done.includes("chains")) && !room.rageUsed) rage(room,monster,now);
    if (!room.duel && room.hunter && !monster.work && !room.monsterStunned) {
      const door = DOORS.find(d => room.closed.includes(d.id) && distanceToBoxCenter(d, monster.x, monster.z) < (room.blocks.has(d.id)?1.6:.84));
      if (door) {
        const key=doorKey(door.id,!!room.extra);
        if(key && !room.cards.includes(key)) room.hunter.hear({x:0,z:door.z});
        else toggleDoor(room, monster, door.id);
      }
    }
    if(room.hunter && now>=(room.blindUntil??0) && !room.duel && !monster.work && !room.monsterStunned && now>=monster.searchReadyAt){
      for(const hiddenPlayer of alive){
        if(!hiddenPlayer.hidden || hiddenPlayer.holding)continue;
        const refuge=nearestHideSpot(monster.x,monster.z,1.6,hiddenPlayer.hideId??undefined,room.layout);
        if(refuge && refuge.id===hiddenPlayer.hideId){
          monster.searchReadyAt=now+4400;
          io.to(room.code).emit("hiding:open",{id:refuge.id});
          io.to(hiddenPlayer.id).emit("hiding:searched",{kind:refuge.hide});
          if(Math.random()<(refuge.hide==="bed"?.2:.78)){
            const point=hiddenPlayer.entry??hideExit(refuge);
            const safe=resolveMove(point.x,point.z,false,room.layout);
            hiddenPlayer.hidden=false;hiddenPlayer.hideId=null;hiddenPlayer.usingTablet=false;
            Object.assign(hiddenPlayer,safe);
            io.to(hiddenPlayer.id).emit("player:snap",safe);
          }
          break;
        }
      }
    }
    if (room.hunter && room.gateHits===undefined && prey && !monster.work && !room.monsterStunned && room.hunter.advance(monster, prey, now, TICK*(s.slowedUntil>now?.4:room.rageUntil>now?1.45:1), room.layout,room.extra?room.cards:undefined)
        && now >= prey.safeUntil && now >= monster.nextScareAt) {
      attackPlayer(room, monster, prey, now);
      continue;
    }

    updateSurvivors(room,alive,now);

    if (!room.extra?.core.operator && survivors.every((player) => player.caught)) {
      endGame(room, "lost", "El hospital se quedó sin supervivientes con vida.");
      continue;
    }

    const stillAlive = alive;
    if(room.extra?.advance(now,survivors.filter(p=>!p.caught).length,(id,wheel)=>{
      const p=room.players.get(id);
      return !!p && !p.caught && !p.respawnAt && !p.hidden && !p.work && !p.carriedBy && !p.carrying &&
        !p.usingTablet && !room.duel?.participant(id) && !pendingLeave.has(id) && p.vaultUntil<=now &&
        Math.hypot(p.x-wheel.x,p.z-wheel.z)<=2.4 && hasLineOfSight(p.x,p.z,wheel.x,wheel.z,undefined,room.layout);
    })){
      room.closed=room.closed.filter(id=>id!=="sluice");
      room.layout=collisionLayout(room.closed,[...room.blocks.keys()],true);
      io.to(room.code).emit("equipment:notice","Compuerta abierta · Reúnanse al fondo del desagüe.");
      io.to(room.code).emit("world:sound",{kind:"metal",...DRAIN});
      sendRoomState(room);
    }

    for (const carrier of stillAlive) {
      if (!carrier.carrying) continue;
      const target = room.players.get(carrier.carrying);
      if (!target || target.carriedBy !== carrier.id) continue;
      const backX = carrier.x + Math.sin(carrier.yaw) * 0.62;
      const backZ = carrier.z + Math.cos(carrier.yaw) * 0.62;
      const carriedSpot = resolveMove(backX, backZ, false, room.layout);
      const clear = hasLineOfSight(carrier.x, carrier.z, carriedSpot.x, carriedSpot.z, undefined, room.layout);
      target.x = clear ? carriedSpot.x : carrier.x;
      target.z = clear ? carriedSpot.z : carrier.z;
      target.yaw = carrier.yaw;
      target.sprint = false;
      if (now >= carrier.nextCarryNoiseAt) {
        noiseToMonster(room, carrier, "limp", 16);
        carrier.nextCarryNoiseAt = now + 1200;
      }
    }

    for (const survivor of stillAlive) {
      // El aviso depende de la distancia de cada superviviente al celador.
      if (now >= s.quietUntil && now >= survivor.nextFootstepAt) {
        const dx = monster.x - survivor.x;
        const dz = monster.z - survivor.z;
        const distance = Math.hypot(dx,dz);
        if (distance < 22) {
          io.to(survivor.id).emit("sound:creak", { yaw: yawTo(dx,dz), distance });
          survivor.nextFootstepAt = now + 660 + 39 * distance + Math.random() * 150;
        } else survivor.nextFootstepAt = now + 250;
      }
      if (survivor.hidden || survivor.carriedBy || now < survivor.nextNoiseAt) continue;
      const moving = now - survivor.lastMoveAt < 250;
      if (!moving) continue;
      if (survivor.sprint) {
        noiseToMonster(room, survivor, "steps", 12);
        survivor.nextNoiseAt = now + 550 + Math.random() * 350;
      } else if (survivor.injured) {
        noiseToMonster(room, survivor, "limp", 14);
        survivor.nextNoiseAt = now + 1300 + Math.random() * 600;
      }
    }

    if(room.extra?.core.operator){
      if(!updateProtocol(room,now))sendRoomState(room,false);
      continue;
    }
    if(room.extra && !room.duel && !survivors.some(p=>p.respawnAt) && stillAlive.length){
      const together=(point:{x:number;z:number})=>stillAlive.every(p=>Math.hypot(p.x-point.x,p.z-point.z)<EXIT_RADIUS);
      if(room.extra.heliAt && now>=room.extra.heliAt && together(PAD)){
        endGame(room,"won","El helicóptero evacuó al grupo desde la azotea.","air");continue;
      }
      if(room.extra.done.includes("sluice") && together(DRAIN)){
        endGame(room,"won","El grupo escapó por los túneles de contención.","drain");continue;
      }
    }
    const everyoneAtExit = !survivors.some(p => p.respawnAt) && stillAlive.length > 0 && stillAlive.every((player) => Math.hypot(player.x - EXIT_POINT.x, player.z - EXIT_POINT.z) < EXIT_RADIUS);
    if (!room.duel && s.exitAt && now>=s.exitAt && everyoneAtExit) {
      endGame(room, "won", "La salida cedió. El grupo escapó del hospital.","main");
      continue;
    }

    sendRoomState(room,false);
  }
}

function handleLeave(socketId: string): void {
  const room = roomOfPlayer.get(socketId);
  if (!room) return;
  const leaving = room.players.get(socketId);
  if (leaving && room.phase === "playing") passParts(room, leaving);
  if (leaving?.carrying) releaseCarry(room, leaving, true);
  for (const player of room.players.values()) {
    if (player.carriedBy === socketId) player.carriedBy = null;
  }
  if(room.duel?.participant(socketId))room.duel=undefined;
  room.players.delete(socketId);
  roomOfPlayer.delete(socketId);
  if (room.players.size === (room.hunter || room.review ? 1 : 0)) {
    rooms.delete(room.code);
    refreshRooms();
    return;
  }
  if (room.hostId === socketId) room.hostId = [...room.players.keys()].find(id=>id!==BOT_ID) ?? "";
  if (room.phase === "playing") {
    const monster = findMonster(room);
    const survivors = [...room.players.values()].filter((player) => player.role === "survivor");
    if (!monster) {
      endGame(room, "won", "El monstruo abandonó la partida. Los supervivientes ganan.");
      return;
    }
    if(room.extra?.core.operator && survivors.length){
      if(!updateProtocol(room,Date.now()))sendRoomState(room);
      return;
    }
    if (survivors.length === 0) {
      endGame(room, "lost", "Todos los supervivientes se fueron.");
      return;
    }
    if (survivors.every((player) => player.caught)) {
      endGame(room, "lost", "El pasillo se quedó en silencio. El monstruo atrapó a todos.");
      return;
    }
  }
  sendRoomState(room);
}

io.on("connection", (socket) => {
  connectBook(socket);
  socket.on("net:ping", (ack:unknown) => {
    if (typeof ack==="function") ack();
  });
  // Las actualizaciones volátiles no renuevan el último paquete recuperable de Socket.IO.
  // Mantener el punto de recuperación incluso si la sala permanece inactiva.
  const anchor=setInterval(()=>{
    if(roomOfPlayer.has(socket.id)) socket.emit("room:anchor",Date.now());
  },10000);
  socket.once("disconnect",()=>clearInterval(anchor));
  if(socket.recovered){
    clearTimeout(pendingLeave.get(socket.id));
    pendingLeave.delete(socket.id);
    const room=roomOfPlayer.get(socket.id);
    const player=room?.players.get(socket.id);
    if(room && player){
      socket.emit("player:snap",{x:player.x,z:player.z,yaw:player.yaw});
      sendRoomState(room);
    }else {
      for(const code of socket.rooms) if(code!==socket.id) socket.leave(code);
      socket.emit("room:expired");
    }
  }
  if(!roomOfPlayer.has(socket.id)){
    socket.join(directory);
    socket.emit("rooms:list",openRooms());
  }
  socket.on("profile:set",(look:number)=>{
    const room=roomOfPlayer.get(socket.id);
    const p=room?.players.get(socket.id);
    if(!room || !p || !Number.isInteger(look) || look<0 || look>=6) return;
    p.look=look;
    sendRoomState(room);
  });
  socket.on("duel:press",(id:number,beat:number)=>{
    const room=roomOfPlayer.get(socket.id);
    if(!room || room.pausedAt || !room.duel || room.duel.id!==id)return;
    room.duel.press(socket.id,beat,Date.now());
  });
  const getRoom = (): { room: Room; player: Player } | null => {
    const room = roomOfPlayer.get(socket.id);
    const player = room?.players.get(socket.id);
    if (!room || room.pausedAt || room.duel?.participant(socket.id) || !player || player.work || player.respawnAt) return null;
    if (room.introUntil && !player.skippedIntro) return null;
    return { room, player };
  };

  socket.on("room:create", (payload: { name?: string; mode?:Mode; solo?:boolean; review?:boolean; seed?:number; pose?:ReviewPose }, acknowledge?: (result: JoinResult) => void) => {
    if (roomOfPlayer.has(socket.id)) return acknowledge?.({ ok: false, message: "Ya estás dentro de una sala." });
    const code = makeCode();
    const room: Room = {
      review:payload?.review===true || undefined,
      unlisted:payload?.solo===true || payload?.review===true,
      mode:payload?.mode==="extended"?"extended":"original",
      shift:new Shift(),
      code,
      hostId: socket.id,
      phase: "lobby",
      pausedAt: 0, startedAt: 0,
      report: { seconds:0, collected:0, heals:0, scares:0 },
      players: new Map(),
      pickups: [],
      panel: emptyParts(),
      cards:[],broken:[],blocks:new Map(),rageUntil:0,rageUsed:false,
      closed: [], layout: OBSTACLES, doorReady: new Map(),
      monsterStunned: false,
      flareUntil: 0,
      jamUntil: 0,
      jamPhase: "normal",
      jamReadyAt: 0,
      dashUntil: 0,
      dashReadyAt: 0,
    };
    room.players.set(socket.id, freshPlayer(socket.id, String(payload?.name ?? ""), 0));
    if(room.review){
      const player=room.players.get(socket.id)!;
      player.review=true;
      if(Number.isInteger(payload.seed))room.reviewSeed=payload.seed;
      // El celador ocupa su lugar en la partida sin ejecutar la IA de práctica.
      room.players.set(BOT_ID,freshPlayer(BOT_ID,"El celador",1));
      startGame(room,BOT_ID);
      if(validPose(payload.pose))placeReviewer(room,player,payload.pose);
    }
    rooms.set(code, room);
    roomOfPlayer.set(socket.id, room);
    socket.leave(directory);
    socket.join(code);
    acknowledge?.({ ok: true, code, playerId: socket.id });
    sendRoomState(room);
  });

  socket.on("review:move",(data:{pose?:ReviewPose;route?:EscapeRoute},ack?:(r:ActionResult)=>void)=>{
    const room=roomOfPlayer.get(socket.id);
    const p=room?.players.get(socket.id);
    if(!room?.review || !room.unlisted || room.hostId!==socket.id || !p?.review ||
       room.phase!=="playing" || !room.pausedAt || !validPose(data?.pose))
      return ack?.({ok:false,message:"Solo disponible en la pausa de pruebas."});
    if(p.hidden || p.work || p.respawnAt || p.caught || room.duel || room.extra?.core.operator)
      return ack?.({ok:false,message:"Sal del escondite o termina la acción antes de viajar."});
    if(data.route!==undefined){
      if(data.route!=="main" && (!room.extra || !["air","drain","core"].includes(data.route)))
        return ack?.({ok:false,message:"Ruta no disponible."});
      prepareReview(room,data.route);
    }
    placeReviewer(room,p,data.pose);
    socket.emit("player:snap",{x:p.x,z:p.z,yaw:p.yaw});
    sendRoomState(room);
    ack?.({ok:true});
  });

  socket.on("review:finish",(kind:unknown,ack?:(result:ActionResult)=>void)=>{
    const room=roomOfPlayer.get(socket.id),p=room?.players.get(socket.id),m=room && findMonster(room);
    if(!room?.review || room.hostId!==socket.id || !room.pausedAt || room.phase!=="playing" ||
       !p || !m || p.hidden || p.work || p.caught || p.carrying || room.duel || room.extra?.core.operator ||
       (kind!=="slam" && kind!=="sweep"))return ack?.({ok:false,message:"Busca un espacio libre y termina la acción."});
    room.previewOrigin={x:m.x,z:m.z,yaw:m.yaw};
    Object.assign(m,resolveMove(p.x-Math.sin(p.yaw),p.z-Math.cos(p.yaw),false,room.layout));
    m.yaw=wrapAngle(p.yaw+Math.PI);
    room.duel=new Duel(room.pausedAt-DECIDE_MS+450,p.id,m.id,false,0,kind);
    room.duel.escaped=false;
    ack?.({ok:true});
  });

  socket.on("review:leave",(ack?:(r:ActionResult)=>void)=>{
    const room=roomOfPlayer.get(socket.id);
    if(!room?.review || room.hostId!==socket.id)return ack?.({ok:false});
    socket.leave(room.code);
    handleLeave(socket.id);
    socket.join(directory);
    socket.emit("rooms:list",openRooms());
    ack?.({ok:true});
  });

  socket.on("room:join", (payload: { code?: string; name?: string }, acknowledge?: (result: JoinResult) => void) => {
    if (roomOfPlayer.has(socket.id)) return acknowledge?.({ ok: false, message: "Ya estás dentro de una sala." });
    const code = String(payload?.code ?? "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return acknowledge?.({ ok: false, message: "No encontramos esa sala. Revisa el código." });
    if (room.unlisted || room.phase !== "lobby") return acknowledge?.({ ok: false, message: "La partida ya empezó. Espera a que termine o crea otra sala." });
    room.players.set(socket.id, freshPlayer(socket.id, String(payload?.name ?? ""), room.players.size));
    roomOfPlayer.set(socket.id, room);
    socket.leave(directory);
    socket.join(code);
    acknowledge?.({ ok: true, code, playerId: socket.id });
    sendRoomState(room);
  });

  socket.on("game:start", (request?: Difficulty | {level: Difficulty; intro: boolean; monsterId?: string; bot?: boolean} | ((result: ActionResult) => void), ack?: (result: ActionResult) => void) => {
    const acknowledge = typeof request === "function" ? request : ack;
    const level = request && typeof request === "object" ? request.level : request;
    const ctx = getRoom();
    if (!ctx) return acknowledge?.({ ok: false, message: "Entra en una sala primero." });
    const { room } = ctx;
    if (room.hostId !== socket.id) return acknowledge?.({ ok: false, message: "Solo el anfitrión puede empezar la partida." });
    const monsterId = request && typeof request === "object" ? request.monsterId : undefined;
    const bot=typeof request==="object" && request?.bot===true;
    if (monsterId !== undefined && (bot || room.players.size < 2 || !room.players.has(monsterId) || pendingLeave.has(monsterId))) {
      return acknowledge?.({ok:false, message:"Elige a un jugador conectado o selecciona Aleatorio."});
    }
    if (room.phase === "lobby" && (room.players.size === 1 || bot)) {
      room.cooperative=room.players.size>1;
      room.hunter = new PracticeHunter(level === "calm" || level === "nightmare" ? level : "normal");
      room.players.set(BOT_ID, freshPlayer(BOT_ID, "El celador", 1));
    }
    if (!startGame(room, monsterId)) return acknowledge?.({ ok: false, message: "No se pudo iniciar la partida." });
    if (request && typeof request === "object" && request.intro === true) {
      room.introUntil = room.startedAt+INTRO_MS;
      room.startedAt+=GLASS_MS;
      room.gateHits=0;
      room.closed.push(LAB_GATE.id);
      room.layout=collisionLayout(room.closed,[],!!room.extra);
      room.shift.nextEvent += INTRO_MS;
    }
    refreshRooms();
    io.to(room.code).emit("game:started", { code: room.code });
    sendRoomState(room);
    acknowledge?.({ ok: true });
  });

  socket.on("intro:skip", () => {
    const room=roomOfPlayer.get(socket.id);
    const player=room?.players.get(socket.id);
    if (!room?.introUntil || room.phase!=="playing" || player?.role!=="survivor" || player.skippedIntro) return;
    player.skippedIntro=true;
    player.lastStateAt=Date.now();
    sendRoomState(room);
  });

  socket.on("practice:pause", (paused: boolean) => {
    const room = roomOfPlayer.get(socket.id);
    if (!room || (!room.hunter && !room.review) || room.cooperative || room.introUntil || room.phase !== "playing" || typeof paused !== "boolean" || paused === !!room.pausedAt) return;
    const now = Date.now();
    if (paused) room.pausedAt = now;
    else {
      const elapsed = now - room.pausedAt;
      for(const item of room.pickups)if(item.readyAt && item.readyAt>room.pausedAt)item.readyAt+=elapsed;
      room.pausedAt = 0;
      room.startedAt += elapsed;
      if(room.duel)room.duel.start+=elapsed;
      if(room.pushedUntil)room.pushedUntil+=elapsed;
      room.shift.resume(elapsed);
      room.extra?.resume(elapsed);
      if(room.blindUntil)room.blindUntil+=elapsed;
      for(const f of room.flashes??[])f.at+=elapsed;
      if (room.flareUntil) room.flareUntil += elapsed;
      if (room.jamUntil) room.jamUntil += elapsed;
      if (room.jamReadyAt) room.jamReadyAt += elapsed;
      if (room.rageUntil) room.rageUntil += elapsed;
      for (const [id, t] of room.blocks) room.blocks.set(id, t + elapsed);
      for (const [id, t] of room.doorReady) room.doorReady.set(id, t + elapsed);
      for (const p of room.players.values()) {
        if (p.work) p.work.start += elapsed;
        for (const k of ["adrenalineUntil","respawnAt","safeUntil","vaultUntil","nextScareAt","flareReadyAt","nextNoiseAt","nextFootstepAt","lastMoveAt","lastStateAt"] as const)
          if (p[k]) p[k] += elapsed;
      }
    }
    sendRoomState(room);
  });

  socket.on("team:signal", (id?: string) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing" || (ctx.room.hunter && !ctx.room.cooperative)) return;
    const { room, player } = ctx;
    if (player.role !== "survivor" || player.caught || player.signalReady > Date.now()) return;
    const item = room.pickups.find(p => p.id === id && !p.collected);
    if (id && (!item || Math.hypot(player.x-item.x,player.z-item.z)>5 ||
      !hasLineOfSight(player.x,player.z,item.x,item.z,undefined,room.layout))) return;
    player.signalReady = Date.now() + 2500;
    const point = item ?? player;
    const signal: TeamSignal = {
      from: player.id, kind: item?.kind ?? (player.injured ? "help" : "meet"),
      x: point.x, z: point.z, pickupId: item?.id
    };
    for (const mate of survivorsList(room)) io.to(mate.id).emit("team:signal",signal);
  });

  socket.on("room:lobby", () => {
    const ctx = getRoom();
    if (!ctx || ctx.room.review || ctx.room.phase === "playing" || ctx.room.phase === "lobby") return;
    resetRoom(ctx.room);
  });

  socket.on("player:state", (state: { x?: number; z?: number; yaw?: number; sprint?: boolean; flashlight?: boolean; beamYaw?: number; pitch?: number; crouching?: boolean; tablet?: boolean }) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return;
    const { room, player } = ctx;
    const now = Date.now();
    const dt = Math.min(0.5, Math.max(0.01, (now - player.lastStateAt) / 1000));
    player.lastStateAt = now;
    if (Number.isFinite(state?.yaw)) player.yaw = Number(state.yaw);
    if (player.caught || player.carriedBy) return;
    player.usingTablet = Boolean(state?.tablet) && player.hasTablet && player.battery > 0;
    if(player.usingTablet)record(player,"item:tablet");
    if (player.hidden) return;
    player.sprint = !player.exhausted && !player.injured && Boolean(state?.sprint);
    player.crouching = Boolean(state?.crouching);
    player.pitch = Number.isFinite(state?.pitch) ? Math.max(-1.2, Math.min(1.2, Number(state.pitch))) : 0;
    // Conservar el interruptor para reactivar el haz al terminar el apagón.
    player.flashlight = player.role === "survivor" && !state?.tablet && player.battery > 0 && Boolean(state?.flashlight);

    if(player.flashlight && !lightsOff(room))record(player,"item:flashlight");
    player.beamYaw = Number.isFinite(state?.beamYaw) ? Number(state.beamYaw) : player.yaw;
    const x = Number(state?.x);
    const z = Number(state?.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const moved = Math.hypot(x - player.x, z - player.z);
    if(player.exhausted && moved>SPEED.walk*dt+.15) {
      socket.emit("player:snap",{x:player.x,z:player.z});
      return;
    }
    const baseMax = player.carrying ? MAX_SPEED * CARRY_SPEED_FACTOR : player.role === "monster" && now < room.dashUntil ? MAX_DASH_SPEED : MAX_SPEED;
    const limit = (now < player.vaultUntil ? MAX_VAULT_SPEED : baseMax) * dt + 0.8;
    const frozen = player.role === "monster" && room.monsterStunned && moved > 0.0001;
    const sealed=room.extra?.core.operator && now>=room.extra.core.sealAt && (player.x<CORE_GATE_X)!==(x<CORE_GATE_X);
    if (sealed || moved > limit || frozen || (moved > .25 && !hasLineOfSight(player.x, player.z, x, z, undefined, room.layout))) {
      socket.emit("player:snap", { x: player.x, z: player.z });
      return;
    }
    if (moved > 0.015) player.lastMoveAt = now;
    // Limitar el avance al cruzar un soporte sin cancelar el paso completo.
    const slowed=player.role==="monster" && room.shift.slowedUntil>now;
    const allowed=MAX_DASH_SPEED*.42*dt+.12;
    const ratio=slowed && moved>allowed ? allowed/moved : 1;
    const nx=player.x+(x-player.x)*ratio,nz=player.z+(z-player.z)*ratio;
    const next = resolveMove(nx, nz, player.role === "survivor" && now < player.vaultUntil, room.layout);
    player.x = next.x;
    player.z = next.z;
    if(ratio<1)socket.emit("player:snap",next);
  });

  let lastSpeech=0;
  // Paquetes PCM mono de 50 ms. Sólo se reenvían a quienes puedan oír al emisor.
  socket.on("voice:packet",(pcm:unknown)=>{
    const ctx=getRoom(), now=Date.now();
    if(!ctx || ctx.room.phase!=="playing" || ctx.player.caught || ctx.player.holding ||
       !Buffer.isBuffer(pcm) || pcm.length!==1600 || now-lastSpeech<32) return;
    lastSpeech=now;
    const {room,player:p}=ctx;
    const beast=findMonster(room);
    for(const q of room.players.values()){
      if(p===q || q.caught || q.respawnAt || q.id===BOT_ID) continue;
      const dx=p.x-q.x,dz=p.z-q.z,d=Math.hypot(dx,dz);
      const radio=room.shift.radio && d>10 && p.role===q.role;
      if(!radio && d>=14) continue;
      const muffled=!radio && !hasLineOfSight(p.x,p.z,q.x,q.z,undefined,room.layout);
      const weak=radio && (room.jamUntil>now || !!beast && [p,q].some(w=>Math.hypot(beast.x-w.x,beast.z-w.z)<7));
      io.to(q.id).volatile.emit("voice:data",pcm,{id:p.id,gain:radio?(weak?.33:.8):(1-d/14)*(muffled?.45:1),yaw:yawTo(dx,dz),radio,muffled,weak});
    }
  });

  socket.on("action:breath",(on:boolean)=>{
    const p=getRoom()?.player;
    if(p) p.holding=!!on && p.hidden && !p.exhausted && !p.caught;
  });
  socket.on("drain:release",()=>roomOfPlayer.get(socket.id)?.extra?.release(socket.id));
  socket.on("action:shift",(data:{kind:string,target:string},ack?:(a:ActionResult)=>void)=>{
    const ctx=getRoom(), now=Date.now();
    if(!ctx || ctx.room.phase!=="playing" || typeof data?.target!=="string") return;
    const {room,player:p}=ctx,s=room.shift;
    if(p.caught || p.hidden || p.carriedBy || p.carrying || p.vaultUntil>now) return ack?.({ok:false});
    const near=(d:{x:number,z:number},r=2.25)=>Math.hypot(p.x-d.x,p.z-d.z)<=r && hasLineOfSight(p.x,p.z,d.x,d.z,undefined,room.layout);
    const {kind,target}=data;
    let message="";
    if(s.outageUntil>now && (["accept","clearance","dispatch","generator"].includes(kind) ||
        (kind==="extension" && ["pump","call"].includes(target))))
      return ack?.({ok:false,message:"Sin corriente · "+Math.ceil((s.outageUntil-now)/1000)+" s"});
    if(kind==="clearance" || kind==="accept" || kind==="balance"){
      const ex=room.extra;
      if(!ex || p.role!=="survivor" || p.usingTablet)return ack?.({ok:false});
      const living=survivorsList(room).filter(v=>!v.caught).length;
      const error=ex.core.act(kind,target,p,powered(room.panel),room.layout,living,now);
      if(error)return ack?.({ok:false,message:error});
      if(kind==="clearance"){
        room.closed=room.closed.filter(id=>id!=="seal");
        room.layout=collisionLayout(room.closed,[...room.blocks.keys()],true);
        io.to(room.code).emit("equipment:notice","Sector −4 abierto · Baja por el oeste de Contención.");
      }
      if(kind==="accept"){
        // La terraza necesita una salida libre incluso sin la tarjeta blanca.
        room.closed=room.closed.filter(id=>id!=="sky" && id!=="seal");
        if(ex.disabled==="seal" || ex.disabled==="sky"){ex.disabled="";ex.repairAt=0;}
        room.layout=collisionLayout(room.closed,[...room.blocks.keys()],true);
        room.rageUsed=true;
        room.rageUntil=ex.core.end;
        room.shift.radio=true;
        room.shift.exitAt=now;
        room.hunter?.hear(p);
      }
      sendRoomState(room);
      return ack?.({ok:true});
    }
    if((kind==="extension" || kind==="dispatch" || kind==="safe") && room.extra){
      const action=kind==="dispatch"?"call":kind==="safe"?"cutters":target;
      if(p.role==="monster" && (room.monsterStunned || room.gateHits!==undefined))return ack?.({ok:false});
      const gate=flights.find(f=>"cut:"+f.id===action);
      if(gate?.id==="seal" && room.extra.core.operator)return ack?.({ok:false,message:"La reja está bajo control del núcleo."});
      if(gate && [...room.players.values()].some(q=>!q.caught && Math.abs(q.x-gate.x)<.65 && Math.abs(q.z-gate.z)<1.75))
        return ack?.({ok:false,message:"Hay alguien bajo la reja."});
      const r=room.extra.act(action,p,now,room.cards,room.layout,s,powered(room.panel),kind==="extension"?undefined:target);
      if(!r.ok)return ack?.({ok:false,message:r.message});
      const part=cargoParts.find(k=>k.id===action || k.mount===action);
      if(part)record(p,(part.id===action?"found:":"item:")+part.id);
      if(action==="cutters")record(p,"found:cutters");
      if(action==="chains")record(p,"item:cutters");
      if(gate || r.open){
        if(gate)room.closed.push(gate.id);
        else room.closed=room.closed.filter(id=>id!==r.open);
        room.layout=collisionLayout(room.closed,[...room.blocks.keys()],true);
      }
      io.to(room.code).emit("world:sound",{kind:gate||r.open?"metal":"signal",x:p.x,z:p.z});
      if(r.alarm){
        io.to(room.code).emit("escape:alarm",r.alarm);
        if(action==="call" || action==="chains")room.hunter?.hear(p);
      }
      sendRoomState(room);
      return ack?.({ok:true,message:r.message});
    }
    if(p.role==="monster"){
      if(room.monsterStunned) return ack?.({ok:false});
      if(kind==="trace"){
        if(room.gateHits!==undefined || room.introUntil || room.duel || now<(room.trace?.ready??0))
          return ack?.({ok:false,message:"Rastreo no disponible."});
        let closest:Player|undefined, distance=Infinity;
        for(const human of survivorsList(room)){
          if(human.caught || human.respawnAt || pendingLeave.has(human.id))continue;
          const d=Math.hypot(human.x-p.x,human.z-p.z);
          if(d<distance){closest=human;distance=d;}
        }
        if(!closest)return ack?.({ok:false,message:"No hay supervivientes para rastrear."});
        room.trace={yaw:yawTo(closest.x-p.x,closest.z-p.z),until:now+5000,ready:now+35000};
        record(p,"badge:trace");
        message="Rastro detectado · 5 s";
      }else if(kind==="silent" && now>=s.hushReady){
        s.quietUntil=now+6000;s.hushReady=now+HUSH_COOLDOWN;message="Acecho silencioso · 6 s";
      }else if(kind==="decoy" && now>=s.trickReady){
        const door=DOORS.find(d=>room.closed.includes(d.id)&&Math.hypot(d.x-p.x,d.z-p.z)<2.1 && hasLineOfSight(p.x,p.z,d.x,d.z,d.id,room.layout));
        const prop=room.layout.find(o=>o.vault && near(o,3));
        if(door && !s.scratches.includes(door.id)) s.scratches.push(door.id);
        const source=door||prop||p;
        s.trickReady=now+DECOY_COOLDOWN;
        io.to(room.code).emit("ward:event",{kind:door?"knock":prop?"drag":"steps",x:source.x,z:source.z});
        message=door?"Puerta marcada":prop?"Arrastre":"Pasos falsos";
      }
    }else if(kind==="search"){
      const drawers=drawersFor(!!room.extra);
      const i=drawers.findIndex(d=>d.id===target);
      if(i>=0 && !s.searched.includes(target) && near(drawers[i])){
        const item=s.search(i);
        if(item)room.pickups.push({...drawerDrop(i),kind:item,collected:false,readyAt:now+DRAWER_FLIGHT_MS});
        message=item?"":"Carpeta vacía. Busca en el otro cajón de esta sala.";
        noiseToMonster(room,p,"rustle",16);
        io.to(room.code).emit("world:sound",{...drawers[i],kind:"door"});
        sendRoomState(room);
        return ack?.({ok:true,message:message||undefined});
      }
    }else if(kind==="tip"){
      const i=TIPPABLE.findIndex((_,n)=>String(n)===target);
      if(i>=0 && now>=s.tipUntil[i] && near(TIPPABLE[i])){
        s.tipUntil[i]=now+8000;message="Soporte volcado · 8 s";
        noiseToMonster(room,p,"vault",24);
        io.to(room.code).emit("ward:event",{...TIPPABLE[i],kind:"drag"});
      }
    }else if(kind==="generator" && near(room.extra?stations.find(d=>d.id==="keypad")!:PANEL,room.extra?2.4:2) && powered(room.panel)){
      if(!s.startExit(target,now)){
        if(!s.exitAt && now===s.nextTry-900){
          noiseToMonster(room,p,"door",40);
          const monster=findMonster(room);
          if(room.extra && monster)io.to(monster.id).emit("escape:alarm","Intento de salida · Urgencias");
        }
        return ack?.({ok:false,message:"Comprueba los informes y el orden de los relés."});
      }
      if(room.extra)room.hunter?.hear(p);
      message=room.extra?"Código correcto. Reúne al equipo en Urgencias.":"Generador activo. Vuelve a la salida.";
      io.to(room.code).emit("ward:event",{...PANEL,kind:"evacuate"});
    }
    if(message) sendRoomState(room);
    ack?.({ok:!!message,message:message||"Acción no disponible."});
  });

  socket.on("action:work", (data:{kind:Activity["kind"];target:string},ack?:(result:ActionResult)=>void)=>{
    const ctx=getRoom();
    if(!ctx || ctx.room.phase!=="playing" || typeof data?.target!=="string") return ack?.({ok:false});
    const result=beginWork(ctx.room,ctx.player,data.kind,data.target);
    if(result.ok) sendRoomState(ctx.room);
    ack?.(result);
  });
  socket.on("monster:rage",(ack?:(result:ActionResult)=>void)=>{
    const ctx=getRoom();
    if(!ctx || ctx.room.phase!=="playing") return ack?.({ok:false});
    const result=rage(ctx.room,ctx.player,Date.now());
    ack?.(result);
  });

  socket.on("action:door", (id: string, ack?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return;
    const result = toggleDoor(ctx.room, ctx.player, id);
    ack?.(result);
    if (result.ok) sendRoomState(ctx.room);
  });

  socket.on("action:collect", (id: string, acknowledge?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing" || ctx.player.role !== "survivor" || ctx.player.caught || ctx.player.hidden)
      return acknowledge?.({ok:false, message:"No puedes recoger objetos ahora."});
    const { room, player } = ctx;
    let best: Pickup | undefined;
    let bestDistance = 1.9;
    for (const pickup of room.pickups) {
      if (pickup.id !== id || pickup.collected || !hasLineOfSight(player.x, player.z, pickup.x, pickup.z, undefined, room.layout)) continue;
      const distance = Math.hypot(pickup.x - player.x, pickup.z - player.z);
      if (distance < bestDistance) {
        best = pickup;
        bestDistance = distance;
      }
    }
    if (!best) return acknowledge?.({ ok: false, message: "Acércate un poco más." });
    if(best.readyAt && best.readyAt>(room.pausedAt || Date.now()))return acknowledge?.({ok:false});
    if (best.kind === "battery" && player.battery >= 99) return acknowledge?.({ ok: false, message: "La batería está llena." });
    best.collected = true;
    room.report.collected++;
    const kind=best.kind;
    if(room.extra && (kind==="black" || kind==="fuse")){
      room.extra.core.collect(kind);
      if(kind==="black" && room.extra.core.digits.length===1){
        for(const human of survivorsList(room))record(human,"secret:core");
        io.to(room.code).emit("equipment:notice","Ruta descubierta · El último turno. Abre el diario.");
      }
    }
    const report=kind==="report-a" || kind==="report-b";
    if(report)room.shift.collectReport(kind);
    if(best.kind==="radio")room.shift.radio=true;
    record(player,(kind==="black" || kind==="fuse" || colors[best.kind] || best.kind==="battery" || best.kind==="radio" || report?"item:":"found:")+best.kind);
    if (colors[best.kind]){
      room.cards.push(best.kind);
      const access=flights.find(f=>f.key===best.kind);
      if(room.extra && (best.kind==="yellow" || access)){
        room.closed=room.closed.filter(id=>access?id!==access.id:!id.startsWith("maintenance-"));
        room.layout=collisionLayout(room.closed,[...room.blocks.keys()],true);
      }
    }
    if (best.kind === "battery") player.battery = Math.min(100, player.battery + 45);
    if (best.kind === "medkit") player.medkits += 1;
    if (best.kind === "flashbang") player.flashbangs++;
    if (best.kind === "flare") player.flares += 1;
    if (best.kind === "adrenaline") player.doses++;
    if (best.kind === "tablet") {
      for (const survivor of survivorsList(room)) survivor.hasTablet = true;
    }
    if (best.kind === "lever" || best.kind === "switch" || best.kind === "cable") player.parts[best.kind]++;
    io.to(room.code).emit("pickup:found", { playerId: player.id, kind: best.kind });
    noiseToMonster(room, player, "rustle", 9);
    acknowledge?.({ ok: true });
    sendRoomState(room);
  });

  socket.on("action:adrenaline", (ack?: (result:ActionResult)=>void) => {
    const ctx=getRoom(), now=Date.now();
    if(!ctx || ctx.room.phase!=="playing") return ack?.({ok:false});
    const {room,player:p}=ctx;
    if(p.role!=="survivor" || p.caught || p.hidden || p.carriedBy || p.vaultUntil>now || !p.doses || p.adrenalineUntil>now)
      return ack?.({ok:false,message:"No puedes usar adrenalina ahora."});
    p.doses--;
    record(p,"item:adrenaline");
    p.adrenalineUntil=now+ADRENALINE.duration;
    p.stamina=100;
    p.exhausted=false;
    ack?.({ok:true});
    sendRoomState(room);
  });

  socket.on("duel:rescue",(id:number,ack?: (result:ActionResult)=>void)=>{
    const ctx=getRoom(), now=Date.now();
    if(!ctx || ctx.room.phase!=="playing")return ack?.({ok:false});
    const {room,player:p}=ctx;
    const duel=room.duel;
    if(!duel || duel.id!==id || now-duel.start>=DECIDE_MS || p.role!=="survivor" || p.caught ||
       p.hidden || p.carriedBy || p.carrying || p.vaultUntil>now || p.adrenalineUntil<=now)
      return ack?.({ok:false,message:"Necesitas adrenalina y un forcejeo en curso."});
    const monster=room.players.get(duel.monster), target=room.players.get(duel.target);
    if(!monster || !target || Math.hypot(p.x-monster.x,p.z-monster.z)>ADRENALINE.reach ||
       !hasLineOfSight(p.x,p.z,monster.x,monster.z,undefined,room.layout))
      return ack?.({ok:false,message:"Acércate al celador para empujarlo."});
    finishDuel(room,monster,target,now,true,p);
    ack?.({ok:true});
  });

  socket.on("action:repair", (ack?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return ack?.({ok:false});
    const { room, player: p } = ctx;
    if (p.role !== "survivor" || p.hidden || p.caught || p.carriedBy || p.carrying ||
        Math.hypot(p.x-PANEL.x,p.z-PANEL.z) > 2 || !hasLineOfSight(p.x,p.z,PANEL.x,PANEL.z,undefined,room.layout))
      return ack?.({ok:false, message:"Acércate al tablero con las manos libres."});
    const before={...p.parts};
    const message = installParts(room.panel,p.parts);
    for(const part of PARTS)if(before[part]>p.parts[part])record(p,"item:"+part);
    if(message && powered(room.panel))record(p,"badge:power");
    if (!message) return ack?.({ok:false, message: room.panel.lever ? "Necesitas cable o switches." : "Necesitas la palanca."});
    noiseToMonster(room,p,"rustle",14);
    sendRoomState(room);
    ack?.({ok:true,message:room.extra && powered(room.panel)?"Electricidad restaurada · Teclado, central y bombas con corriente.":message});
  });

  socket.on("action:give", (payload: { targetId: string }) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return;
    const { room, player } = ctx;
    const target = room.players.get(payload.targetId);
    if (!target || target === player || player.medkits < 1 || player.carriedBy || player.carrying) return;
    if ([player, target].some(p => p.role !== "survivor" || p.caught || p.respawnAt || p.hidden)) return;
    if (Math.hypot(target.x - player.x, target.z - player.z) > 2.4 ||
        !hasLineOfSight(player.x, player.z, target.x, target.z, undefined, room.layout)) return;
    player.medkits--;
    record(player,"item:medkit","badge:share");
    record(target,"found:medkit");
    target.medkits++;
    io.to(target.id).emit("medkit:received", player.name);
    socket.emit("medkit:given", target.name);
    sendRoomState(room);
  });

  socket.on("action:heal", (payload: { targetId?: string }) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return;
    const { room, player: helper } = ctx;
    const target = room.players.get(String(payload?.targetId ?? socket.id));
    if (!target || target.role !== "survivor" || target.caught || target.respawnAt || helper.role !== "survivor" || helper.caught || helper.hidden) return;
    if (target.hidden || !hasLineOfSight(helper.x, helper.z, target.x, target.z, undefined, room.layout)) return;
    if (!target.injured || helper.medkits < 1 || Math.hypot(helper.x - target.x, helper.z - target.z) > 2.6) return;
    helper.medkits -= 1;
    record(helper,"item:medkit",...(target!==helper?["badge:medic"]:[]));
    room.report.heals++;
    target.injured = false;
    if (target.carriedBy) {
      const carrier = room.players.get(target.carriedBy);
      if (carrier) releaseCarry(room, carrier);
    }
    io.to(room.code).emit("player:healed", { helperId:helper.id, targetId:target.id, helper: helper.name, target: target.name });
    sendRoomState(room);
  });

  socket.on("action:carry", (payload: { targetId?: string }, acknowledge?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return acknowledge?.({ ok: false });
    const { room, player: carrier } = ctx;
    if (carrier.role !== "survivor" || carrier.injured || carrier.caught || carrier.hidden || carrier.carrying || carrier.carriedBy) return acknowledge?.({ ok: false, message: "No puedes cargar a nadie ahora mismo." });
    const target = room.players.get(String(payload?.targetId ?? ""));
    if (!target || room.duel?.participant(target.id) || target.id === carrier.id || target.role !== "survivor" || (!(target.injured && !target.caught) && !isBody(target)) || target.respawnAt || target.hidden || target.work || target.carriedBy || target.carrying) return acknowledge?.({ ok: false, message: "Ese jugador no puede ser cargado." });
    if (!hasLineOfSight(carrier.x, carrier.z, target.x, target.z, undefined, room.layout) || Math.hypot(carrier.x - target.x, carrier.z - target.z) > 2.4) return acknowledge?.({ ok: false, message: "Acércate al jugador herido." });
    carrier.carrying = target.id;
    target.carriedBy = carrier.id;
    target.sprint = false;
    target.flashlight = false;
    io.to(room.code).emit("player:carry", { carried: true, carrierId: carrier.id, targetId: target.id, carrier: carrier.name, target: target.name });
    acknowledge?.({ ok: true });
    sendRoomState(room);
  });

  socket.on("aed:take",(ack?:(result:ActionResult)=>void)=>{
    const ctx=getRoom(),now=Date.now();
    if(!ctx || !canOperate(ctx.room,ctx.player,now) || !survivorsList(ctx.room).some(p=>onFloor(ctx.room,p)))
      return ack?.({ok:false,message:"Primero deja el cuerpo en el suelo junto al desfibrilador."});
    const aed=ctx.room.aed??=new Defibrillator();
    if(!aed.take(socket.id,now))return ack?.({ok:false,message:"Un compañero está usando las palas."});
    sendRoomState(ctx.room);
    ack?.({ok:true});
  });

  socket.on("aed:rub",(dir:number)=>{
    const ctx=getRoom(),now=Date.now();
    if(ctx && canOperate(ctx.room,ctx.player,now) && ctx.room.aed?.rub(socket.id,dir,now))
      sendRoomState(ctx.room);
  });

  socket.on("action:revive",(id:string,ack?:(result:ActionResult)=>void)=>{
    const ctx=getRoom();
    if(!ctx || ctx.room.phase!=="playing")return ack?.({ok:false});
    const {room,player:p}=ctx,body=room.players.get(id),now=Date.now();
    if(!body || !canOperate(room,p,now) || !onFloor(room,body) ||
       Math.hypot(p.x-body.x,p.z-body.z)>2.4 || !hasLineOfSight(p.x,p.z,body.x,body.z,undefined,room.layout))
      return ack?.({ok:false,message:"Acércate al cuerpo junto al desfibrilador."});
    const result=room.aed?.shock(p.id,id,now);
    if(!result || result==="blocked")return ack?.({ok:false,message:"Necesitas las palas cargadas."});
    io.to(room.code).emit("world:sound",{...AED,kind:"discharge"});
    if(result==="failed"){
      sendRoomState(room);
      return ack?.({ok:false,message:"Falló la descarga. Frota las palas para recargar."});
    }
    room.report.heals++;
    body.caught=false;
    body.lives=1;
    body.safeUntil=now+RESPAWN_SHIELD;
    body.lastStateAt=now;
    body.pitch=body.yaw=body.beamYaw=0;
    room.shift.outageUntil=now+AED_OUTAGE;
    io.to(id).emit("player:snap",{x:body.x,z:body.z,yaw:0});
    io.to(room.code).emit("world:sound",{...AED,kind:"signal"});
    io.to(room.code).emit("equipment:notice",p.name+" reanimó a "+body.name+" · Apagón de 30 s");
    sendRoomState(room);
    ack?.({ok:true});
  });

  socket.on("action:drop", (acknowledge?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return acknowledge?.({ ok: false });
    const { room, player: carrier } = ctx;
    if (!carrier.carrying) return acknowledge?.({ ok: false });
    const target = releaseCarry(room, carrier);
    if (target) {
      const sideX = Math.cos(carrier.yaw) * 0.7;
      const sideZ = -Math.sin(carrier.yaw) * 0.7;
      const byStation=isBody(target) && atStation(room,carrier);
      let dropped=resolveMove(carrier.x+sideX,carrier.z+sideZ,false,room.layout);
      if(byStation){
        // Dejar espacio para apuntar al cuerpo y distinguir a varios compañeros.
        const others=survivorsList(room).filter(q=>q!==target && onFloor(room,q));
        const spots=[[0,1],[-1.35,1.72],[1.35,1.72],[0,2.38],[-1.65,.62],[1.65,.62]]
          .map(([dx,dz])=>({x:AED.x+dx,z:AED.z-dz}));
        const free=spots.filter(s=>others.every(q=>Math.abs(q.x-s.x)>1.85 || Math.abs(q.z-s.z)>.7));
        dropped=free.find(s=>{
          const d=Math.hypot(s.x-carrier.x,s.z-carrier.z);
          return d>=.83 && d<=2.35;
        })??free[0]??spots[0];
        target.yaw=Math.PI/2;
      }
      if (hasLineOfSight(carrier.x,carrier.z,dropped.x,dropped.z,undefined,room.layout)) {
        target.x = dropped.x;
        target.z = dropped.z;
      }
      io.to(target.id).emit("player:snap", { x: target.x, z: target.z });
    }
    acknowledge?.({ ok: true });
    sendRoomState(room);
  });

  socket.on("action:vault", (yaw: number, slide=false) => {
    if (!Number.isFinite(yaw)) return;
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return;
    const { room, player } = ctx;
    if (player.role !== "survivor" || player.injured || player.hidden || player.caught || player.carrying || player.carriedBy) return;
    const jump = findVault(player.x, player.z, yaw, room.layout);
    if (!jump || Date.now()<player.vaultUntil) {
      socket.emit("player:snap", { x: player.x, z: player.z });
      return;
    }
    player.vaultDuration = jump.length / SPEED.vault * 1000;
    player.vaultUntil = Date.now() + player.vaultDuration + 220;
    player.sliding=!!slide && jump.obstacle.kind==="gurney";
    if (!player.sliding && Math.random() < 0.04) {
      player.injured = true;
      record(player,"badge:ankle");
      io.to(room.code).emit("player:injured", { playerId: player.id, name: player.name });
      sendRoomState(room);
    }
    noiseToMonster(room, player, "vault", player.sliding?7:20);
  });

  socket.on("action:hide", (id: string | null, acknowledge?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing" || ctx.player.caught) return acknowledge?.({ ok: false });
    const { room, player } = ctx;
    if (player.carrying || player.carriedBy) return acknowledge?.({ ok: false, message: "Suelta al jugador que llevas antes de esconderte." });

    if (player.role === "survivor") {
      if (player.hidden) {
        const spot = room.layout.find((item) => item.id === player.hideId);
        const rawExit = player.entry ?? (spot ? hideExit(spot) : { x: player.x, z: player.z + 1 });
        const exit = resolveMove(rawExit.x, rawExit.z, false, room.layout);
        player.hidden = false;
        player.usingTablet = false;
        player.hideId = null;
        player.x = exit.x;
        player.z = exit.z;
        socket.emit("player:snap", exit);
        sendRoomState(room);
        return acknowledge?.({ ok: true, message: "Sales del refugio." });
      }
      const spot = nearestHideSpot(player.x, player.z, 1.6, id ?? undefined, room.layout);
      if (!spot) return acknowledge?.({ ok: false, message: "No hay ningún refugio cerca." });
      const occupied = [...room.players.values()].some((item) => item.hidden && item.hideId === spot.id);
      if (occupied) return acknowledge?.({ ok: false, message: "Ese refugio ya está ocupado." });
      let loot="";
      if(spot.hide==="closet" && !room.shift.searched.includes(spot.id)){
        room.shift.searched.push(spot.id);
        if(Math.random()<.35){
          player.battery=Math.min(100,player.battery+24);
          record(player,"item:battery");
          loot=" Encontraste una pila de reserva.";
        }
        noiseToMonster(room,player,"rustle",9);
      }
      player.entry = { x: player.x, z: player.z };
      player.hidden = true;
      player.flashlight = false;
      player.hideId = spot.id;
      player.x = spot.x;
      player.z = spot.z;
      player.sprint = false;
      socket.emit("player:snap", { x: spot.x, z: spot.z });
      sendRoomState(room);
      return acknowledge?.({
        ok: true,
        message: spot.hide === "bed" ? "Te escondes bajo la cama. Es el refugio más seguro. Interactúa para salir." : "Te escondes en el armario. El celador puede abrirlo."+loot,
      });
    }

    const now = Date.now();
    if (room.monsterStunned || now<(room.blindUntil??0) || now < player.searchReadyAt) return acknowledge?.({ ok: false, message: "Espera para registrar el refugio." });
    const refuge = nearestHideSpot(player.x, player.z, 1.6, id ?? undefined, room.layout);
    if (!refuge) return acknowledge?.({ ok: false, message: "Acércate a un refugio." });
    player.searchReadyAt = now + 4400;
    io.to(room.code).emit("hiding:open", { id: refuge.id });
    const nearby = [...room.players.values()].filter(item => item.hidden && item.hideId === refuge.id);
    let foundAny = false;
    for (const target of nearby) {
      const spot = refuge;
      const chance = (spot.hide === "bed" ? 0.2 : 1)*(target.holding?.45:1);
      io.to(target.id).emit("hiding:searched", { kind: spot.hide });
      if (Math.random() < chance) {
        const rawExit = target.entry ?? hideExit(spot);
        const exit = resolveMove(rawExit.x, rawExit.z, false, room.layout);
        target.hidden = false;
        target.usingTablet = false;
        target.hideId = null;
        target.x = exit.x;
        target.z = exit.z;
        io.to(target.id).emit("player:snap", exit);
        io.to(room.code).emit("hiding:found", { name: target.name });
        foundAny = true;
      }
    }
    sendRoomState(room);
    acknowledge?.({ ok: foundAny, message: foundAny ? "Abres el refugio. Hay alguien dentro." : "Registras el refugio. Parece vacío." });
  });

  function throwItem(flash:boolean){
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return;
    const { room, player } = ctx;
    const now = Date.now();
    if (player.role !== "survivor" || player.caught || player.hidden || player.carriedBy || (flash && (player.usingTablet || player.carrying || player.vaultUntil>now)) || (flash?player.flashbangs:player.flares) < 1 || now < player.flareReadyAt) return;
    if(flash)player.flashbangs--;else player.flares--;
    record(player,flash?"item:flashbang":"item:flare");
    player.flareReadyAt = now + 4000;
    let x = player.x, z = player.z;
    for (let t = .2; t <= 5.01; t += .2) {
      const px = player.x - Math.sin(player.yaw)*t, pz = player.z - Math.cos(player.yaw)*t;
      const free = resolveMove(px, pz, false, room.layout);
      if (Math.hypot(free.x-px, free.z-pz) > .001) break;
      x = px; z = pz;
    }
    const monster = findMonster(room);
    if(flash)(room.flashes??=[]).push({x,z,at:now+FLASH.flight});
    else if (monster && (!room.introUntil || monster.skippedIntro) && Math.hypot(monster.x-x, monster.z-z, floorY(monster.x)-floorY(x)) < 14 &&
        hasLineOfSight(x,z,monster.x,monster.z,undefined,room.layout)) room.flareUntil = now + 4000;
    io.to(room.code).emit("flare:used", { flash, playerId:player.id, name: player.name, fromX: player.x, fromZ: player.z, x, z });
    noiseToMonster(room, player, "flare", 40);
    sendRoomState(room);
  }
  socket.on("action:flare",()=>throwItem(false));
  socket.on("action:flashbang",()=>throwItem(true));

  socket.on("monster:jam", (acknowledge?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return acknowledge?.({ ok: false });
    const { room, player } = ctx;
    const now = Date.now();
    if(now<(room.pushedUntil??0))return acknowledge?.({ok:false,message:"Te estás recuperando del empujón."});
    if (player.role !== "monster" || now<room.flareUntil) return acknowledge?.({ ok: false,message:"La bengala sigue activa." });
    if (now < room.jamReadyAt) return acknowledge?.({ ok: false, message: "El apagón todavía se está recargando." });
    activateJam(room,player,now);
    acknowledge?.({ ok: true });
    sendRoomState(room);
  });

  socket.on("monster:dash", (acknowledge?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return acknowledge?.({ ok: false });
    const { room, player } = ctx;
    const now = Date.now();
    if (player.role !== "monster" || room.monsterStunned) return acknowledge?.({ ok: false, message: "La luz te mantiene quieto." });
    if (now < room.dashReadyAt) return acknowledge?.({ ok: false, message: "El impulso todavía se está recargando." });
    room.dashUntil = now + DASH_DURATION;
    room.dashReadyAt = now + DASH_COOLDOWN;
    io.to(room.code).emit("monster:dashed", { name: player.name, x: player.x, z: player.z, duration: DASH_DURATION, readyAt: room.dashReadyAt });
    acknowledge?.({ ok: true });
    sendRoomState(room);
  });

  socket.on("monster:scare", (payload: { targetId?: string }, acknowledge?: (result: ActionResult) => void) => {
    const ctx = getRoom();
    if (!ctx || ctx.room.phase !== "playing") return acknowledge?.({ ok: false });
    const { room, player: monster } = ctx;
    const now = Date.now();
    if (monster.role !== "monster") return acknowledge?.({ ok: false });
    if(now<(room.blindUntil??0))return acknowledge?.({ok:false,message:"Estás cegado."});
    if (room.monsterStunned) return acknowledge?.({ ok: false, message: "La luz te paraliza." });
    if (now < monster.nextScareAt) return acknowledge?.({ ok: false, message: "El monstruo aún se está recuperando." });

    if(room.gateHits!==undefined){
      const result=strikeGate(room,monster,now);
      return acknowledge?.(result);
    }
    const targetId = String(payload?.targetId ?? "");
    const candidates = [...room.players.values()].filter((item) => {
      if (item.role !== "survivor" || item.caught || item.hidden || (room.introUntil && !item.skippedIntro) || now < item.safeUntil) return false;
      return Math.hypot(item.x - monster.x, item.z - monster.z) <= SCARE_RANGE && hasLineOfSight(monster.x, monster.z, item.x, item.z, undefined, room.layout);
    });
    const target = candidates.find((item) => item.id === targetId) ?? candidates.sort((a, b) => Math.hypot(a.x - monster.x, a.z - monster.z) - Math.hypot(b.x - monster.x, b.z - monster.z))[0];
    if (!target) {
      acknowledge?.({ ok: false, message: "Acércate a un superviviente para asustarlo." });
      return;
    }

    attackPlayer(room, monster, target, now, acknowledge);
  });

  socket.on("disconnect", reason=>{
    const id=socket.id,room=roomOfPlayer.get(id);
    const p=room?.players.get(id);
    if(!room || !p) return;
    room.extra?.release(id);
    if(reason==="client namespace disconnect" || reason==="server namespace disconnect") return handleLeave(id);
    p.sprint=p.flashlight=p.usingTablet=false;
    p.work=null;
    if(p.carrying) releaseCarry(room,p,true);
    if(room.phase==="lobby")refreshRooms();
    pendingLeave.set(id,setTimeout(()=>{
      pendingLeave.delete(id);
      handleLeave(id);
    },45000));
  });
});

const tickTimer = setInterval(gameTick, TICK * 1000);

httpServer.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`El puerto ${port} está ocupado. Detén el otro servidor o cambia PORT antes de arrancar.`);
    process.exit(1);
  }
  throw error;
});

let closing = false;
function shutdown(signal: string): void {
  if (closing) return;
  closing = true;
  clearInterval(tickTimer);
  console.log(`Cerrando backend por ${signal}...`);
  const forceExit = setTimeout(() => process.exit(0), 1500);
  forceExit.unref();
  io.close(() => {
    clearTimeout(forceExit);
    process.exit(0);
  });
}

export default httpServer;

if (process.env.VERCEL !== "1") {
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  httpServer.listen(port, () => console.log(`Pasillo Ciego backend escuchando en el puerto ${port}`));
}
