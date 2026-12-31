import { cargoParts, safeClues, CORE, BIO, PSY, ROOF, BIO_Z, DRAIN_END, RUN, flights, stairWalls, stairGates, zone, extensionWalls, gates, type ExtraCard } from "./expansion.js";
export const PRACTICE_LEVELS = {
  calm: { label: "Exploración", speed: .78, sight: 11, hearing: .7, reaction: 680 },
  normal: { label: "Normal", speed: 1, sight: 16, hearing: 1, reaction: 420 },
  nightmare: { label: "Pesadilla", speed: 1.12, sight: 20, hearing: 1.25, reaction: 240 },
};
export type Difficulty = keyof typeof PRACTICE_LEVELS;
export interface TeamSignal {
  from: string;
  kind: "help" | "meet" | PickupKind;
  x: number;
  z: number;
  pickupId?: string;
}
export interface TurnReport {
  seconds: number;
  collected: number;
  heals: number;
  scares: number;
}
export type HideKind = "bed" | "closet";
export type ObstacleKind = "bed" | "gurney" | "cart" | "cabinet" | "bench" | "console" | "drawer" | "fixture" | "wall";
export const ADRENALINE = { duration:15000, speed:1.25, reach:2.5, push:3.2 } as const;
export type DrawerItem = "report-a" | "report-b" | "radio" | "medkit" | "flare";
export type PickupKind = "flashbang" | "black" | "fuse" | DrawerItem | ExtraCard | "adrenaline" | "battery" | Part | "tablet" | "blue" | "amber";

export type Part = "lever" | "switch" | "cable";
export const PICKUP_LABELS: Record<PickupKind,string> = {
  black:"Tarjeta negra", fuse:"Fusible industrial",
  "report-a":"Informe A", "report-b":"Informe B", radio:"Radio de voz",
  yellow:"Tarjeta amarilla", red:"Tarjeta roja", purple:"Tarjeta morada", white:"Tarjeta blanca",
  adrenaline:"Adrenalina", blue:"Tarjeta azul", amber:"Tarjeta ámbar", battery:"Batería", medkit:"Botiquín", flare:"Bengala", flashbang:"Granada cegadora", tablet:"Tableta",
  lever:"Palanca", switch:"Switch", cable:"Rollo de cable"
};
export type Parts = Record<Part, number>;
export const PARTS: Part[] = ["lever", "cable", "switch"];
// Pared sur del pasillo, al fondo de la escalera de Taller.
export const AED = {x:-27.5,z:10.13};
export const AED_REACH=2.6, AED_STROKES=6, AED_MAX_FAILURES=4;
export type AedView={mine:boolean;strokes:number;direction:number;failures:number};
export const nearAed=(p:Point)=>Math.hypot(p.x-AED.x,p.z-AED.z)<=AED_REACH;
export const AED_OUTAGE=30000;
export const FLASH={flight:700,radius:9,blind:3000};
export const isBody=(p:{role:string;caught:boolean;lives:number})=>p.role==="survivor" && p.caught && p.lives===0;
export const PANEL = { x:-22.86, z:-24 };
export const SCARE_MS = 1400;
export const emptyParts = (): Parts => ({ lever: 0, cable: 0, switch: 0 });
export const powered = (parts: Parts) => !!parts.lever && !!parts.cable && parts.switch === 3;
export function installParts(panel: Parts, bag: Parts): string | null {
  if (!panel.lever) {
    if (!bag.lever) return null;
    panel.lever = 1;
    bag.lever = 0;
    return "Tablero abierto. Conecta el cable y los tres switches.";
  }
  if (!bag.cable && !bag.switch) return null;
  panel.cable += bag.cable;
  panel.switch += bag.switch;
  bag.cable = bag.switch = 0;
  return powered(panel) ? "Circuito listo. Introduzcan el código en el generador." : "Piezas instaladas. Faltan componentes del equipo.";
}

export interface Obstacle {
  id: string;
  kind: ObstacleKind;
  x: number;
  z: number;
  w: number;
  d: number;
  vault: boolean;
  hide: HideKind | null;
}

export interface PickupSpawn {
  id: string;
  kind: PickupKind;
  x: number;
  z: number;
}

export interface Point {
  x: number;
  z: number;
}

export const PLAYER_RADIUS = 0.35;
export const MAX_LIVES = 3;

// Planta abandonada: pasillos conectados con salas, no un gran cuadro abierto.
// Coordenadas del nivel −2. La compuerta está al pie del tramo de 8 m.
export const LAB = { top: -32.5, landing: -40.5, chamber: -48.5, z: -20 } as const;

export const BOUNDS: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }> = {
  minX: LAB.chamber - 4,
  maxX: 36.5,
  minZ: -46.5,
  maxZ: 10.5,
};

export const LIGHT_RADIUS = 4.8;
export const LIGHT_ZONES: Point[] = [
  { x: 0, z: 6.5 },
  { x: -8.5, z: 2.5 },
  { x: 8.5, z: -4.5 },
  { x: 0, z: -8.5 },
  { x: -8.5, z: -16.5 },
  { x: 8.5, z: -24.5 },
  { x: 0, z: -28.5 },
  { x: -8.5, z: -36.5 },
  { x: 0, z: -42.5 },
  // Tramos que antes quedaban a oscuras entre salas.
  { x: 8.5, z: -12.5 },
  { x: -8.5, z: -22.5 },
  { x: 8.5, z: -41.5 },
  { x: 25, z: -11 }, { x: 32, z: -21 }, { x: 25, z: -30.2 }, { x: 32, z: -32 },
];

export const EXIT_POINT: Point = { x: 0, z: -44.8 };
export const EXIT_RADIUS = 2.4;
export const MONSTER_SPAWN: Point = { x: LAB.chamber-1, z: LAB.z };
// Oeste 1 es la sala de control. Los puntos de reaparición siguen repartidos por Urgencias.
export const SPAWN_POINTS: Point[] = [
  { x: -5.2, z: 3.05 }, { x: -3.7, z: 3.05 }, { x: -6.7, z: 3.05 },
  { x: -4.42, z: 4.65 }, { x: -5.98, z: 4.65 }, { x: -7.54, z: 4.65 },
];
export const TABLET_POINT = {x:-5.2,z:1.43};
export function pickupHeight(kind:PickupKind,id?:string){
  if(id?.startsWith("drawer:")){
    if(kind==="medkit")return .14;
    if(kind==="flare" || kind==="radio")return .082;
    return .025;
  }
  return kind==="tablet"?1.25:.68;
}
export const RESPAWN_POINTS: Point[] = [
  { x: -1.2, z: 8.8 },
  { x: 0, z: 8.2 },
  { x: 1.2, z: 8.8 },
  { x: -0.8, z: 7.2 },
  { x: 0.8, z: 7.2 },
  { x: 0, z: 6.4 },
];

export interface CameraPoint extends Point {
  height?: number;
  yaw: number;
  pitch: number;
  label: string;
}

// Orientación inicial en radianes. La altura se aplica sobre la planta de cada cámara.
export const SECURITY_CAMERAS: CameraPoint[] = [
  { x:-3.1, z:9.55, yaw:.45, pitch:-.36, label:"Control" },
  { x:.55, z:9.65, yaw:.025, pitch:-.17, label:"Pasillo" },
  { x:13.5, z:-13.35, yaw:1.22, pitch:-.36, label:"Radiología" },
  { x:-13.45, z:-45.5, yaw:-2.06, pitch:-.34, label:"Morgue" },
  { x:-1.46, z:-37.3, yaw:-.52, pitch:-.36, label:"Salida" },
  { x:23.2, z:-7.75, yaw:-.13, pitch:-.23, label:"Cirugía" },
  { x:-23.45, z:-17.5, yaw:.22, pitch:-.34, label:"Generador" },
  { x:LAB.landing-1, z:LAB.z, yaw:Math.PI/2, pitch:-.22, label:"Lab 02" },
];

export const SPEED = {
  walk: 3.25,
  run: 5.1,
  injured: 2,
  monsterDarkWalk: 3.65,
  monsterDarkRun: 4.6,
  monsterLightWalk: 2.55,
  monsterLightRun: 3.4,
  monsterPowerRun: 5.55,
  monsterPowerLightRun: 5.15,
  monsterRage: 5.8,
  vault: 6.2,
} as const;

const W = 0.45; // wall thickness
const wall = (id: string, x: number, z: number, w: number, d: number): Obstacle => ({ id, kind: "wall", x, z, w, d, vault: false, hide: null });

export const BASE_EDGE = 14.5;
export const LANDING = 22.5;
export const RISE = 4.2;
export const STAIRS = [-11, -30.2];
export const WEST_EDGE=-14.5;
export const LOWER=-22.5;
export const SERVICE_STAIRS=[-5,-43];
export const EXIT_DELAY=25000;
export const SECTORS:Record<string,string>={
  "w-c1-l":"Control","w-c1-r":"Recepción","w-c2-l":"Mantenimiento","w-c2-r":"Triaje",
  "w-c3-l":"Pediatría","w-c3-r":"Radiología","w-c4-l":"Archivo","w-c4-r":"Urgencias",
  "w-c5-l":"Aislamiento","w-c5-r":"Farmacia","w-c6-l":"Morgue","w-c6-r":"Observación",
  "or-1":"Preoperatorio","or-2":"Laboratorio","or-3":"Quirófano",
  "down-s":"Sótano A","down-n":"Sótano B"
};
export const DRAWERS=[
  {id:"records-1",x:-10,z:-18.55},{id:"records-2",x:-6,z:-28.84},
  {id:"lab-1",x:29.4,z:-26.22},{id:"lab-2",x:33.6,z:-17.78},
  {id:"radio",x:6,z:1.6},{id:"supplies",x:-7,z:-9.6},
  {id:"pharmacy",x:8,z:-36.83},{id:"stores",x:-28,z:-45.8}
];
// Los índices del hospital conservan sus informes y la radio en ambos modos.
const extendedDrawers=DRAWERS.concat(extensionWalls.filter(o=>o.kind==="drawer").map(({id,x,z})=>({id,x,z})));
export const drawersFor=(extended:boolean)=>extended?extendedDrawers:DRAWERS;
export const DRAWER_FLIGHT_MS=720;
export function drawerSide(index:number){
  return index===0 || index===3 || index===5 ? -1 : 1;
}
export function drawerDrop(index:number){
  const d=extendedDrawers[index];
  // La salida queda al lado de quien está mirando de frente al cajón.
  return {id:"drawer:"+d.id,x:d.x+(index===2?-.52:.52),z:d.z+drawerSide(index)*1.29};
}
export const GLASS=[{x:.8,z:-5.8},{x:-.55,z:-17.35},{x:.6,z:-33.4},{x:24.7,z:-19.3},{x:-25,z:-15}];
export const TIPPABLE=[{x:.95,z:-1.4},{x:-1.05,z:-20},{x:.9,z:-38},{x:25.8,z:-28.55},{x:-24,z:-31}];
export function nearStand(x:number,z:number,indices:number[],layout:Obstacle[]) {
  return indices.some(i=>{
    const d=TIPPABLE[i];
    return Math.hypot(x-d.x,z-d.z)<1.55 && hasLineOfSight(x,z,d.x,d.z,undefined,layout);
  });
}
export const BOT_BLACKOUT_DELAY=2000;
export const JAM_COOLDOWN=26000, DASH_COOLDOWN=16000, SCARE_COOLDOWN=4000;
export const SCARE_RANGE=1.85;
export const HAZARDS = ["phone","tv","knock","alarm","slam","lift","whisper","blackout"] as const;
export type Incident=typeof HAZARDS[number];
export interface ShiftView {
  notes:string[]; reverse:boolean; searched:string[]; radio:boolean; exitIn:number;
  quiet:number; hushCooldown:number; trickCooldown:number;
  outage?:number; blackout:number; darkX:number; darkZ:number; tipped:number[]; scratches:string[];
  winded:boolean; holding:boolean; covered:boolean; chase:boolean; slowed:boolean;
}
export function generatorKey(notes:string[],reverse:boolean) {
  return (reverse ? [...notes].reverse() : notes).join("");
}

export function floorY(x: number): number {
  if(x>36.5) return RISE*(1+Math.min(1,(x-36.5)/RUN)+Math.max(0,Math.min(1,(x-PSY-12)/RUN)));
  if(x< -52.5)return -RISE*(2+Math.min(1,(-52.5-x)/RUN)+Math.max(0,Math.min(1,(BIO-12-x)/RUN)));
  if(x<LAB.top) return -RISE * (1 + Math.min(1,(LAB.top-x)/(LAB.top-LAB.landing)));
  if(x<WEST_EDGE) return -RISE*Math.min(1,(WEST_EDGE-x)/(WEST_EDGE-LOWER));
  return RISE * Math.max(0, Math.min(1, (x - BASE_EDGE) / (LANDING - BASE_EDGE)));
}

// Wall segments and sliding panels share the very same opening dimensions.
export const DOORS: Obstacle[] = [];
// Pasos abiertos. El primer sector está en el lado de mayor Z.
export const PASSAGES = [
  {x:-9.5,z:-.2,from:"w-c1-l",to:"w-c2-l"},
  {x:-11,z:-8.8,from:"w-c2-l",to:"w-c3-l"},
  {x:-10.5,z:-38.4,from:"w-c5-l",to:"w-c6-l"},
  {x:10,z:.8,from:"w-c1-r",to:"w-c2-r"},
  {x:5.5,z:-18.6,from:"w-c3-r",to:"w-c4-r"},
  {x:11.5,z:-37.6,from:"w-c5-r",to:"w-c6-r"}
];
export const PASSAGE_WIDTH=1.8;
function partition(id:string,x:number,z:number){
  const link=PASSAGES.find(p=>p.z===z && Math.sign(p.x)===Math.sign(x));
  if(!link) return [wall(id,x,z,12.3,W)];
  const left=x-6.15,right=x+6.15;
  const a=link.x-PASSAGE_WIDTH/2,b=link.x+PASSAGE_WIDTH/2;
  return [wall(id,(left+a)/2,z,a-left,W),wall(id+"-b",(b+right)/2,z,right-b,W)];
}

const wards: {door: Obstacle; from: number; to: number}[] = [];
export function wardAt(x: number, z: number) {
  if(x<WEST_EDGE || zone(x)) return undefined;
  const side = x >= 27 ? 27 : x > 2.2 && x < BASE_EDGE ? 2.2 : x < -2.2 ? -2.2 : 0;
  return wards.find(w => w.door.x === side && z >= w.from && z <= w.to)?.door;
}
function doorway(id: string, x: number, from: number, to: number, z: number): Obstacle[] {
  const half = .78;
  const door = wall(id, x, z, .16, 2*half);
  DOORS.push(door);
  wards.push({door,from,to});
  return [
    wall(id+"-a", x, (from+z-half)/2, W, z-half-from),
    wall(id+"-b", x, (to+z+half)/2, W, to-z-half),
  ];
}

export const OBSTACLES: Obstacle[] = [
  // Dos escaleras de servicio conectan Mantenimiento y Morgue.
  ...doorway("down-s",WEST_EDGE,-8.8,-.2,-5),
  ...doorway("down-n",WEST_EDGE,-46.5,-38.4,-43),
  wall("basement-south",-18.5,3.5,8,14),
  wall("basement-mid",-18.5,-24,8,35),
  wall("basement-north",-18.5,-45.5,8,2),
  // El muro oeste se abre solo entre los dos pasamanos. Los macizos laterales
  // cierran también el espacio fuera del laboratorio al ampliar los límites.
  wall("lab-bank-north",-43,-36,21,22.4),
  wall("lab-bank-south",-43,-2,21,26.4),
  wall("lab-stair-north",-36.5,LAB.z-3.15,8,3.3),
  wall("lab-stair-south",-36.5,LAB.z+3.15,8,3.3),
  wall("lab-back",BOUNDS.minX-.15,LAB.z,.32,10),
  ...[-1,1].flatMap((side):Obstacle[]=>[
    {id:"lab-desk"+side,kind:"fixture",x:LAB.chamber,z:LAB.z+side*2.77,w:1,d:1.68,vault:false,hide:null},
    {id:"lab-gas"+side,kind:"fixture",x:LAB.chamber-1,z:LAB.z+side*4.16,w:.44,d:.94,vault:false,hide:null},
    {id:"lab-post"+side,kind:"fixture",x:LAB.chamber-.05,z:LAB.z+side*1.71,w:.22,d:.19,vault:false,hide:null},
    {id:"lab-pipes"+side,kind:"fixture",x:LAB.chamber-3.73,z:LAB.z+side*2.5,w:.56,d:1.96,vault:false,hide:null}
  ]),
  wall("service-divider-a",-28,-12,5,.48),
  wall("service-divider-b",-26,-35,4,.48),
  wall("generator-core",-28.5,-24,2.7,6),
  ...DRAWERS.map(d=>({...d,kind:"drawer" as const,w:1.42,d:.62,vault:false,hide:null})),
  {id:"supply-bench",kind:"bench",x:-31.7,z:-17,w:.7,d:2.5,vault:false,hide:null},
  {id:"morgue-table",kind:"gurney",x:-8.7,z:-40.5,w:2.3,d:.96,vault:true,hide:null},
  {id:"waiting",kind:"bench",x:6,z:5,w:.7,d:2.25,vault:false,hide:null},
  {id:"radiology",kind:"bed",x:11,z:-17,w:2.5,d:1.15,vault:true,hide:"bed"},
  {id:"lower-locker",kind:"cabinet",x:-31.7,z:-28,w:1.15,d:.85,vault:false,hide:"closet"},

  // The solid volumes enclose the two stair flights and the upper theatre.
  wall("shaft-s", 18.5, .5, 8, 20),
  wall("shaft-mid", 18.5, -20.6, 8, 16.2),
  wall("shaft-n", 18.5, -39.1, 8, 14.8),
  wall("upper-s", 29.5, 1.75, 14, 17.5),
  wall("upper-n", 29.5, -40.75, 14, 11.5),
  wall("upper-east", 36.55, -21, .4, 28),
  ...doorway("or-1", 27, -17, -7, -11),
  ...doorway("or-2", 27, -27, -17, -22),
  ...doorway("or-3", 27, -35, -27, -31.4),
  wall("or-divider", 31.75, -17, 9.5, W),
  wall("or-recovery", 31.75, -27, 9.5, W),
  wall("or-island", 32, -22.7, 1, 2.9),
  { id: "or-bed", kind: "bed", x: 32, z: -13.5, w: 2.5, d: 1.15, vault: true, hide: "bed" },
  { id: "or-gurney", kind: "gurney", x: 30.6, z: -19.8, w: 2.1, d: .95, vault: true, hide: null },
  { id: "or-cab", kind: "cabinet", x: 35.5, z: -24.8, w: 1.15, d: .85, vault: false, hide: "closet" },
  { id: "or-monitor", kind: "cart", x: 35.4, z: -12.3, w: .75, d: 1.2, vault: false, hide: null },
  { id: "or-cart", kind: "cart", x: 24.6, z: -16.8, w: .75, d: 1.25, vault: true, hide: null },
  { id: "or-bench", kind: "bench", x: 26.25, z: -24.8, w: .7, d: 2, vault: false, hide: null },
  { id: "or-bed2", kind: "bed", x: 32, z: -32.8, w: 2.5, d: 1.15, vault: true, hide: "bed" },
  { id: "or-cab2", kind: "cabinet", x: 35.5, z: -30, w: 1.15, d: .85, vault: false, hide: "closet" },
  // Eje central. Solo quedan libres los accesos a las dos escaleras.
  ...doorway("w-c1-l", -2.2, -.2, 10.5, 2),
  ...doorway("w-c2-l", -2.2, -8.8, -.2, -7.5),
  ...doorway("w-c3-l", -2.2, -17.8, -8.8, -16),
  ...doorway("w-c4-l", -2.2, -29.6, -17.8, -26),
  ...doorway("w-c5-l", -2.2, -38.4, -29.6, -33.15),
  ...doorway("w-c6-l", -2.2, -46.5, -38.4, -42),
  ...doorway("w-c1-r", 2.2, .8, 10.5, 7.65),
  ...doorway("w-c2-r", 2.2, -9.5, .8, -3.5),
  ...doorway("w-c3-r", 2.2, -18.6, -12.5, -14),
  ...doorway("w-c4-r", 2.2, -28.7, -18.6, -24),
  ...doorway("w-c5-r", 2.2, -37.6, -31.7, -35),
  ...doorway("w-c6-r", 2.2, -46.5, -37.6, -43.12),
  ...[-.2,-8.8,-17.8,-29.6,-38.4].flatMap((z,i) => partition("west-"+i,-8.35,z)),
  ...[.8,-9.5,-12.5,-18.6,-28.7,-31.7,-37.6].flatMap((z,i) => partition("east-"+i,8.35,z)),

  {"id":"hall-0","kind":"bench","x":-1.59,"z":4.2,"w":0.7,"d":2.4,"vault":false,"hide":null},
  {"id":"hall-1","kind":"bench","x":1.59,"z":5,"w":0.7,"d":2.3,"vault":false,"hide":null},
  {"id":"hall-2","kind":"cart","x":-1.55,"z":0.48,"w":0.75,"d":1.2,"vault":false,"hide":null},
  {"id":"hall-3","kind":"gurney","x":-1.4,"z":-5,"w":0.96,"d":2.15,"vault":true,"hide":null},
  {"id":"hall-4","kind":"cart","x":1.55,"z":-8.8,"w":0.75,"d":1.2,"vault":false,"hide":null},
  {"id":"hall-5","kind":"bench","x":-1.59,"z":-13,"w":0.7,"d":2.4,"vault":false,"hide":null},
  {"id":"hall-6","kind":"gurney","x":1.4,"z":-16,"w":0.96,"d":2.15,"vault":true,"hide":null},
  {"id":"hall-7","kind":"cart","x":-1.55,"z":-23,"w":0.75,"d":1.2,"vault":false,"hide":null},
  {"id":"hall-8","kind":"bench","x":1.59,"z":-27,"w":0.7,"d":2.4,"vault":false,"hide":null},
  {"id":"hall-9","kind":"gurney","x":-1.4,"z":-35,"w":0.96,"d":2.15,"vault":true,"hide":null},
  {"id":"hall-10","kind":"bench","x":1.59,"z":-39,"w":0.7,"d":1.8,"vault":false,"hide":null},

  // Cada sala secundaria ofrece al menos un refugio o una camilla.
  { id:"triage", kind:"gurney", x:9, z:3, w:2.1, d:.95, vault:true, hide:null },
  { id:"triage-locker", kind:"cabinet", x:13.5, z:6, w:1.15, d:.85, vault:false, hide:"closet" },
  { id:"observation", kind:"bed", x:-10, z:-4, w:2.5, d:1.15, vault:true, hide:"bed" },
  { id:"exam", kind:"gurney", x:8, z:-15, w:2.1, d:.95, vault:true, hide:null },
  { id:"supply", kind:"cabinet", x:-13.5, z:-25, w:1.15, d:.85, vault:false, hide:"closet" },
  { id:"supply-cart", kind:"cart", x:-7, z:-22, w:.75, d:1.25, vault:true, hide:null },
  { id:"recovery", kind:"bed", x:10, z:-34, w:2.5, d:1.15, vault:true, hide:"bed" },
  { id:"morgue", kind:"gurney", x:-8, z:-42, w:2.1, d:.95, vault:true, hide:null },

  { id:"security", kind:"console", x:-5.2, z:.52, w:3.25, d:.87, vault:false, hide:null },
  // Props / escondites
  { id: "bed-a", kind: "bed", x: -11.5, z: 3.8, w: 2.5, d: 1.15, vault: true, hide: "bed" },
  { id: "cab-a", kind: "cabinet", x: -13.5, z: 1.2, w: 1.15, d: 0.85, vault: false, hide: "closet" },
  { id: "gur-a", kind: "gurney", x: -9.5, z: 6.2, w: 2.1, d: 0.95, vault: true, hide: null },
  { id: "car-a", kind: "cart", x: -4.3, z: 7.8, w: 0.75, d: 1.25, vault: true, hide: null },

  { id: "bed-b", kind: "bed", x: 11.5, z: -4.8, w: 2.5, d: 1.15, vault: true, hide: "bed" },
  { id: "cab-b", kind: "cabinet", x: 13.5, z: -1.4, w: 1.15, d: 0.85, vault: false, hide: "closet" },
  { id: "gur-b", kind: "gurney", x: 7.0, z: -3.0, w: 2.1, d: 0.95, vault: true, hide: null },

  { id: "bed-c", kind: "bed", x: -11.5, z: -14.8, w: 2.5, d: 1.15, vault: true, hide: "bed" },
  { id: "cab-c", kind: "cabinet", x: -13.5, z: -11.2, w: 1.15, d: 0.85, vault: false, hide: "closet" },
  { id: "car-b", kind: "cart", x: -5.0, z: -12.5, w: 0.75, d: 1.25, vault: true, hide: null },
  { id: "gur-c", kind: "gurney", x: -8.2, z: -10.8, w: 2.1, d: 0.95, vault: true, hide: null },

  { id: "bed-d", kind: "bed", x: 11.5, z: -23.8, w: 2.5, d: 1.15, vault: true, hide: "bed" },
  { id: "cab-d", kind: "cabinet", x: 13.5, z: -20.5, w: 1.15, d: 0.85, vault: false, hide: "closet" },
  { id: "gur-d", kind: "gurney", x: 7.2, z: -22.2, w: 2.1, d: 0.95, vault: true, hide: null },
  { id: "car-c", kind: "cart", x: 4.4, z: -24.8, w: 0.75, d: 1.25, vault: true, hide: null },

  { id: "bed-e", kind: "bed", x: -11.5, z: -34.5, w: 2.5, d: 1.15, vault: true, hide: "bed" },
  { id: "cab-e", kind: "cabinet", x: -13.5, z: -31.5, w: 1.15, d: 0.85, vault: false, hide: "closet" },
  { id: "gur-e", kind: "gurney", x: -7.4, z: -33.0, w: 2.1, d: 0.95, vault: true, hide: null },

  { id: "cab-f", kind: "cabinet", x: 13.5, z: -42.0, w: 1.15, d: 0.85, vault: false, hide: "closet" },
  { id: "car-d", kind: "cart", x: 6.2, z: -41.0, w: 0.75, d: 1.25, vault: true, hide: null },
  { id: "gur-f", kind: "gurney", x: 9.5, z: -40.2, w: 2.1, d: 0.95, vault: true, hide: null },

  // Bancos de espera verdes contra las paredes.
  { id: "bench-a", kind: "bench", x: -13.8, z: 4.4, w: 0.7, d: 2.0, vault: false, hide: null },
  { id: "bench-b", kind: "bench", x: 13.8, z: -4.0, w: 0.7, d: 2.0, vault: false, hide: null },
  { id: "bench-c", kind: "bench", x: -13.8, z: -13.0, w: 0.7, d: 2.0, vault: false, hide: null },
  { id: "bench-d", kind: "bench", x: 13.8, z: -22.0, w: 0.7, d: 2.0, vault: false, hide: null },
  { id: "bench-e", kind: "bench", x: -13.8, z: -34.0, w: 0.7, d: 2.0, vault: false, hide: null },
  { id: "bench-f", kind: "bench", x: 13.8, z: -40.0, w: 0.7, d: 1.8, vault: false, hide: null },
];

export function roomName(door: Obstacle): string {
  return SECTORS[door.id] ?? door.id;
}

export const LOCKS: Partial<Record<string,"blue"|"amber">> = { "w-c4-l":"blue", "or-2":"amber" };
export function doorKey(id:string,extended:boolean){
  if(extended){
    if(id==="or-2")return "red";
    if(id==="down-s" || id==="w-c2-l")return "yellow";
  }
  return LOCKS[id];
}
export const CARTS = DOORS.filter(d=>["w-c1-l","w-c2-r","w-c3-l","w-c4-r","w-c5-l","w-c6-r","or-1","or-3"].includes(d.id));
export function cartAt(d: Obstacle, blocked: boolean): Obstacle {
  return {id:"trolley-"+d.id, kind:"cart", x:d.x+Math.sign(d.x)*.68,
    z:d.z+(blocked?0:1.85), w:.68,d:1.26,vault:false,hide:null};
}
export type TaskKind = "push"|"pull"|"breach"|"camera";
export interface Activity {kind:TaskKind; target:string; progress:number; duration:number}
export const RAGE_MS=8000;
export const BLOCK_MS=14000;
export const LAB_GATE=wall("lab-seal",LAB.landing,LAB.z,.28,3);
const connected=OBSTACLES.filter(o=>o.id!=="lab-back" && o.id!=="upper-east").concat(extensionWalls,stairWalls);
const accessGates=gates.concat(stairGates);
export function collisionLayout(closed: readonly string[], blocked: readonly string[]=[],extended=false): Obstacle[] {
  return (extended?connected:OBSTACLES).concat(extended?accessGates.filter(g=>closed.includes(g.id)):[],closed.includes(LAB_GATE.id)?[LAB_GATE]:[],DOORS.filter(d => closed.includes(d.id)),CARTS.map(d=>cartAt(d,blocked.includes(d.id))));
}

export const PICKUP_SPAWNS: PickupSpawn[] = [
  { id:"dose-a",kind:"adrenaline",x:-8,z:3.3 },
  { id:"dose-b",kind:"adrenaline",x:0,z:-25 },
  { id:"dose-c",kind:"adrenaline",x:25,z:-24 },
  { id:"dose-d",kind:"adrenaline",x:-26,z:-27 },
  { id:"lab-cell",kind:"battery",x:LAB.chamber-1.7,z:LAB.z },
  { id:"lower-cell",kind:"battery",x:-26,z:-19 },
  { id:"lower-kit",kind:"medkit",x:-30,z:-32 },
  { id: "cell-e", kind: "battery", x: -7, z: -5.6 },
  { id: "kit-e", kind: "medkit", x: 7, z: -33 },
  { id:"flash-a",kind:"flashbang",x:-24,z:-30 },
  { id:"flash-b",kind:"flashbang",x:0,z:-37 },
  { id:"flash-c",kind:"flashbang",x:25,z:-11 },
  { id: "flare-d", kind: "flare", x: -10, z: -43.5 },
  { id: "cell-a", kind: "battery", x: -10.8, z: 4.95 },
  { id: "cell-b", kind: "battery", x: 10.5, z: -6.0 },
  { id: "cell-c", kind: "battery", x: -10.5, z: -24.0 },
  { id: "cell-d", kind: "battery", x: 9.5, z: -42.8 },
  { id: "kit-a", kind: "medkit", x: 12.5, z: -2.5 },
  { id: "kit-b", kind: "medkit", x: -12.5, z: -15.8 },
  { id: "kit-c", kind: "medkit", x: 0, z: -13.5 },
  { id: "kit-d", kind: "medkit", x: -8.5, z: -35.8 },
  { id: "flare-a", kind: "flare", x: 0, z: -3.5 },
  { id: "flare-b", kind: "flare", x: -4.5, z: -21.0 },
  { id: "flare-c", kind: "flare", x: 8.5, z: -31.0 },
  { id: "lever", kind: "lever", x: 8, z: 6 },
  { id: "cable", kind: "cable", x: -9, z: -25 },
  { id: "switch-a", kind: "switch", x: -12.0, z: -12.0 },
  { id: "switch-b", kind: "switch", x: 34.7, z: -21.7 },
  { id:"upper-spare",kind:"battery",x:30,z:-24 },
  { id: "upper-kit", kind: "medkit", x: 30, z: -31 },
  { id: "upper-cell", kind: "battery", x: 33.6, z: -10 },
  { id: "upper-flare", kind: "flare", x: 25.5, z: -18.7 },
  { id: "switch-c", kind: "switch", x: 11.5, z: -41.5 },
  { id:"access-a", kind:"blue", x:-5, z:-4 },
  { id:"access-b", kind:"amber", x:30, z:-11 },
  { id: "tablet-a", kind: "tablet", ...TABLET_POINT },
];

// El servidor reparte sin reposición. Los índices también ubican las piezas 3D del visor.
const extraSites:Point[]=[
  {x:PSY-7,z:1},{x:PSY-8,z:-8},{x:PSY+7,z:-6},{x:PSY-6,z:-16},
  {x:PSY+6,z:-19},{x:PSY+9,z:-17},{x:PSY+6,z:-13},
  {x:ROOF-5,z:-8},{x:ROOF+6,z:-15},{x:ROOF-6,z:5},
  {x:BIO-8,z:-25},{x:BIO+7,z:-33},{x:BIO-6,z:-34},
  ...cargoParts.filter(p=>p.id!=="fuel"),...safeClues
];
const fuelSites=[{x:BIO-10,z:BIO_Z-31},{x:BIO-7,z:BIO_Z-30},{x:BIO-11,z:BIO_Z-29}];
const normalSites:Point[]=[...PICKUP_SPAWNS,{x:-6,z:6},{x:0,z:-9},{x:0,z:-16},
  {x:12,z:-15},{x:6,z:-24},{x:9,z:-27},{x:5,z:-20},{x:-45,z:-23},{x:33.5,z:-28.5}];
export const lootSites:Point[]=[...normalSites,...extraSites,...fuelSites].map(({x,z})=>({x,z}));
export function stationAt<T extends Point & {id:string}>(s:T,ex?:{sites?:Record<string,number>}):T{
  const index=ex?.sites?.[s.id];
  return index===undefined?s:{...s,...lootSites[index]};
}
export function placeOf(p:Point){
  const area=zone(p.x),ward=wardAt(p.x,p.z);
  return area===CORE?"Núcleo · −4":area===PSY?"Psiquiatría · +2":area===ROOF?"Azotea · +3":area===BIO?
    (p.z<BIO_Z-18?"Túnel oeste · −3":"Contención · −3"):
    p.x<=LAB.landing?"Laboratorio · −2":p.x<WEST_EDGE?"Sótano · −1":
    (ward?roomName(ward):"Pasillo")+(p.x>=LANDING?" · +1":" · 0");
}
export function dealLoot(extended:boolean,random=Math.random){
  const items= PICKUP_SPAWNS.map(p=>({...p}));
  if(extended){
    for(const kind of ["black","fuse"] as const){
      for(let i=0;i<(kind==="black"?3:2);i++)items.push({id:kind+"-"+i,kind,x:0,z:0});
    }
    items.find(p=>p.kind==="amber")!.kind="red";
    for(const kind of ["yellow","purple","white"] as const)items.push({id:"access-"+kind,kind,x:0,z:0});
  }
  const pool:number[]=[];
  const layout=collisionLayout([],[],extended);
  const limit=extended?lootSites.length-fuelSites.length:normalSites.length;
  for(let i=0;i<limit;i++){
    const p=lootSites[i],free=resolveMove(p.x,p.z,false,layout);
    if(Math.hypot(free.x-p.x,free.z-p.z)>.05)continue;
    if(pool.some(j=>Math.hypot(lootSites[j].x-p.x,lootSites[j].z-p.z)<1.12))continue;
    pool.push(i);
  }
  // Todas las llaves pueden obtenerse con los accesos restringidos todavía cerrados.
  function unlocked(index:number){
    const {x,z}=lootSites[index],area=zone(x),ward=wardAt(x,z);
    if(area===ROOF || area===BIO || x<WEST_EDGE)return false;
    if(area===PSY)return !(x>PSY+3 && z<-11.5);
    return !ward || !doorKey(ward.id,extended);
  }
  function take(early=false){
    const available=early?pool.filter(unlocked):pool;
    if(!available.length)throw Error("No hay suficientes ubicaciones para el reparto");
    const index=available[Math.floor(random()*available.length)];
    pool.splice(pool.indexOf(index),1);
    return index;
  }
  const early=(p:PickupSpawn)=>p.id.startsWith("access-") || p.kind==="tablet";
  for(const item of items.filter(early))Object.assign(item,lootSites[take(true)]);
  const sites:Record<string,number>={};
  if(extended){
    for(const p of [...cargoParts,...safeClues])sites[p.id]=p.id==="fuel"?limit+Math.floor(random()*fuelSites.length):take();
  }
  for(const item of items)if(!early(item))Object.assign(item,lootSites[take()]);
  return {items,sites};
}
export function rollLoot(random=Math.random){return dealLoot(false,random).items;}

export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function yawTo(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

export function inLight(x: number, z: number): boolean {
  if(x<WEST_EDGE) return false;
  return LIGHT_ZONES.some((zone) => Math.hypot(x - zone.x, z - zone.z) < LIGHT_RADIUS);
}

// Un haz no puede atravesar muros ni armarios altos. Segmento contra cajas alineadas a ejes.
// Se usa en el servidor para que la paralización del monstruo coincida con lo que se ve.
export function hasLineOfSight(ax: number, az: number, bx: number, bz: number, ignoreId?: string, layout = OBSTACLES): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  for (const obstacle of layout) {
    if (obstacle.id === ignoreId) continue;
    if (obstacle.kind !== "wall" && obstacle.kind !== "cabinet") continue;
    // Skip distant rooms before testing the two slab intersections.
    if (Math.max(ax, bx) < obstacle.x - obstacle.w / 2 || Math.min(ax, bx) > obstacle.x + obstacle.w / 2 ||
        Math.max(az, bz) < obstacle.z - obstacle.d / 2 || Math.min(az, bz) > obstacle.z + obstacle.d / 2) continue;
    let enter = 0;
    let exit = 1;
    let outside = false;
    const axes: Array<[number, number, number, number]> = [
      [ax, dx, obstacle.x - obstacle.w / 2, obstacle.x + obstacle.w / 2],
      [az, dz, obstacle.z - obstacle.d / 2, obstacle.z + obstacle.d / 2],
    ];
    for (const [origin, direction, min, max] of axes) {
      if (Math.abs(direction) < 1e-8) {
        if (origin <= min || origin >= max) {
          outside = true;
          break;
        }
      } else {
        let t1 = (min - origin) / direction;
        let t2 = (max - origin) / direction;
        if (t1 > t2) [t1, t2] = [t2, t1];
        enter = Math.max(enter, t1);
        exit = Math.min(exit, t2);
        if (enter > exit) {
          outside = true;
          break;
        }
      }
    }
    if (!outside && enter < 1 && exit > 0) return false;
  }
  return true;
}

export function distanceToBox(x: number, z: number, yaw: number, o: Obstacle): number {
  const dx = Math.max(Math.abs(x - o.x) - o.w / 2, 0);
  const dz = Math.max(Math.abs(z - o.z) - o.d / 2, 0);
  const distance = Math.hypot(dx, dz);
  if (distance < 0.25) return distance;
  const facing = (-Math.sin(yaw) * (o.x - x) - Math.cos(yaw) * (o.z - z)) / Math.hypot(o.x - x, o.z - z);
  return facing > 0.7 ? distance : Number.POSITIVE_INFINITY;
}

export function distanceToBoxCenter(o: Obstacle, x: number, z: number): number {
  const dx = Math.max(Math.abs(x - o.x) - o.w / 2, 0);
  const dz = Math.max(Math.abs(z - o.z) - o.d / 2, 0);
  return Math.hypot(dx, dz);
}

function clampToBounds(x: number, z: number, layout:Obstacle[]): Point {
  if((x>BOUNDS.maxX || x<BOUNDS.minX) && layout.includes(stairWalls[0])){
    const extra=zone(x);
    for(const f of flights){
      const along=(x-f.x)*f.dir;
      if(along>=0 && along<=RUN && Math.abs(z-f.z)>1.6){
        // Fuera del vano, volver al lado transitable y no al centro del muro.
        const clearance=PLAYER_RADIUS+.16;
        x=f.x+f.dir*(along<RUN/2?-clearance:RUN+clearance);
        break;
      }
    }
    const min=extra===CORE?BIO_Z-23.5:extra===BIO?BIO_Z+DRAIN_END+.5:extra?-23.5:BOUNDS.minZ;
    const max=extra===BIO || extra===CORE?BIO_Z+7.5:extra?7.5:BOUNDS.maxZ;
    return {x:Math.max(CORE-11.5,Math.min(ROOF+11.5,x)),z:Math.max(min,Math.min(max,z))};
  }
  return {
    x: Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, x)),
    z: Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, z)),
  };
}

export function resolveMove(x: number, z: number, ignoreVault: boolean, layout = OBSTACLES): Point {
  let { x: px, z: pz } = clampToBounds(x, z, layout);
  for (let pass = 0; pass < 3; pass += 1) {
    for (const o of layout) {
      if (ignoreVault && o.vault) continue;
      const hw = o.w / 2;
      const hd = o.d / 2;
      if (Math.abs(px - o.x) >= hw + PLAYER_RADIUS || Math.abs(pz - o.z) >= hd + PLAYER_RADIUS) continue;
      const cx = Math.max(o.x - hw, Math.min(px, o.x + hw));
      const cz = Math.max(o.z - hd, Math.min(pz, o.z + hd));
      const dx = px - cx;
      const dz = pz - cz;
      const dist = Math.hypot(dx, dz);
      if (dist >= PLAYER_RADIUS) continue;
      if (dist > 1e-6) {
        const push = (PLAYER_RADIUS - dist) / dist;
        px += dx * push;
        pz += dz * push;
      } else {
        const left = px - (o.x - hw);
        const right = o.x + hw - px;
        const top = pz - (o.z - hd);
        const bottom = o.z + hd - pz;
        const nearest = Math.min(left, right, top, bottom);
        if (nearest === left) px = o.x - hw - PLAYER_RADIUS;
        else if (nearest === right) px = o.x + hw + PLAYER_RADIUS;
        else if (nearest === top) pz = o.z - hd - PLAYER_RADIUS;
        else pz = o.z + hd + PLAYER_RADIUS;
      }
    }
    const clamped = clampToBounds(px, pz, layout);
    px = clamped.x;
    pz = clamped.z;
  }
  return { x: px, z: pz };
}

export function findVault(x: number, z: number, yaw: number, layout = OBSTACLES): { obstacle: Obstacle; length: number } | null {
  const dirX = -Math.sin(yaw);
  const dirZ = -Math.cos(yaw);
  const margin = 0.2;
  let best: { obstacle: Obstacle; length: number; enter: number } | null = null;
  for (const o of layout) {
    if (!o.vault) continue;
    let tMin = 0;
    let tMax = Infinity;
    let hit = true;
    const axes: Array<[number, number, number]> = [
      [x, dirX, o.w / 2 + margin],
      [z, dirZ, o.d / 2 + margin],
    ];
    const centers = [o.x, o.z];
    for (let index = 0; index < 2; index += 1) {
      const [origin, direction, half] = axes[index];
      const min = centers[index] - half;
      const max = centers[index] + half;
      if (Math.abs(direction) < 1e-8) {
        if (origin < min || origin > max) {
          hit = false;
          break;
        }
      } else {
        let t1 = (min - origin) / direction;
        let t2 = (max - origin) / direction;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) {
          hit = false;
          break;
        }
      }
    }
    if (!hit || tMin > 1.3) continue;
    if (!best || tMin < best.enter) best = { obstacle: o, length: tMax + 0.45, enter: tMin };
  }
  if (!best) return null;
  // Check the full arc against solid obstacles and require a clear landing.
  for (let t = 0.1; t < best.length; t += 0.1) {
    const px = x + dirX * t, pz = z + dirZ * t;
    const open = resolveMove(px, pz, true, layout);
    if (Math.hypot(px - open.x, pz - open.z) > 0.001) return null;
  }
  const endX = x + dirX * best.length, endZ = z + dirZ * best.length;
  const end = resolveMove(endX, endZ, false, layout);
  if (Math.hypot(endX - end.x, endZ - end.z) > 0.001) return null;
  return { obstacle: best.obstacle, length: best.length };
}

export function nearestHideSpot(x: number, z: number, range = 1.6, id?: string, layout = OBSTACLES): Obstacle | null {
  let best: Obstacle | null = null;
  let bestDistance = range;
  for (const o of layout) {
    if (!o.hide || (id && o.id !== id)) continue;
    const distance = distanceToBoxCenter(o, x, z);
    if (distance <= bestDistance && hasLineOfSight(x, z, o.x, o.z, o.id, layout)) {
      best = o;
      bestDistance = distance;
    }
  }
  return best;
}

export function hideExit(o: Obstacle): Point {
  return { x: o.x, z: o.z + o.d / 2 + 0.7 };
}
