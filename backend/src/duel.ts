import { BEATS, beatTime, DECIDE_MS, WINDOW, type Finisher, type DuelView } from "../../shared/duel.js";
import type { Difficulty } from "../../shared/map.js";

type Side={hits:number[];score:number;rtt:number};
const side=():Side=>({hits:Array(BEATS).fill(-1),score:0,rtt:0});
let serial=0;
export class Duel {
  readonly id=++serial;
  readonly human=side();
  readonly beast=side();
  escaped?:boolean;
  constructor(public start:number,readonly target:string,readonly monster:string,readonly doubled=false,readonly bonus=0,readonly finisher:Finisher=Math.random()<.5?'slam':'sweep'){
    this.beast.score=bonus;
  }
  participant(id:string){
    return id===this.target?this.human:id===this.monster?this.beast:undefined;
  }
  view(id:string,now:number):DuelView|undefined {
    const p=this.participant(id);
    if(!p)return;
    return {id:this.id,bonus:this.bonus||undefined,finisher:this.finisher,doubled:this.doubled || undefined,elapsed:now-this.start,hits:p.hits,mine:p.score,
      rival:(p===this.human?this.beast:this.human).score,escaped:this.escaped};
  }
  press(id:string,beat:number,now:number){
    const p=this.participant(id);
    if(!p || now-this.start>=DECIDE_MS || !Number.isInteger(beat) || beat<0 || beat>=BEATS ||
      p.hits[beat]!==-1)return;
    // El reloj visual empieza al recibir el estado. Se descuentan ambos trayectos de red.
    const offset=now-this.start-p.rtt-beatTime(beat);
    if(offset < -600 || offset>WINDOW)return;
    const error=Math.abs(offset);
    const base=error<=WINDOW ? 100-Math.round(error*80/WINDOW) : 0;
    const points=base*(this.doubled && p===this.human ? 2 : 1);
    p.hits[beat]=points;
    p.score+=points;
  }
  advance(now:number,difficulty?:Difficulty){
    if(difficulty){
      for(let i=0;i<BEATS;i++){
        if(this.beast.hits[i]!==-1 || now-this.start<beatTime(i)+180)continue;
        const spread={calm:490,normal:310,nightmare:170}[difficulty];
        const error=Math.round((Math.random()*2-1)*spread);
        this.press(this.monster,i,this.start+beatTime(i)+error);
        if(this.beast.hits[i]===-1)this.beast.hits[i]=0;
      }
    }
    if(now-this.start>=DECIDE_MS && this.escaped===undefined)
      this.escaped=this.human.score>0 && this.human.score>=this.beast.score;
  }
}
