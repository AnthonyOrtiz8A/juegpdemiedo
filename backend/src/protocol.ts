import {CORE_DURATION,CORE_GRACE,CORE_WINDOW,CORE_GATE_X,ROOF,BIO,BIO_Z,reactor,clearance,type CoreView} from "../../shared/expansion.js";
import {hasLineOfSight,type Point,type Obstacle} from "../../shared/map.js";

import type { Evacuee } from "../../shared/book.js";

export class Protocol {
  evacuees:Evacuee[]=[];
  digits:string[]=[];
  fuses=0;
  unlocked=false;
  operator="";
  name="";
  solo=false;
  end=0;
  drift=0;
  sealAt=0;
  sealed=false;
  failures=0;
  round=0;
  required=0;
  hits=0;
  private taps=new Map<string,number>();
  private spawns=0;
  respawn(){
    return this.spawns++%2===0?{x:ROOF,z:0}:{x:BIO,z:BIO_Z-16};
  }

  private nextRound(now:number){
    this.round++;
    this.hits=0;
    this.taps.clear();
    this.required=2+Math.floor(Math.random()*3);
    this.drift=now+CORE_WINDOW+(this.round===1?0:3000+Math.floor(Math.random()*2000));
  }
  saved=new Set<string>();
  retry=0;

  collect(kind:"black"|"fuse"){
    if(kind==="black")this.digits.push(String(Math.floor(Math.random()*90)+10));
    else this.fuses++;
  }
  authorize(code:string,power:boolean,now:number){
    if(this.unlocked || now<this.retry)return "Terminal bloqueado.";
    if(this.digits.length!==3 || this.fuses!==2 || !power)return "Faltan tarjetas, fusibles o electricidad.";
    this.retry=now+1000;
    if(code!==this.digits.join(""))return "Código incorrecto.";
    this.unlocked=true;
    return "";
  }
  near(p:Point,station:Point,layout:Obstacle[]){
    return Math.hypot(p.x-station.x,p.z-station.z)<=2.4 && hasLineOfSight(p.x,p.z,station.x,station.z,undefined,layout);
  }
  act(action:string,code:string,p:Point & {id:string;name:string},power:boolean,layout:Obstacle[],living:number,now:number){
    if(action==="clearance" && this.near(p,clearance,layout))return this.authorize(code,power,now);
    if(action==="accept" && this.near(p,reactor,layout) && this.unlocked && power && !this.operator){
      this.operator=p.id;
      this.name=p.name;
      this.solo=living===1;
      this.end=now+CORE_DURATION;
      this.sealAt=now+CORE_GRACE;
      this.nextRound(this.sealAt);
      return "";
    }
    if(action==="balance" && this.operator && this.sealed && p.x<CORE_GATE_X &&
       now>=this.drift-CORE_WINDOW && now<this.drift && this.drift<=this.end &&
       code===String(this.round) && now>=(this.taps.get(p.id)??0)){
      this.taps.set(p.id,now+650);
      if(++this.hits>=this.required)this.nextRound(now);
      return "";
    }
    return "Acción no disponible.";
  }
  outcome(now:number){
    if(!this.operator)return;
    while(this.failures<2 && this.drift<=this.end && now>=this.drift){
      this.failures++;
      this.nextRound(this.drift);
    }
    if(this.failures>=2)return "overload";
    if(now>=this.end)return this.solo || this.saved.size?"success":"vain";
  }
  resume(ms:number){
    if(this.operator){
      this.end+=ms;this.drift+=ms;this.sealAt+=ms;
      for(const [id,until] of this.taps)this.taps.set(id,until+ms);
    }
    if(this.retry)this.retry+=ms;
  }
  view(now:number,hunter:boolean):CoreView|undefined{
    if(!this.digits.length && !this.fuses)return;
    return {digits:hunter?this.digits.map(()=>""):this.digits,fuses:this.fuses,unlocked:this.unlocked,
      operator:this.operator,name:this.name,solo:this.solo,remaining:Math.max(0,this.end-now),
      sealIn:Math.max(0,this.sealAt-now),failures:this.failures,round:this.round,required:this.required,hits:this.hits,
      drift:Math.max(0,this.drift-now),saved:[...this.saved]};
  }
}
