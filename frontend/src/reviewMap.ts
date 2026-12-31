import { airParts, DRAIN_END, stationHeight, centralZ, CORE, BIO, BIO_Z, DRAIN, PAD, PSY, ROOF, flights, gates, stations } from "../../shared/expansion";
import {
  AED, BASE_EDGE, BOUNDS, DOORS, drawersFor, EXIT_POINT, LAB, LAB_GATE, LANDING, LOWER, MONSTER_SPAWN,
  PANEL, PICKUP_LABELS, RISE, SECURITY_CAMERAS, SERVICE_STAIRS, SPAWN_POINTS, STAIRS, WEST_EDGE,
  collisionLayout, floorY, hasLineOfSight, pickupHeight, resolveMove, dealLoot, stationAt, roomName, yawTo,
  type CameraPoint, type Obstacle, type Point
} from "../../shared/map";

export const floorOf = (x:number) => Math.floor(floorY(x)/RISE+.5);
export const floorNumber = (n:number) => n>0 ? "+"+n : String(n);
export const levels = [
  {n:3,name:"Azotea",x:ROOF,z:5,yaw:0,left:ROOF-12,right:ROOF+12,top:-24,bottom:8},
  {n:2,name:"Psiquiatría",x:PSY,z:5,yaw:0,left:PSY-12,right:PSY+12,top:-24,bottom:8},
  {n:1,name:"Cirugía",x:25,z:-8.4,yaw:0,left:LANDING,right:BOUNDS.maxX,top:-35,bottom:-7},
  {n:0,name:"Hospital",x:0,z:7,yaw:0,left:WEST_EDGE,right:BASE_EDGE,top:BOUNDS.minZ,bottom:BOUNDS.maxZ},
  {n:-1,name:"Sótano",x:-24,z:-18,yaw:.25,left:LAB.top,right:LOWER,top:BOUNDS.minZ,bottom:BOUNDS.maxZ},
  {n:-2,name:"Laboratorio",x:-43,z:LAB.z,yaw:Math.PI/2,left:BOUNDS.minX,right:LAB.landing,top:LAB.z-5,bottom:LAB.z+5},
  {n:-3,name:"Contención",x:BIO,z:BIO_Z+5,yaw:0,left:BIO-12,right:BIO+12,top:BIO_Z+DRAIN_END,bottom:BIO_Z+8},
  {n:-4,name:"Núcleo",x:CORE,z:BIO_Z+3,yaw:0,left:CORE-12,right:CORE+12,top:BIO_Z-24,bottom:BIO_Z+8}
];
export type Level=typeof levels[number];
export type Marker = Point & {
  name:string;
  type:"Objeto"|"Destino"|"Cámara"|"Sala"|"Escondite"|"Cajón"|"Escalera";
  id?:string;
  camera?:CameraPoint;
  y?:number;
};

export function makeReview(extended:boolean, random=Math.random){
  const floors=levels.filter(l=>extended || (l.n>=-2 && l.n<=1));
  const closed=[...DOORS.map(d=>d.id),LAB_GATE.id];
  if(extended)closed.push(...gates.map(g=>g.id),...flights.filter(f=>f.key).map(f=>f.id));
  const openLayout=collisionLayout([],[],extended);
  const closedLayout=collisionLayout(closed,[],extended);
  const loot=dealLoot(extended,random);
  const pickups=loot.items.map(p=>({...p,collected:false}));
  const markers:Marker[]=[];
  function add(p:Point,type:Marker["type"],name:string,id?:string,y?:number){
    markers.push({x:p.x,z:p.z,type,name,id,y});
  }
  add(EXIT_POINT,"Destino","Salida de Urgencias");
  add(AED,"Destino","Desfibrilador",undefined,1.35);
  add(PANEL,"Destino","Generador");
  add(SPAWN_POINTS[0],"Destino","Inicio del equipo");
  add(MONSTER_SPAWN,"Destino","Celador",undefined,1.26);
  if(extended){
    add(PAD,"Destino","Helipuerto");
    add(DRAIN,"Destino","Salida del túnel");
    add({x:BIO,z:centralZ},"Destino","Central de rescate","central",1.7);
    for(const s of stations)add(stationAt(s,loot),"Destino",s.name,s.id,stationHeight(s.id));
    for(const f of flights)add(f,"Escalera",f.to,f.id);
  }
  for(const z of STAIRS)add({x:BASE_EDGE,z},"Escalera","Cirugía");
  for(const z of SERVICE_STAIRS)add({x:WEST_EDGE,z},"Escalera","Sótano",z===-5?"down-s":"down-n");
  add({x:LAB.top,z:LAB.z},"Escalera","Laboratorio");
  for(const p of pickups)add(p,"Objeto",PICKUP_LABELS[p.kind],p.id,pickupHeight(p.kind));
  for(const d of DOORS)if(!d.id.startsWith("down-"))add(d,"Sala",roomName(d),d.id);
  for(const camera of SECURITY_CAMERAS)markers.push({...camera,camera,type:"Cámara",name:camera.label});
  for(const d of drawersFor(extended))add(d,"Cajón","Cajón",d.id,.8);
  for(const o of openLayout)if(o.hide)add(o,"Escondite",o.hide==="bed"?"Cama":"Armario",o.id,.75);
  return {extended,sites:loot.sites,floors,markers,pickups,closed,openLayout,closedLayout};
}

// Encuentra un punto libre desde el que se vea el objeto, incluso junto a una pared.
export function inspectPose(p:Marker,layout:Obstacle[],reach?:number){
  if(p.camera)return {...p.camera,eye:p.camera.height??3.24};
  const n=floorOf(p.x);
  const central=p.id==="central" || airParts.some(part=>part.mount===p.id);
  const distance=p.id==="central"?5.7:p.name==="Helipuerto"?9:p.name==="Celador"?3.5:p.type==="Objeto"?1.65:2.5;
  // Las estanterías del archivo son decorativas y no aparecen en la colisión.
  // Acercarse desde el pasillo central evita colocar la cámara entre los libros.
  const shelf=p.x>PSY+3 && p.x<PSY+12 && p.z>=-20.5 && p.z<=-11.5;
  const start=p.x===AED.x && p.z===AED.z?Math.PI:central || (shelf && p.z>-16)?Math.PI:p.type==="Sala"?-Math.sign(p.x)*Math.PI/2:0;
  for(const r of [reach??distance,1.4,.85]){
    for(let i=0;i<16;i++){
      const angle=start+i*Math.PI/8;
      const x=p.x+Math.sin(angle)*r,z=p.z+Math.cos(angle)*r;
      if(floorOf(x)!==n)continue;
      if(shelf && Math.abs(z+16)>2.95)continue;
      const free=resolveMove(x,z,false,layout);
      if(Math.hypot(free.x-x,free.z-z)>.01 || !hasLineOfSight(x,z,p.x,p.z,p.id,layout))continue;
      return {x,z,eye:1.62,yaw:yawTo(p.x-x,p.z-z),pitch:Math.atan2((p.y??1.2)+floorY(p.x)-floorY(x)-1.62,r)};
    }
  }
  return {...resolveMove(p.x,p.z,false,layout),eye:1.62,yaw:0,pitch:-.4};
}
