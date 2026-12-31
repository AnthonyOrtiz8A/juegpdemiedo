import { AED_MAX_FAILURES, AED_STROKES, type AedView } from "../../shared/map.js";

// Un solo equipo para toda la sala. Cambiar de operador no restablece la carga.
export class Defibrillator {
  owner="";
  private expires=0;
  private lastStroke=0;
  private direction=0;
  private strokes=AED_STROKES;
  private failures=new Map<string,number>();
  private lastPatient="";

  release(){this.owner="";}
  expired(now:number){return now>=this.expires;}
  take(id:string,now:number){
    if(this.owner && this.owner!==id && !this.expired(now))return false;
    this.owner=id;
    this.expires=now+20000;
    return true;
  }
  rub(id:string,dir:number,now:number){
    if(this.owner!==id || this.expired(now) || this.strokes>=AED_STROKES ||
       (dir!==1 && dir!==-1) || dir===this.direction || now-this.lastStroke<80)return false;
    this.direction=dir;
    this.lastStroke=now;
    this.strokes++;
    this.expires=now+20000;
    return true;
  }
  shock(id:string,patient:string,now:number,random=Math.random){
    if(this.owner!==id || this.expired(now) || this.strokes<AED_STROKES)return "blocked";
    const misses=this.failures.get(patient)??0;
    if(misses<AED_MAX_FAILURES && random()<.5){
      this.failures.set(patient,misses+1);
      this.lastPatient=patient;
      this.strokes=this.direction=0;
      this.lastStroke=now;
      this.expires=now+20000;
      return "failed";
    }
    this.failures.delete(patient);
    this.lastPatient="";
    this.release();
    return "revived";
  }
  view(id:string):AedView|undefined {
    if(!this.owner)return;
    return {mine:id===this.owner,strokes:this.strokes,direction:this.direction,failures:this.failures.get(this.lastPatient)??0};
  }
}
