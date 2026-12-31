import { beatTime, BEATS, DECIDE_MS, FINISH_MS, PERIOD, WINDOW, type DuelView } from "../../shared/duel";
import { shell, isTouch } from "./dom";
import { state } from "./state";
import { socket } from "./network";
import { playEffect } from "./audio";
import type { HospitalScene } from "./scene";
import "./duel.css";

const panel=document.createElement("section");
panel.id="duel";
panel.hidden=true;
panel.innerHTML=`
  <header><span>TÚ <b>0</b></span><strong></strong><span><b>0</b> RIVAL</span></header>
  <div class="duel-beats">${"<i></i>".repeat(BEATS)}</div>
  <div class="duel-track"><output></output><div><i></i></div><small>PULSA AL CRUZAR EL CENTRO</small></div>`;
shell.append(panel);
const steps=Array.from(panel.querySelectorAll(".duel-beats i"));
const [mine,rival]=panel.querySelectorAll("b");
const title=panel.querySelector("strong")!;
const output=panel.querySelector("output")!;
const needle=panel.querySelector<HTMLElement>(".duel-track i")!;
const help=panel.querySelector("small")!;
let start=0,pressed=-1,paused=false,finished=false;
const beatAt=(ms:number)=>Math.max(0,Math.floor((ms-beatTime(0)+PERIOD/2)/PERIOD));
export function pressBeat(){
  const d=state.room?.duel;
  if(!d || state.paused || paused || finished)return;
  const ms=performance.now()-start,beat=beatAt(ms);
  if(beat>=BEATS || pressed===beat || d.hits[beat]>=0 || Math.abs(ms-beatTime(beat))>PERIOD/2)return;
  pressed=beat;
  socket.emit("duel:press",d.id,beat);
  playEffect("signal");
}
// Con el puntero bloqueado, el clic llega al canvas aunque el panel lo cubra.
window.addEventListener("pointerdown",e=>{
  if(!state.room?.duel || state.paused || paused || e.button!==0 || !e.isPrimary)return;
  e.preventDefault();
  e.stopImmediatePropagation();
  pressBeat();
},true);
window.addEventListener("keydown",e=>{
  if(!state.room?.duel || state.paused || e.code==="Escape")return;
  e.stopImmediatePropagation();
  if(e.ctrlKey || e.altKey || e.metaKey)return;
  e.preventDefault();
},true);
export function initDuel(){
  socket.on("duel:sync",(ack:()=>void)=>ack());
}

export function syncDuel(d:DuelView|undefined,fresh:boolean,freeze=false){
  if(!d){
    if(!panel.hidden){
      panel.hidden=true;shell.classList.remove("in-duel");
    }
    return;
  }
  if(fresh || panel.hidden){
    start=performance.now()-d.elapsed;
    finished=false;pressed=-1;
    panel.classList.toggle("preview",!!state.room?.review);
    panel.hidden=false;
    shell.classList.add("in-duel");
    title.textContent=state.me?.role==="monster"?"ATRAPA AL HUMANO":"EMPUJA AL MONSTRUO";
    if(d.bonus)title.textContent+=" · CELADOR +"+d.bonus;
    if(d.doubled) title.textContent+=" · HUMANO ×2";
    help.textContent=(shell.classList.contains("pad-active")?"A / ✕":isTouch?"TOCA LA PANTALLA":"CLIC IZQUIERDO")+" AL CRUZAR EL CENTRO";
  }
  if(paused || freeze || Math.abs(performance.now()-start-d.elapsed)>400)
    start=performance.now()-d.elapsed;
  paused=freeze;
  mine.textContent=String(d.mine);
  rival.textContent=String(d.rival);
  if(d.escaped!==undefined && !finished){
    finished=true;
    title.textContent=d.escaped?"EL HUMANO SE LIBERÓ":"EL CELADOR GANÓ";
    if(d.escaped)playEffect("shove");
  }
}
export function renderDuel(game:HospitalScene,d:DuelView,now:number,dt:number){
  const ms=Math.min(DECIDE_MS+FINISH_MS,Math.max(0,now-start));
  const beat=beatAt(ms), delta=ms-beatTime(beat);
  const active=beat<BEATS && !finished;
  const hit=d.hits[beat];
  const ready=active && Math.abs(delta)<=WINDOW;
  steps.forEach((step,i)=>{
    const points=d.hits[i];
    const label=points>0?"good":points===0 || ms>beatTime(i)+WINDOW?"miss":i===beat?"current":"";
    if(step.className!==label)step.className=label;
  });
  output.style.color=hit>0 || ready && hit<0?"var(--mint)":hit===0?"var(--blood)":"";
  needle.style.left=Math.max(0,Math.min(100,50+100*delta/PERIOD))+"%";
  const text=!active?"":hit>0?"+"+hit:hit===0 || delta>WINDOW?"FALLO":
    pressed===beat?"…":ready?"¡AHORA!":"PREPÁRATE";
  if(output.textContent!==text)output.textContent=text;
  panel.classList.toggle("decided",!active);
  game.renderDuel(ms,d.escaped,dt,d.finisher);
}
