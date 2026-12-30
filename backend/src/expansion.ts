import { FLIGHT, RECHARGE, SABOTAGE, flights, stations, cargoParts, pumpParts, safeClues, sluiceWheels, DRAIN_MS, TURN_MS, colors, radioRequirement, type ExpansionView } from "../../shared/expansion.js";
import { placeOf,stationAt,generatorKey, hasLineOfSight, type Obstacle, type Point } from "../../shared/map.js";
import type {Shift} from "./shift.js";

type Result={ok:boolean;message:string;alarm?:string;open?:string};
const fail=(message:string):Result=>({ok:false,message});

import { Protocol } from "./protocol.js";

export class Expansion {
  core=new Protocol();
  sites?:Record<string,number>;
  done:string[]=[];
  heliAt=0;
  carriers:Record<string,string>={};
  private nextTry=0;
  private safeTry=0;
  private safe=safeClues.map(()=>"");
  private drainAt=0;
  private turnAt=0;
  private wheels=new Map<string,string>();

  release(id:string){
    if(this.wheels.delete(id))this.turnAt=0;
  }

  // Solo cuenta el tiempo continuo con ambas válvulas ocupadas por jugadores distintos.
  advance(now:number,living:number,eligible:(id:string,station:Point)=>boolean){
    if(!this.wheels.size)return false;
    for(const [id,key] of this.wheels){
      const wheel=sluiceWheels.find(w=>w.id===key)!;
      if(!eligible(id,wheel))this.release(id);
    }
    if(!living || this.wheels.size<Math.min(2,living)){
      this.turnAt=0;
      return false;
    }
    if(!this.turnAt)this.turnAt=now+TURN_MS;
    if(now<this.turnAt)return false;
    this.wheels.clear();
    this.turnAt=0;
    this.done.push("sluice");
    return true;
  }
  disabled="";
  repairAt=0;
  readyAt=0;

  transfer(owner:string,next:string){
    let count=0;
    for(const part of cargoParts)if(this.carriers[part.id]===owner){
      this.carriers[part.id]=next;
      count++;
    }
    return count;
  }
  view(now:number,hunter=false):ExpansionView {
    let turning=0;
    for(const key of this.wheels.values())turning|=key==="wheel-0"?1:2;
    return {core:this.core.view(now,hunter),sites:this.sites,safe:hunter?undefined:this.safe,drainIn:this.drainAt?Math.max(0,this.drainAt-now):-1,
      turning,turnIn:this.turnAt?Math.max(0,this.turnAt-now):-1,done:this.done,carriers:hunter?undefined:this.carriers,heliIn:this.heliAt?Math.max(0,this.heliAt-now):-1,
      disabled:this.repairAt>now?this.disabled:"",repairIn:Math.max(0,this.repairAt-now),cooldown:Math.max(0,this.readyAt-now)};
  }
  resume(ms:number){
    this.core.resume(ms);
    if(this.heliAt)this.heliAt+=ms;
    if(this.nextTry)this.nextTry+=ms;
    if(this.safeTry)this.safeTry+=ms;
    if(this.drainAt)this.drainAt+=ms;
    if(this.turnAt)this.turnAt+=ms;
    if(this.readyAt)this.readyAt+=ms;
    if(this.repairAt)this.repairAt+=ms;
  }
  act(id:string,p:Point & {role:string;id:string},now:number,cards:string[],layout:Obstacle[],shift:Shift,power=false,code?:string):Result {
    const sabotage=id.startsWith("cut:");
    const flight=sabotage?flights.find(f=>f.id===id.slice(4)):undefined;
    const station=stations.find(s=>s.id===(id==="call"?"console":id));
    const site=flight??(station && stationAt(station,this));
    if(!site || Math.hypot(site.x-p.x,site.z-p.z)>2.4 ||
        !hasLineOfSight(p.x,p.z,site.x,site.z,id,layout))return fail("Acércate al punto de interacción.");
    if(flight){
      if(p.role!=="monster" || now<this.readyAt || layout.some(o=>o.id===flight.id))return fail("Sabotaje no disponible.");
      this.disabled=flight.id;this.repairAt=now+SABOTAGE;this.readyAt=now+RECHARGE;
      return {ok:true,message:"Reja cerrada durante 12 s.",alarm:"Escalera bloqueada · "+flight.to+" · 12 s"};
    }
    if(!station || p.role!=="survivor" || this.done.includes(id))return fail("Acción no disponible.");
    let message=station.name,alarm:string|undefined,open:string|undefined;
    const has=(key:string)=>this.done.includes(key);
    if(sluiceWheels.some(w=>w.id===id)){
      if(!has("chains") || has("sluice"))return fail("Compuerta no disponible.");
      if(this.wheels.has(p.id) || [...this.wheels.values()].includes(id))return fail("Válvula ocupada.");
      this.wheels.set(p.id,id);
      return {ok:true,message:"Mantén pulsado y permanece junto a la válvula."};
    }
    const part=cargoParts.find(v=>v.id===id || v.mount===id);
    if(part){
      if(part.id===id){
        if("card" in part && !cards.includes(part.card))return fail("Falta la tarjeta "+colors[part.card]+".");
        if(id==="antenna-b" && !has("vault"))return fail("Abre el archivo de Psiquiatría.");
        this.carriers[id]=p.id;
        message=part.name+("card" in part?" · Llévala a la central de Contención −3.":" · Instálala en las bombas al este de Contención −3.");
      }else{
        const owner=this.carriers[part.id];
        if(owner!==p.id)return fail(owner?"Tiene que instalarla quien la lleva.":part.name+" · "+placeOf(stationAt(part,this)));
        delete this.carriers[part.id];
        message=part.name+" · Instalación completada.";
      }
    }else switch(id){
      case "records":case "analysis":{
        const slot=station.slot!;
        if(slot>=shift.notes.length)return fail("Este informe no forma parte del código.");
        shift.notes[slot]=String(10+Math.floor(Math.random()*90));
        message="Informe "+String.fromCharCode(65+slot)+" · "+shift.notes[slot]+" · Copiado al diario.";
        break;
      }
      case "vault":
        if(!cards.includes("purple"))return fail("Busca la tarjeta morada para abrir el archivo.");
        open=id;message="Archivo secreto abierto.";break;
      case "call":{
        const missing=radioRequirement(this.done,power,cards);
        if(missing)return fail(missing);
        if(!shift.notes.every(Boolean))return fail("Faltan informes para la frecuencia.");
        if(now<this.nextTry)return fail("Espera un momento.");
        this.nextTry=now+900;
        if(code!==generatorKey(shift.notes,!shift.reverse))return fail("Frecuencia incorrecta. Revisa el orden de los informes.");
        this.heliAt=now+FLIGHT;
        alarm=message="Señal recibida · Helicóptero en la azotea en 60 s.";
        break;
      }
      case "safe-a":case "safe-b":{
        const i=safeClues.findIndex(c=>c.id===id);
        this.safe[i]=String(Math.floor(10+Math.random()*90));
        message="Caja fuerte · "+(i?"B":"A")+" · "+this.safe[i]+" · Anotado en el diario.";
        break;
      }
      case "cutters":
        if(!this.safe.every(Boolean))return fail("Busca las dos mitades de la combinación. Revisa el diario.");
        if(now<this.safeTry)return fail("Espera un momento.");
        this.safeTry=now+900;
        if(code!==this.safe.join(""))return fail("Combinación incorrecta.");
        message="Caja abierta. Cizalla disponible para el equipo.";break;
      case "pump":
        if(!pumpParts.every(v=>has(v.mount)))return fail("Instala las dos válvulas junto al panel.");
        if(!power)return fail("Restaura la electricidad en el sótano.");
        this.drainAt=now+DRAIN_MS;
        message="Bombas apagadas · El drenaje tarda 40 s.";break;
      case "chains":
        if(!has("cutters") || !has("pump"))return fail(!has("cutters")?"Abre la caja fuerte para conseguir la cizalla.":"Apaga las bombas.");
        if(now<this.drainAt)return fail("Drenando · "+Math.ceil((this.drainAt-now)/1000)+" s");
        open=id;alarm=message="Alarma · Túnel abierto en Contención −3.";break;
      default:return fail("Usa el teclado de la salida.");
    }
    this.done.push(id);
    return {ok:true,message,alarm,open};
  }
}
