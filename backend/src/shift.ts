import { BOT_BLACKOUT_DELAY, EXIT_DELAY, HAZARDS, drawersFor, TIPPABLE, generatorKey, type DrawerItem, type ShiftView } from "../../shared/map.js";

export const JAM_FLICKER_MS=5000, JAM_PULSES=5;
export const JAM_DURATION=JAM_FLICKER_MS+10500;
export function jamPhase(remaining:number){
  if(remaining<=0)return "normal";
  const elapsed=JAM_DURATION-remaining;
  if(elapsed>=JAM_FLICKER_MS)return "off";
  // Se empieza y termina con luz antes del corte continuo.
  const index=Math.floor(elapsed*(2*JAM_PULSES+1)/JAM_FLICKER_MS);
  return index%2===0?"lit":"dark";
}

export class Shift {
  searched:string[]=[];
  scratches:string[]=[];
  radio=false;
  notes:string[];
  constructor(count=2){this.notes=Array(count).fill("");}
  reverse=Math.random()<.5;
  private readonly files=[Math.floor(Math.random()*2),2+Math.floor(Math.random()*2)];
  exitAt=0;
  botBlackoutAt=0;

  quietUntil=0;
  hushReady=0;
  trickReady=0;
  tipUntil=TIPPABLE.map(()=>0);
  blackoutUntil=0;
  outageUntil=0;
  darkX=0;
  darkZ=0;
  nextEvent=Date.now()+19000;
  lastEvent=-1;
  nextTry=0;
  slowedUntil=0;

  search(index:number):DrawerItem|null {
    const drawer=drawersFor(true)[index];
    if(!drawer || this.searched.includes(drawer.id))return null;
    this.searched.push(drawer.id);
    const slot=this.files.indexOf(index);
    if(slot>=0)return slot===0?"report-a":"report-b";
    if(index<4)return null;
    if(drawer.id==="radio")return "radio";
    return Math.random()<.5?"medkit":"flare";
  }

  collectReport(kind:"report-a"|"report-b"){
    const slot=kind==="report-a"?0:1;
    this.notes[slot] ||= String(Math.floor(Math.random()*90)+10);
    return this.notes[slot];
  }

  startExit(input:unknown,now:number) {
    if (this.exitAt || this.nextTry>now || !this.notes.every(Boolean)) return false;
    this.nextTry=now+900;
    if (input!==generatorKey(this.notes,this.reverse)) return false;
    this.exitAt=now+EXIT_DELAY;
    this.blackoutUntil=this.quietUntil=0;
    return true;
  }

  illuminate(beam:boolean,now:number) {
    // Solo el bot espera antes de usar su apagón. El bloqueo sigue al haz.
    if (!beam) this.botBlackoutAt=0;
    else if (!this.botBlackoutAt) this.botBlackoutAt=now+BOT_BLACKOUT_DELAY;
    return beam;
  }

  blackout(x:number,z:number,now:number) {
    this.darkX=x;
    this.darkZ=z;
    this.blackoutUntil=now+JAM_DURATION;
  }

  incident(now:number) {
    if(this.exitAt || now<this.nextEvent) return;
    this.nextEvent=now+17000+Math.random()*20000;
    this.lastEvent=(this.lastEvent+1+Math.floor(Math.random()*(HAZARDS.length-(this.lastEvent<0?0:1))))%HAZARDS.length;
    return HAZARDS[this.lastEvent];
  }

  resume(elapsed:number) {
    for(const k of ["exitAt","botBlackoutAt","quietUntil","hushReady","trickReady","blackoutUntil","outageUntil","nextEvent","nextTry","slowedUntil"] as const)
      if(this[k]) this[k]+=elapsed;
    this.tipUntil=this.tipUntil.map(t=>t?t+elapsed:0);
  }

  tipped(now:number){return this.tipUntil.flatMap((t,i)=>t>now?[i]:[])}

  view(now:number,hunter:boolean):ShiftView {
    const left=(t:number)=>Math.max(0,t-now);
    return {
      searched:this.searched,radio:this.radio,notes:hunter?this.notes.map(()=>""):this.notes,reverse:this.reverse,
      exitIn:this.exitAt?left(this.exitAt):-1,
      quiet:hunter?left(this.quietUntil):0,hushCooldown:left(this.hushReady),trickCooldown:left(this.trickReady),
      outage:left(this.outageUntil)||undefined,blackout:left(this.blackoutUntil),darkX:this.darkX,darkZ:this.darkZ,
      tipped:this.tipped(now),scratches:this.scratches,
      slowed:this.slowedUntil>now,holding:false,winded:false,chase:false,covered:false
    };
  }
}
