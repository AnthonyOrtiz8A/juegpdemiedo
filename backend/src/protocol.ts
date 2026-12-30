import {reactor,clearance,type CoreView} from "../../shared/expansion.js";
import {hasLineOfSight,type Point,type Obstacle} from "../../shared/map.js";

export class Protocol {
  digits:string[]=[];
  fuses=0;
  unlocked=false;
  operator="";
  name="";
  solo=false;
  end=0;
  drift=0;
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
      this.end=now+(this.solo?60000:90000);
      this.drift=now+14000;
      return "";
    }
    if(action==="balance" && this.operator===p.id && now>=this.drift-6000 && now<this.drift && now<this.end){
      this.drift=now+14000;
      return "";
    }
    return "Acción no disponible.";
  }
  outcome(now:number){
    if(!this.operator)return;
    if(this.drift<this.end && now>=this.drift)return "failed";
    if(now>=this.end)return this.solo || this.saved.size?"success":"vain";
  }
  resume(ms:number){
    if(this.operator){this.end+=ms;this.drift+=ms;}
    if(this.retry)this.retry+=ms;
  }
  view(now:number,hunter:boolean):CoreView|undefined{
    if(!this.digits.length && !this.fuses)return;
    return {digits:hunter?this.digits.map(()=>""):this.digits,fuses:this.fuses,unlocked:this.unlocked,
      operator:this.operator,name:this.name,solo:this.solo,remaining:Math.max(0,this.end-now),
      drift:Math.max(0,this.drift-now),saved:[...this.saved]};
  }
}
