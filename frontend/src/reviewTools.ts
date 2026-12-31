import { routes, type EscapeRoute } from "../../shared/book";
import { DRAIN, PAD, stations, stationHeight } from "../../shared/expansion";
import { AED, EXIT_POINT, PANEL, PICKUP_LABELS, drawersFor, pickupHeight, stationAt, type Point, type Obstacle } from "../../shared/map";
import { $ } from "./dom";
import { floorOf, levels, inspectPose, type Marker } from "./reviewMap";
import type { RoomView } from "./types";

export type TestPose=Point & {yaw:number;pitch:number};

export function reviewTools(room:RoomView,layout:Obstacle[],move:(pose:TestPose,route?:EscapeRoute)=>void,back:()=>void){
  const place=$<HTMLSelectElement>("#test-place"),route=$<HTMLSelectElement>("#test-route");
  place.replaceChildren();
  route.replaceChildren();
  const poses:TestPose[]=[];
  function add(name:string,pose:TestPose){
    place.add(new Option(name,String(poses.length)));
    poses.push(pose);
  }
  function near(p:Point,name:string,id?:string,y=1.45,type:Marker["type"]="Destino"){
    const pose=inspectPose({...p,name,id,y,type},layout,p===AED?2:1.45);
    add(name+" · Piso "+floorOf(p.x),pose);
    return pose;
  }
  const targets=new Map<string,TestPose>();
  near(AED,"Desfibrilador",undefined,1.35);
  const panel=near(PANEL,"Generador");
  add("Urgencias",{...EXIT_POINT,yaw:0,pitch:0});
  if(room.extra){
    add("Helipuerto",{...PAD,yaw:0,pitch:0});
    add("Salida del desagüe",{...DRAIN,yaw:0,pitch:0});
    for(const s of stations){
      const name=s.id==="console" && room.extra.done.includes("console")?"Llamar al helicóptero":s.name;
      targets.set(s.id,near(stationAt(s,room.extra),name,s.id,stationHeight(s.id)));
    }
  }
  for(const l of levels)if(room.extra || (l.n>=-2 && l.n<=1))add("Piso "+l.n+" · "+l.name,{...l,pitch:0});
  for(const p of room.pickups)if(!p.collected)near(p,PICKUP_LABELS[p.kind],p.id,pickupHeight(p.kind),"Objeto");
  for(const d of drawersFor(!!room.extra))if(!room.shift.searched.includes(d.id))near(d,"Cajón "+d.id,d.id,.8,"Cajón");
  const ready={main:targets.get("keypad")??panel,air:targets.get("console"),drain:targets.get("wheel-0"),core:targets.get("reactor")};
  for(const [id,label] of Object.entries(routes))if(ready[id as EscapeRoute])route.add(new Option(label,id));
  $("#test-go").onclick=()=>move(poses[place.selectedIndex]);
  $("#test-prepare").onclick=()=>{
    const id=route.value as EscapeRoute;
    const pose=ready[id];
    if(pose)move(pose,id);
  };
  $("#test-back").onclick=back;
}
