import type { Socket } from "socket.io-client";
import {
  DRAWERS,drawerSide,generatorKey,BOUNDS, DOORS, EXIT_POINT, LOCKS, PANEL, PICKUP_LABELS, SPEED,
  collisionLayout, hasLineOfSight, inLight, powered, resolveMove, wardAt, wrapAngle, yawTo,
  type Point,
} from "../../shared/map";
import type { PlayerView, RoomView } from "./types";

export type Actor = PlayerView & Point;
type Goal = Point & { id: string; label: string };
type Agent = {
  client: Socket; label: string; route: Point[]; nextPlan: number;
  target: string; actionAt: number; running: boolean;
};
const distance = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.z-b.z);
const passes = collisionLayout([]);
const width = Math.round((BOUNDS.maxX-BOUNDS.minX)*2)+1;
const count = width*(Math.round((BOUNDS.maxZ-BOUNDS.minZ)*2)+1);

// Una sola cuadrícula de medio metro. Las puertas se abren durante el recorrido.
const cells = Array.from({length:count}, (_,i) => {
  const x = BOUNDS.minX+(i%width)/2, z = BOUNDS.minZ+Math.floor(i/width)/2;
  const free = resolveMove(x,z,false,passes);
  return free.x===x && free.z===z ? free : null;
});
const previous = new Int32Array(count), queue = new Int32Array(count);
function nearest(p: Point) {
  const center = Math.round((p.z-BOUNDS.minZ)*2)*width+Math.round((p.x-BOUNDS.minX)*2);
  let index=-1, best=Infinity;
  for (let dz=-3;dz<=3;dz++) for (let dx=-3;dx<=3;dx++) {
    const i=center+dz*width+dx, cell=cells[i];
    if (!cell) continue;
    const d=distance(cell,p);
    if (d<best && hasLineOfSight(cell.x,cell.z,p.x,p.z,undefined,passes)) {
      best=d; index=i;
    }
  }
  return index;
}
function findPath(from: Point, to: Point): Point[] {
  const start=nearest(from), end=nearest(to);
  if (start<0 || end<0) return [];
  previous.fill(-1);
  previous[start]=start;
  queue[0]=start;
  let length=1;
  for(let i=0;i<length;i++) {
    const n=queue[i];
    if(n===end) {
      const path: Point[]=[];
      for(let j=end;j!==start;j=previous[j]) path.push(cells[j]!);
      return path;
    }
    for(const j of [n+1,n-1,n+width,n-width]) {
      if (!cells[j] || previous[j]!==-1 || Math.abs(n%width-j%width)>1) continue;
      previous[j]=n;
      queue[length++]=j;
    }
  }
  return [];
}

const tasks = [
  ["tablet-a","access-a","lever","switch-a"],
  ["flare-a","cable","switch-c"],
  ["access-b","switch-b"]
];
function mission(p: Actor, survivors: Actor[], room: RoomView): Goal {
  const team=survivors.filter(a=>!a.caught);
  const mine=tasks.flatMap((ids,i)=> {
    const owner=survivors[i];
    return (owner.caught ? team[i%team.length] : owner)===p ? ids : [];
  });
  for(const id of mine) {
    const item=room.pickups.find(o=>o.id===id);
    if(!item) continue;
    const key=LOCKS[wardAt(item.x,item.z)?.id??""];
    if(key && !room.cards.includes(key)) continue;
    return {...item,label:"Busca "+PICKUP_LABELS[item.kind].toLowerCase()};
  }
  for(const [i,d] of DRAWERS.slice(0,4).entries()){
    const slot=i>>1;
    if(p!==team[slot%team.length] || room.shift.notes[slot])continue;
    const report=room.pickups.find(o=>o.kind===(slot?"report-b":"report-a"));
    if(report)return {...report,label:"Recoge "+PICKUP_LABELS[report.kind]};
    if(room.shift.searched.includes(d.id) || !room.cards.includes(slot?"amber":"blue"))continue;
    return {...d,z:d.z+drawerSide(i)*.84,label:"Busca informe "+(slot?"B":"A")};
  }
  if(powered(room.panel) && room.shift.notes.every(Boolean) && room.shift.exitIn<0 && p===team[0])
    return {...PANEL,id:"generator",label:"Activa generador"};
  if(p.parts.lever || p.parts.switch || p.parts.cable)
    return {...PANEL,id:"panel",label:"Va al tablero"};
  return {...EXIT_POINT,x:(survivors.indexOf(p)-1)*.65,id:"exit",label:room.shift.exitIn>=0?"Escapa":"Cubre la salida"};
}

export class SimulationBots {
  readonly agents: Agent[];
  private doors="";
  layout=passes;
  constructor(clients:Socket[]) {
    this.agents=clients.map(client=>({client,label:"En sala",route:[],nextPlan:0,target:"",actionAt:0,running:false}));
  }

  step(room: RoomView, now:number, dt:number) {
    const players=room.players as Actor[];
    const survivors=players.filter(p=>p.role==="survivor");
    const monster=players.find(p=>p.role==="monster");
    if(room.phase!=="playing" || !monster || survivors.length!==3) return;
    const doors=room.closed.join();
    if(doors!==this.doors) {
      this.doors=doors;
      this.layout=collisionLayout(room.closed);
    }
    const visible=(a:Point,b:Point)=>hasLineOfSight(a.x,a.z,b.x,b.z,undefined,this.layout);
    for (const agent of this.agents) {
      const {client}=agent;
      const p=players.find(actor=>actor.id===client.id);
      if(!p || p.caught || p.respawning) {
        agent.label=p?.respawning?"Reaparece":"Sin vidas";
        agent.nextPlan=0;
        continue;
      }
      const hunter=p===monster;
      const victim=survivors.filter(a=>!a.caught && !a.respawning && !a.safe)
        .sort((a,b)=>distance(a,p)-distance(b,p))[0];
      if(hunter && room.monsterStunned && !room.monsterJamReadyIn && agent.actionAt<=now){
        client.emit("monster:jam"); agent.actionAt=now+500;
      }
      if(hunter && (!victim || room.monsterStunned)) {
        agent.label=room.monsterStunned?"Inmovilizado":"Al acecho";
        continue;
      }
      const goal:Goal=hunter ? {x:victim.x,z:victim.z,id:victim.id,label:"Persigue a "+victim.name}
        : mission(p,survivors,room);
      agent.label=goal.label;
      const range=distance(p,goal);
      const arrived=range<(hunter ? 1.65 : goal.id==="exit" ? .55 : 1.35) && visible(p,goal);
      if(!arrived && (agent.target!==goal.id || agent.nextPlan<=now)) {
        agent.target=goal.id;
        agent.route=findPath(p,goal);
        agent.nextPlan=now+(hunter?500:2600);
      }
      while(agent.route.length && distance(p,agent.route.at(-1)!)<.09) agent.route.pop();
      const step=agent.route.at(-1)??goal;
      const door=DOORS.find(d=>room.closed.includes(d.id) && distance(d,p)<1.75 &&
        agent.route.slice(-4).some(pt=>Math.abs(pt.x-d.x)<.35 && Math.abs(pt.z-d.z)<.7));
      const danger=!hunter && distance(p,monster)<9 && visible(p,monster);
      const defend=danger && (!room.flashlightJammed || room.flashlightFlicker) && !p.safe && (now/1000+survivors.indexOf(p))%5<3.1;
      const aim=defend ? monster : arrived || door ? door??goal : agent.route.at(-2)??step;
      const yaw=p.yaw+Math.max(-.55,Math.min(.55,wrapAngle(yawTo(aim.x-p.x,aim.z-p.z)-p.yaw)));
      const aligned=(t:Point)=>Math.abs(wrapAngle(yawTo(t.x-p.x,t.z-p.z)-yaw))<.25;
      if(!hunter) {
        if(p.exhausted || p.stamina<12) agent.running=false;
        else if(p.stamina>68 || danger) agent.running=true;
        if(defend) agent.label="Frena al celador";
      }
      if(door) agent.label="Abre la puerta";
      const sprint=agent.running && !arrived && !door;
      const light=inLight(p.x,p.z);
      const speed=hunter ? room.rageIn ? SPEED.monsterRage : room.monsterDashing ? (light?SPEED.monsterPowerLightRun:SPEED.monsterPowerRun)
        : light?SPEED.monsterLightWalk:SPEED.monsterDarkWalk : sprint?SPEED.run:SPEED.walk;
      const move=arrived || door ? 0 : Math.min(1,speed*dt/Math.max(.001,distance(step,p)));
      client.emit("player:state",{x:p.x+(step.x-p.x)*move,z:p.z+(step.z-p.z)*move,yaw,sprint,
        flashlight:!hunter && (!danger || defend),beamYaw:yaw,pitch:0});
      if(now<agent.actionAt) continue;
      if(door) client.emit("action:door",door.id);
      else if(hunter) {
        if(arrived && aligned(goal)) client.emit("monster:scare",{targetId:victim.id});
        else if(room.shift.exitIn>=0 && !room.rageUsed) client.emit("monster:rage");
        else if(range<12 && !room.monsterJamReadyIn) client.emit("monster:jam");
        else if(range<9 && !room.monsterDashReadyIn) client.emit("monster:dash");
        else continue;
      } else if(danger && p.flares && distance(p,monster)<6 && aligned(monster)) {
        client.emit("action:flare");
      } else if(arrived) {
        if(goal.id==="generator")client.emit("action:shift",{kind:"generator",target:generatorKey(room.shift.notes,room.shift.reverse)});
        else if(DRAWERS.some(d=>d.id===goal.id))client.emit("action:shift",{kind:"search",target:goal.id});
        else if(goal.id==="panel") {
          agent.label=room.panel.lever || p.parts.lever?"Repara el tablero":"Espera la palanca";
          if(room.panel.lever || p.parts.lever) client.emit("action:repair");
        } else if(goal.id!=="exit") client.emit("action:collect",goal.id);
      } else continue;
      agent.actionAt=now+500;
    }
  }
}
