import type {Obstacle, Point} from "./map.js";

export type Mode="original"|"extended";
export type ExtraCard="yellow"|"red"|"purple"|"white";
export const colors:Record<string,string>={blue:"azul",amber:"ámbar",yellow:"amarilla",red:"roja",purple:"morada",white:"blanca"};
// Las tres escaleras siguen el mismo eje y pendiente que las de Cirugía.
export const PSY=56.5, ROOF=88.5, BIO=-72.5, BIO_Z=-20;
export const CORE=BIO-32;
export const reactor={id:"reactor",x:CORE,z:BIO_Z-4,name:"Operar núcleo"};
export const clearance={id:"clearance",x:-43,z:-16.2,name:"Acceso 04"};
export const CORE_DURATION=60000, CORE_GRACE=10000, CORE_WINDOW=5000;
export const CORE_GATE_X=BIO-12;
export interface CoreView {
  digits:string[]; fuses:number; unlocked:boolean;
  operator?:string; name?:string; solo:boolean; remaining:number; drift:number; saved:string[];
  sealIn:number; failures:number; round:number; required:number; hits:number;
}
export const RUN=8, HALF_STAIR=1.35;
export const flights=[
  {id:"ward",x:36.5,z:-10,dir:1,key:"",from:"Preoperatorio +1",to:"Psiquiatría +2"},
  {id:"sky",x:PSY+12,z:0,dir:1,key:"white",from:"Psiquiatría +2",to:"Azotea +3"},
  {id:"seal",x:CORE_GATE_X,z:BIO_Z,dir:-1,key:"protocol",from:"Contención −3",to:"Sector −4"},
  {id:"deep",x:-52.5,z:BIO_Z,dir:-1,key:"red",from:"Laboratorio −2",to:"Contención −3"}
];
export function stairAt(x:number){
  return flights.find(f=>(x-f.x)*f.dir>=0 && (x-f.x)*f.dir<=RUN);
}
export const stairGates:Obstacle[]=flights.map(f=>({
  id:f.id,x:f.x,z:f.z,w:.2,d:HALF_STAIR*2,kind:"wall",vault:false,hide:null
}));
export const floorNames:Record<number,string>={[PSY]:"+2 · Psiquiatría",[ROOF]:"+3 · Azotea",[CORE]:"−4 · Núcleo",[BIO]:"−3 · Contención"};
export function zone(x:number){
  return x<BIO-16 ? CORE : x<-56.5 ? BIO : x>72.5 ? ROOF : x>40.5 ? PSY : 0;
}
export const documents=(size:number)=>size>=7?4:size>=4?3:2;
export const DRAIN_END=-60;
export const PAD={x:ROOF,z:-14}, DRAIN={x:BIO,z:BIO_Z+DRAIN_END+2.5};
export const DRAIN_MS=40000, TURN_MS=8000;
export const sluiceWheels=[-1,1].map((side,i)=>({
  id:"wheel-"+i,name:"Mantener para girar válvula "+(i?"B":"A"),x:BIO+side*3.8,z:BIO_Z-54.6,slot:undefined
}));
export const safeClues=[
  {id:"safe-a",name:"Leer combinación A",x:12,z:-35.5,slot:undefined},
  {id:"safe-b",name:"Leer combinación B",x:33.4,z:-28.5,slot:undefined}
];
export const pumpParts=[
  {id:"valve-a",name:"Válvula A",x:12,z:-15,mount:"inlet",offset:6},
  {id:"valve-b",name:"Válvula B",x:-45,z:-23,mount:"outlet",offset:10}
];
export function humidTunnel(p:Point){
  const width=p.z>BIO_Z-36?2:12;
  return Math.abs(p.x-BIO)<width && p.z<BIO_Z-18 && p.z>BIO_Z-55;
}
export function humidityOut(p:Point,now:number){
  if(!humidTunnel(p))return false;
  const t=now%5600;
  return t<170 || (t>=510 && t<740) || (t>=3750 && t<3890);
}
export const FLIGHT=60000, SABOTAGE=12000, RECHARGE=40000;
export interface ExpansionView {
  core?:CoreView;
  sites?:Record<string,number>;
  done:string[];
  carriers?:Record<string,string>;
  safe?:string[];
  drainIn:number;
  turning:number;
  turnIn:number;
  heliIn:number;
  disabled:string;
  repairIn:number;
  cooldown:number;
}
// El equipo transporta cada pieza hasta su propio soporte en la central de −3.
export const airParts=[
  {id:"antenna-a",name:"Antena A",card:"yellow",x:-12,z:-6,mount:"mast-a",offset:-4.5},
  {id:"transceiver",name:"Radio de rescate",card:"blue",x:-11.5,z:-22,mount:"console",offset:-1.5},
  {id:"antenna-b",name:"Antena B",card:"purple",x:PSY+5,z:-16,mount:"mast-b",offset:1.5},
  {id:"fuel",name:"Gasolina",card:"red",x:BIO-10,z:BIO_Z-31,mount:"tank",offset:4.5}
];
export const cargoParts: (typeof airParts[number] | typeof pumpParts[number])[]=[...airParts,...pumpParts];
export const centralZ=BIO_Z+6;
export function stationHeight(id:string){
  if(id==="fuel")return .54;
  if(id==="transceiver")return .66;
  if(id.startsWith("antenna-"))return .85;
  return 1.25;
}
export function radioRequirement(done:string[],power:boolean,cards:string[]){
  const missing=airParts.find(part=>!done.includes(part.mount));
  if(missing)return "Falta instalar en la central · "+missing.name;
  if(!power)return "Restaura la electricidad en el sótano.";
  if(!cards.includes("white"))return "Busca la tarjeta blanca para usar la radio.";
  return "";
}

export const stations=[
  {...reactor,slot:undefined},{...clearance,slot:undefined},
  {id:"records",x:PSY+9,z:-20,name:"Leer expediente psiquiátrico",slot:2},
  {id:"analysis",x:BIO+9,z:BIO_Z-10,name:"Leer informe de contención",slot:3},
  ...airParts.flatMap(p=>[
    {id:p.id,x:p.x,z:p.z,name:"Recoger "+p.name,slot:undefined},
    {id:p.mount,x:BIO+p.offset,z:centralZ,name:p.id==="fuel"?"Llenar depósito":"Instalar "+p.name,slot:undefined}
  ]),
  ...pumpParts.flatMap(p=>[
    {id:p.id,x:p.x,z:p.z,name:"Recoger "+p.name,slot:undefined},
    {id:p.mount,x:BIO+p.offset,z:BIO_Z-4,name:"Instalar "+p.name,slot:undefined}
  ]),
  ...safeClues,...sluiceWheels,
  {id:"cutters",x:BIO-8,z:BIO_Z+2,name:"Abrir caja fuerte"},
  {id:"pump",x:BIO+8,z:BIO_Z-4,name:"Apagar bombas"},
  {id:"chains",x:BIO,z:BIO_Z-17.6,name:"Cortar cadenas"},
  {id:"vault",x:PSY+3,z:-16,name:"Abrir archivo · morada"},
  {id:"keypad",x:1.5,z:-45.85,name:"Introducir código"}
];
export const gates=[
  {id:"maintenance-a",x:-9.5,z:-.2,w:1.8,d:.22},
  {id:"maintenance-b",x:-11,z:-8.8,w:1.8,d:.22},
  {id:"vault",x:PSY+3,z:-16,w:.22,d:2.4},
  {id:"chains",x:BIO,z:BIO_Z-18,w:4,d:.25},
  {id:"sluice",x:BIO,z:BIO_Z-55,w:4,d:.32}
].map((g):Obstacle=>({...g,kind:"wall",hide:null,vault:false}));
const walls:Obstacle[]=[];
function wall(id:string,x:number,z:number,w:number,d:number,kind:Obstacle["kind"]="wall"){
  if(zone(x)===BIO || zone(x)===CORE)z+=BIO_Z;
  walls.push({id,x,z,w,d,kind,vault:kind==="bed",hide:kind==="bed"?"bed":null});
}
for(const x of [PSY,ROOF,BIO,CORE]){
  const end=x===BIO?DRAIN_END:-24;
  for(const s of [-1,1]){
    const edge=x+s*12;
    const f=flights.find(f=>f.x+f.dir*RUN===edge || f.x===edge);
    if(!f)wall(x+"-side"+s,edge,(8+end)/2,.3,8-end);
    else{
      const z=f.z-(x===BIO || x===CORE?BIO_Z:0);
      wall(x+"-north"+s,edge,(end+z-HALF_STAIR)/2,.3,z-HALF_STAIR-end);
      wall(x+"-south"+s,edge,(8+z+HALF_STAIR)/2,.3,8-z-HALF_STAIR);
    }
  }
  for(const z of [8,end])wall(x+"-end"+z,x,z,24,.3);
}
for(const s of [-1,1]){
  for(const z of [2,-7,-16]){
    wall("partition"+s+z,PSY+s*3,z+2.85,.2,3.3);
    wall("partition2"+s+z,PSY+s*3,z-2.85,.2,3.3);
    const archive=s===1 && z===-16;
    wall("cot"+s+z,PSY+s*9,z+(archive?1.32:1.7),3,1.4,"bed");
    // En el archivo dejamos libre el frente de las estanterías y el expediente.
    wall("psy-drawer-"+s+"-"+z,PSY+s*(archive?10.4:6.7),archive?-18.98:z-4,1.42,.62,"drawer");
  }
  for(const z of [-2.5,-11.5])wall("padded"+s+z,PSY+s*7.5,z,9,.22);
  wall("archive"+s,PSY+s*3,-22.25,.2,3.5);
  wall("vent"+s,ROOF+s*7,1,3.2,3.4,"fixture");
  if(s===1)wall("shaft-east",BIO+7,-27,10,18);
  for(const z of [-2,-10])wall("pod"+s+z,BIO+s*4,z,2.2,3.2,"fixture");
}
for(const s of [-1,1])wall("front"+s,PSY+s*3,7.25,.2,1.5);
// El túnel de servicio y el desagüe no se comunican detrás de las cadenas.
wall("shaft-west",BIO-4,-27,4,18);
wall("service-bend",BIO-10,-22,4,.35);
wall("service-return",BIO-7.8,-27,3.6,.35);
wall("service-end",BIO-9,-34.5,6,3);
// El agua desemboca en galerías con dos ramales ciegos y una cámara de esclusa.
wall("drain-first",BIO,-40,14,.44);
wall("drain-blind",BIO+5,-43,14,.44);
wall("drain-second",BIO-4,-46,16,.44);
wall("drain-third",BIO+3.5,-50,17,.44);
wall("drain-endcap",BIO+8,-47, .44,2.4);
for(const side of [-1,1]){
  wall("sluice-side"+side,BIO+side*7,-55,10,.5);
  wall("outfall"+side,BIO+side*7,-57.5,10,5);
}
wall("vessel",CORE,-10,5,5,"fixture");
for(const side of [-1,1])for(const z of [-16,-6,3])wall("conduit"+side+z,CORE+side*8,z,1.8,2,"fixture");
wall("central",BIO,6.65,12,1.3,"fixture");
wall("separator",BIO+7,-7.4,10,.24);
wall("tanks",BIO-8,-12,4,2,"fixture");
wall("radio",ROOF-9,-18.6,2,2,"fixture");
wall("shed",ROOF+10,-8,3,2,"fixture");
export const extensionWalls=walls;
// Solo en la modalidad extendida, sustituir los muros exteriores por tramos con vano.
export const stairWalls:Obstacle[]=[];
for(const f of flights){
  const block=(id:string,x:number,z:number,w:number,d:number)=>stairWalls.push({
    id:f.id+id,kind:"wall",x,z,w,d,vault:false,hide:null
  });
  for(const s of [-1,1])block("rail"+s,f.x+f.dir*RUN/2,f.z+s*(HALF_STAIR+.1),RUN,.2);
  if(f.id==="sky" || f.id==="seal")continue;
  const start=f.id==="ward"?-35:-25,end=f.id==="ward"?-7:-15;
  block("north",f.x,(start+f.z-HALF_STAIR)/2,.32,f.z-HALF_STAIR-start);
  block("south",f.x,(end+f.z+HALF_STAIR)/2,.32,end-f.z-HALF_STAIR);
}
