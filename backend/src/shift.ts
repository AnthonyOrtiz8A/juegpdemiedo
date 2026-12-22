import { RECOVERY_MS, SHOCK_MS, EXIT_DELAY, HAZARDS, DRAWERS, TIPPABLE, generatorKey, type ShiftView } from "../../shared/map.js";

export class Shift {
  searched:string[]=[];
  scratches:string[]=[];
  radio=false;
  notes=["",""];
  reverse=Math.random()<.5;
  private readonly files=[Math.floor(Math.random()*2),2+Math.floor(Math.random()*2)];
  exitAt=0;
  beamUntil=0;
  immuneUntil=0;
  quietUntil=0;
  hushReady=0;
  trickReady=0;
  tipUntil=TIPPABLE.map(()=>0);
  blackoutUntil=0;
  darkX=0;
  darkZ=0;
  nextEvent=Date.now()+19000;
  lastEvent=-1;
  nextTry=0;
  slowedUntil=0;

  search(index:number) {
    this.searched.push(DRAWERS[index].id);
    const slot=this.files.indexOf(index);
    if(slot>=0) {
      this.notes[slot]=String(Math.floor(Math.random()*90)+10);
      return "Informe "+(slot?"B":"A")+" · "+this.notes[slot]+" · Copiado al diario del equipo.";
    }
    if(index<4) return "Carpeta vacía. Busca en el otro cajón de esta sala.";
    if(DRAWERS[index].id==="radio"){
      this.radio=true;
      return "Radios de guardia para el equipo. Usa la voz a distancia.";
    }
    return "";
  }

  startExit(input:unknown,now:number) {
    if (this.exitAt || this.nextTry>now || !this.notes.every(Boolean)) return false;
    this.nextTry=now+900;
    if (input!==generatorKey(this.notes,this.reverse)) return false;
    this.exitAt=now+EXIT_DELAY;
    this.blackoutUntil=this.quietUntil=0;
    return true;
  }

  illuminate(beam:boolean,now:number,rage:boolean) {
    if(beam && now>=this.immuneUntil) {
      this.beamUntil=now+(rage?800:SHOCK_MS);
      this.immuneUntil=this.beamUntil+RECOVERY_MS;
    }

    return this.beamUntil>now;
  }

  blackout(x:number,z:number,now:number) {
    this.darkX=x;
    this.darkZ=z;
    this.blackoutUntil=now+8500;
  }

  incident(now:number) {
    if(this.exitAt || now<this.nextEvent) return;
    this.nextEvent=now+17000+Math.random()*20000;
    this.lastEvent=(this.lastEvent+1+Math.floor(Math.random()*(HAZARDS.length-(this.lastEvent<0?0:1))))%HAZARDS.length;
    return HAZARDS[this.lastEvent];
  }

  resume(elapsed:number) {
    for(const k of ["exitAt","beamUntil","immuneUntil","quietUntil","hushReady","trickReady","blackoutUntil","nextEvent","nextTry","slowedUntil"] as const)
      if(this[k]) this[k]+=elapsed;
    this.tipUntil=this.tipUntil.map(t=>t?t+elapsed:0);
  }

  tipped(now:number){return this.tipUntil.flatMap((t,i)=>t>now?[i]:[])}

  view(now:number,hunter:boolean):ShiftView {
    const left=(t:number)=>Math.max(0,t-now);
    return {
      searched:this.searched,radio:this.radio,notes:hunter?["",""]:this.notes,reverse:this.reverse,
      exitIn:this.exitAt?left(this.exitAt):-1,immune:this.beamUntil>now?0:left(this.immuneUntil),
      quiet:hunter?left(this.quietUntil):0,hushCooldown:left(this.hushReady),trickCooldown:left(this.trickReady),
      blackout:left(this.blackoutUntil),darkX:this.darkX,darkZ:this.darkZ,
      tipped:this.tipped(now),scratches:this.scratches,
      slowed:this.slowedUntil>now,holding:false,winded:false,chase:false,covered:false
    };
  }
}
