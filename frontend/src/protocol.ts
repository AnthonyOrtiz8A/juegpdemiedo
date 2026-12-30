import {pad} from "./padAxes";
import {CORE_GATE_X, CORE_WINDOW, type CoreView} from "../../shared/expansion";
import {powered,placeOf} from "../../shared/map";
import { $,canvas,isTouch } from "./dom";
import {state,playing} from "./state";
import {socket} from "./network";
import {playEffect} from "./audio";
import {options} from "./preferences";
import {bindAction,releasePointerLock,resetInput} from "./input";
import "./protocol.css";

const warning="Cuando activen el protocolo, tendrán diez segundos para cruzar la reja. Quien se quede dentro tendrá que estabilizar el núcleo. Al segundo fallo, todo el edificio explotará.";
const dialog=()=>$<HTMLDialogElement>("#protocol");
const picker=()=>$<HTMLSelectElement>("#route-choice");
let lastTick=-1,nextTap=0,lastRound=0;
export function initProtocol(){
  $("#app").insertAdjacentHTML("beforeend",`<dialog id="protocol"><small>CONTENCIÓN / 04</small>
    <h2></h2><p id="transcript"></p><p id="terms"></p>
    <form><label>Código de autorización<input inputmode="numeric" required pattern="[0-9]{6}" maxlength="6" autocomplete="off" placeholder="•• •• ••"></label>
    <output></output><div><button type="button">Cancelar</button><button type="submit"></button></div></form></dialog>`);
  $("#game-hud").insertAdjacentHTML("beforeend",'<button hidden id="balance"></button><div hidden id="red-alert"></div>');
  const menu=dialog();
  menu.onkeydown=e=>e.stopPropagation();
  menu.querySelector("button")!.onclick=()=>menu.close();
  menu.onclose=()=>{
    if(!isTouch && playing() && !state.me?.caught)void canvas.requestPointerLock?.()?.catch(()=>{});
  };
  menu.querySelector("form")!.onsubmit=e=>{
    e.preventDefault();
    const input=menu.querySelector("input")!;
    const submit=menu.querySelector<HTMLButtonElement>('[type=submit]')!;
    submit.disabled=true;
    socket.emit("action:shift",{kind:input.disabled?"accept":"clearance",target:input.value},(r:{ok:boolean;message?:string})=>{
      submit.disabled=false;
      if(r.ok){menu.close();if(!input.disabled)playEffect("signal");}
      else {menu.querySelector("output")!.textContent=r.message??"Sin acceso";input.select();}
    });
  };
  const balance=()=>{
    const c=state.room?.extra?.core;
    if(!playing() || !c || $("#balance").hidden || $<HTMLButtonElement>("#balance").disabled || document.querySelector("dialog[open]"))return;
    nextTap=performance.now()+700;
    socket.emit("action:shift",{kind:"balance",target:String(c.round)},(r:{ok:boolean})=>{if(r.ok)playEffect("signal");});
  };
  bindAction($("#balance"),balance);
  window.addEventListener("keydown",e=>{if(!e.repeat && e.code==="KeyP")balance();});
  picker().querySelector<HTMLOptionElement>('[value="core"]')!.hidden=true;
}
export function openProtocol(accept:boolean){
  const c=state.room?.extra?.core;
  if(!c || c.operator || !c.digits.length)return;
  const menu=dialog(),input=menu.querySelector("input")!;
  menu.dataset.mode=accept?"accept":"clearance";
  menu.querySelector("h2")!.textContent=accept?"Protocolo de autodestrucción":"Acceso al núcleo";
  $("#transcript").textContent=accept?warning:"Tarjetas en orden de recogida · "+c.digits.join("  ");
  $("#terms").textContent=accept?
    "Tienes 60 s en total. Durante los primeros 10 s todos pueden salir, incluso tú. Si te quedas, completa las pulsaciones de cada ronda solo o en equipo. Puedes fallar una ronda. Si fallan dos, solo se salvan los que ya llegaron a Urgencias.":
    "Introduce las seis cifras para abrir la escalera al oeste de Contención −3.";
  input.disabled=accept;
  input.parentElement!.hidden=accept;
  input.value="";
  menu.querySelector("output")!.textContent="";
  const submit=menu.querySelector<HTMLButtonElement>('[type=submit]')!;
  submit.disabled=false;
  submit.textContent=accept?"Activar protocolo":"Desbloquear";
  releasePointerLock();resetInput();menu.showModal();
  if(accept)menu.querySelector("button")!.focus();
  else input.focus();
}
export function coreHint(c:CoreView){
  const room=state.room!;
  if(c.operator){
    if(c.saved.includes(state.me?.id??""))return "A salvo en Urgencias";
    if(state.pos.x>=CORE_GATE_X)return "Evacúa por Urgencias · piso 0"+(c.failures?" · ¡Última oportunidad!":"");
    if(c.sealIn>0)return "Cruza la reja para huir o quédate para estabilizar";
    return "Completen juntos las pulsaciones · Fallos "+c.failures+"/2";
  }
  for(const kind of ["black","fuse","red"]){
    const item=room.pickups.find(p=>p.kind===kind);
    if(item)return (kind==="black"?"Tarjeta negra":kind==="red"?"Tarjeta roja":"Fusible")+" · "+placeOf(item);
  }
  if(!powered(room.panel))return "Repara el generador · Sótano";
  return c.unlocked?"Baja al núcleo · Oeste de Contención −3":"Autoriza el acceso · Laboratorio −2";
}
export function syncProtocol(){
  const room=state.room,me=state.me;
  const c=room?.extra?.core;
  const live=room?.phase==="playing";
  const discovered=live && !!c?.digits.length && me?.role==="survivor";
  const option=picker().querySelector<HTMLOptionElement>('[value="core"]')!;
  if(option.hidden===discovered)option.hidden=!discovered;
  if(!discovered && picker().value==="core")picker().value="main";
  const active=!!c?.operator && live;
  if(picker().disabled!==active)picker().disabled=active;
  if(dialog().open && (!playing() || me?.caught || active || (c?.unlocked && dialog().dataset.mode==="clearance")))dialog().close();
  const alert=$("#red-alert"),btn=$<HTMLButtonElement>("#balance");
  if(alert.hidden===active)alert.hidden=!active;
  const inside=active && me?.role==="survivor" && !me.caught && state.pos.x<CORE_GATE_X;
  btn.hidden=!inside || !playing() || !c || c.sealIn>0 || c.drift>c.remaining || state.tabletOpen;
  if(!live){lastTick=-1;nextTap=lastRound=0;return;}
  if(!active || !c)return;
  if(discovered && picker().value!=="core")picker().value="core";
  const sec=Math.ceil(c.remaining/1000);
  if(lastTick!==sec){
    lastTick=sec;
    if(sec>0 && sec%9===0 && !state.paused)playEffect("alarm");
    if([31,16,6].includes(sec))playEffect("gateBreak");
  }
  alert.classList.toggle("flashing",options.flicker);
  if(btn.hidden)return;
  const ready=c.drift<=CORE_WINDOW;
  if(lastRound!==c.round){
    lastRound=c.round;nextTap=0;
  }
  const remaining=Math.ceil((ready?c.drift:c.drift-CORE_WINDOW)/1000);
  const prompt=pad.active?(pad.playStation?"✕":"A"):isTouch?"TOCA":"P";
  btn.disabled=!ready || performance.now()<nextTap || !!me?.carrying || !!me?.carriedBy || !!me?.activity;
  const label=ready?prompt+" · Estabilizar "+c.hits+"/"+c.required+" · "+remaining+" s":"Siguiente ronda en "+remaining+" s";
  if(btn.textContent!==label)btn.textContent=label;
  btn.style.setProperty("--time",Math.min(100,c.drift*100/CORE_WINDOW)+"%");
  btn.classList.toggle("urgent",c.failures>0);
}
