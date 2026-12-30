import {type CoreView} from "../../shared/expansion";
import {powered,placeOf} from "../../shared/map";
import { $,canvas,isTouch } from "./dom";
import {state,playing} from "./state";
import {socket} from "./network";
import {playEffect} from "./audio";
import {options} from "./preferences";
import {bindAction,releasePointerLock,resetInput} from "./input";
import "./protocol.css";

const warning="Si llegaste hasta aquí, todavía hay una oportunidad de detenerlo. El protocolo de contención puede destruir todo el complejo… pero alguien tendrá que activarlo manualmente desde dentro. Una vez iniciado, las puertas se sellarán. Lo siento…";
const thanks="No sé quién eres… pero gracias a ti, nadie más tendrá que pasar por esto.";
let voice:SpeechSynthesisUtterance|undefined;
export function narrate(line:string){
  if(!("speechSynthesis" in window) || !options.volume)return;
  if(voice)speechSynthesis.cancel();
  voice=new SpeechSynthesisUtterance(line);
  const spanish=speechSynthesis.getVoices().filter(v=>v.lang.startsWith("es"));
  voice.voice=spanish.find(v=>/Paulina|Sabina|Mónica|Elena|Helena|Lucía|Dalia|Laura|Isabel/i.test(v.name))??spanish[0]??null;
  voice.lang=voice.voice?.lang??"es-MX";
  voice.volume=options.volume;
  voice.rate=.94;
  speechSynthesis.speak(voice);
}
const dialog=()=>$<HTMLDialogElement>("#protocol");
const picker=()=>$<HTMLSelectElement>("#route-choice");
let entered=false,lastTick=-1;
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
    if(voice && !state.room?.extra?.core?.operator)speechSynthesis.cancel();
    if(!isTouch && playing() && !state.me?.caught)void canvas.requestPointerLock?.()?.catch(()=>{});
  };
  menu.querySelector("form")!.onsubmit=e=>{
    e.preventDefault();
    const input=menu.querySelector("input")!;
    const submit=menu.querySelector<HTMLButtonElement>('[type=submit]')!;
    submit.disabled=true;
    socket.emit("action:shift",{kind:input.disabled?"accept":"clearance",target:input.value},(r:{ok:boolean;message?:string})=>{
      submit.disabled=false;
      if(r.ok){menu.close();playEffect("signal");}
      else {menu.querySelector("output")!.textContent=r.message??"Sin acceso";input.select();}
    });
  };
  const balance=()=>{
    if(!playing() || $("#balance").hidden || document.querySelector("dialog[open]"))return;
    socket.emit("action:shift",{kind:"balance",target:""},(r:{ok:boolean})=>{if(r.ok)playEffect("signal");});
  };
  bindAction($("#balance"),balance);
  window.addEventListener("keydown",e=>{if(!e.repeat && e.code==="KeyP")balance();});
  picker().querySelector<HTMLOptionElement>('[value="core"]')!.hidden=true;
}
export function openProtocol(accept:boolean){
  const c=state.room?.extra?.core;
  if(!c || c.operator || !c.digits.length)return;
  const menu=dialog(),input=menu.querySelector("input")!;
  const solo=state.room!.players.filter(p=>p.role==="survivor" && !p.caught).length===1;
  menu.dataset.mode=accept?"accept":"clearance";
  menu.querySelector("h2")!.textContent=accept?"Protocolo de autodestrucción":"Acceso al núcleo";
  $("#transcript").textContent=accept?warning:"Tarjetas en orden de recogida · "+c.digits.join("  ");
  $("#terms").textContent=accept?
    "Tu sacrificio es irreversible. No podrás salir del núcleo. Si te atrapan o pierdes la estabilidad, el protocolo fallará. "+
    (solo?"Resiste 60 s y estabiliza el núcleo cuando se indique.":"Mantén el núcleo estable durante 90 s. Al menos un compañero debe llegar a Urgencias."):
    "Introduce las seis cifras para abrir la escalera al oeste de Contención −3.";
  input.disabled=accept;
  input.parentElement!.hidden=accept;
  input.value="";
  menu.querySelector("output")!.textContent="";
  const submit=menu.querySelector<HTMLButtonElement>('[type=submit]')!;
  submit.disabled=false;
  submit.textContent=accept?"Aceptar sacrificio":"Desbloquear";
  releasePointerLock();resetInput();menu.showModal();
  if(accept){menu.querySelector("button")!.focus();narrate(warning);}
  else input.focus();
}
export function coreHint(c:CoreView){
  const room=state.room!;
  if(c.operator)return c.operator===state.me?.id?"Resiste en el núcleo · estabiliza al recibir la señal":"Evacúa por Urgencias · salida norte";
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
  if(!active || me?.id!==c?.operator || !playing() || !c || c.drift>=c.remaining)btn.hidden=true;
  if(!live){entered=false;lastTick=-1;return;}
  if(!active || !c)return;
  if(!entered){
    entered=true;
    if(discovered)picker().value="core";
    if(voice)speechSynthesis.cancel();
  }
  const sec=Math.ceil(c.remaining/1000);
  if(lastTick!==sec){
    lastTick=sec;
    if(sec>0 && sec%9===0 && !state.paused)playEffect("alarm");
    if([31,16,6].includes(sec))playEffect("gateBreak");
    if(sec===8 && c.solo && me?.id===c.operator)narrate(thanks);
  }
  alert.classList.toggle("flashing",options.flicker);
  if(me?.id!==c.operator || !playing() || c.drift>=c.remaining)return;
  if(btn.hidden)btn.hidden=false;
  const drift=Math.ceil(c.drift/1000);
  if(btn.disabled!==(c.drift>6000))btn.disabled=c.drift>6000;
  const label=(btn.disabled?"Estable · ajuste en "+(drift-6):"Estabilizar"+(isTouch?"":" [P]")+" · "+drift)+" s";
  if(btn.textContent!==label)btn.textContent=label;
}
