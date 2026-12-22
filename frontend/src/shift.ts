import { DOORS, distanceToBoxCenter } from "../../shared/map";
import { $, canvas,isTouch } from "./dom";
import { state,playing } from "./state";
import { socket, net } from "./network";
import { showToast,setText } from "./hud";
import { releasePointerLock,resetInput } from "./input";
import { getScene } from "./runtime";
import { playEffect,spatialSound,tension } from "./audio";
import { talk,initVoice,micReady,disconnectVoice } from "./voice";
import "./shift.css";

const tools=[
  ["J","Diario","book-open"],["V","Hablar","mic"],["B","Atrás","eye"],["L","Cerrar","door-closed"],
  ["N","Aire","wind"],["X","Acecho","footprints"],["K","Engaño","hand"],["Z","Izq.","chevrons-left"],["U","Der.","chevrons-right"]
];
const held=new Set<string>();
let input="",generator=false;
const journal=()=> $<HTMLDialogElement>("#journal");
const tool=(k:string)=> $<HTMLButtonElement>("#tool-"+k);
const door=()=>DOORS.find(d=>!state.room?.closed.includes(d.id) && distanceToBoxCenter(d,state.pos.x,state.pos.z)<=2.05);
export const behind=()=>held.has("B") && !state.me?.hidden;
export const peek=()=>Number(held.has("U"))-Number(held.has("Z"));

export function shiftAction(kind:string,target=""){
  socket.emit("action:shift",{kind,target},(r:{ok:boolean;message?:string})=>{
    if(kind==="generator" && !r.ok){
      input="";setText($("#digits"),"ERROR");playEffect("jam");return;
    }
    if(r.ok && state.me){
      if(kind==="search" || kind==="tip")getScene().reach(state.me.id,true,"switch");
      if(kind==="generator")journal().close();
    }
    if(r.message)showToast(r.message,2400);
  });
}
function digit(k:string){
  if(k==="OK"){
    if(input.length===4)shiftAction("generator",input);
    return;
  }
  if(k==="←")input=input.slice(0,-1);
  else if(input.length<4 && /^\d$/.test(k))input+=k;
  setText($("#digits"),input.padEnd(4,"–"));playEffect("signal");
}
function refresh(){
  const room=state.room!;
  const s=room.shift,beast=state.me?.role==="monster";
  setText($("#report-a"),s.notes[0]||"— —");
  setText($("#report-b"),s.notes[1]||"— —");
  setText($("#relay-order"),s.reverse?"B  →  A":"A  →  B");
  setText($("#journal-title"),generator?"Generador 03":beast?"El celador":"Diario de guardia");
  $("#reports").hidden=beast;
  $("#keypad").hidden=!generator || !s.notes.every(Boolean);
  $("#journal-guide").hidden=generator && s.notes.every(Boolean);
  setText($("#journal-guide"),beast?
    "Escucha los ruidos. Usa Acecho para callar tus crujidos durante 6 s. Engaño golpea puertas cerradas o imita pasos. Apagón corta el haz de luz. La alarma desbloquea Furia.":
    "Registra los cajones iluminados de Archivo y Laboratorio. Lleva la palanca, el cable y tres switches al sótano por Mantenimiento o Morgue. Activa el generador y reúne al equipo en la salida de Urgencias.");
  $("#voice-guide").hidden=generator || !!room.practice;
  $("#travel").hidden=generator || beast;
  setText($("#radio-info"),s.radio && !beast?"Radio conectada · Habla también con aliados lejanos.":"Busca las radios en Recepción.");
}
export function showJournal(panel=false){
  if(!playing() || state.me?.activity || state.tabletOpen || journal().open || state.me?.caught)return;
  generator=panel;input="";setText($("#digits"),"––––");
  releasePointerLock();resetInput();releaseAll();
  refresh();journal().showModal();
}
function press(key:string){
  if(!playing() || state.me?.caught || state.tabletOpen || tool(key).hidden || tool(key).disabled || journal().open)return;
  if(key==="J")return showJournal();
  if(key==="X" || key==="K")return shiftAction(key==="X"?"silent":"decoy");
  if(key==="L"){const d=door();if(d)net.door(d.id);return;}
  if (key==="V"){
    if(!micReady())return showJournal();
    talk(true);
  }
  if(key==="N")socket.emit("action:breath",true);
  held.add(key);
}
function release(key:string){
  if(!held.delete(key))return;
  if(key==="N")socket.emit("action:breath",false);
  if(key==="V")talk(false);
}
function releaseAll(){for(const k of held)release(k)}
let lastUpdate=0;
export function syncShift(){
  const room=state.room,me=state.me;
  if(!room || !playing() || !me || me.caught || state.tabletOpen){
    releaseAll();journal().close();
    if(!room || room.phase!=="playing" || me?.caught){if(micReady() || $<HTMLButtonElement>("#enable-voice").disabled)disconnectVoice()}
    return;
  }
  const s=room.shift,monster=me.role==="monster";
  if(journal().open){
    if(generator && s.exitIn>=0)journal().close();
    else refresh();
  }
  const now=performance.now();
  tension(now,Math.max(0,Math.min(.16,(now-lastUpdate)/1000)),s.chase,s.exitIn>0);
  lastUpdate=now;
  const close=door();
  for(const [key,label] of tools){
    const btn=tool(key);
    const hidden=key==="V"?!!room.practice:key==="N"?!me.hidden:key==="L"?!close || me.hidden:
      key==="X"||key==="K"?!monster:key==="Z"||key==="U"?!monster:key==="B"?me.hidden:false;
    if(btn.hidden!==hidden)btn.hidden=hidden;
    const cd=key==="X"?s.hushCooldown:key==="K"?s.trickCooldown:0;
    const disabled=!!cd || (key==="N" && me.exhausted) || (["X","K"].includes(key) && room.monsterStunned);
    if(btn.disabled!==disabled)btn.disabled=disabled;
    if(hidden || btn.disabled)release(key);
    setText($("#tool-"+key+" span"),cd?Math.ceil(cd/1000)+" s":key==="V" && !micReady()?"Voz":label);
  }
  const status=s.exitIn>0?"EVACUACIÓN · "+Math.ceil(s.exitIn/1000)+" s":s.holding?"SIN RESPIRAR":
    monster && s.quiet?"ACECHO · "+Math.ceil(s.quiet/1000)+" s":monster && s.slowed?"RALENTIZADO":
    s.immune && (s.chase || monster)?"RESISTE LA LUZ · "+(s.immune/1000).toFixed(1)+" s":s.covered?"SIN CORRIENTE":"";
  setText($("#warning"),status);
  $("#warning").hidden=!status;
}
export function initShift(){
  $("#game-hud").insertAdjacentHTML("beforeend",`<div id="tools">${tools.map(([k,label,icon])=>
    `<button id="tool-${k}" title="${label} (${k})"><i data-lucide="${icon}"></i><span>${label}</span><kbd>${k}</kbd></button>`).join("")}</div><div id="warning" hidden></div>`);
  $("#app").insertAdjacentHTML("beforeend",`<dialog id="journal" aria-labelledby="journal-title">
    <form method="dialog"><button aria-label="Volver al juego" autofocus>×</button></form>
    <small>HOSPITAL MUNICIPAL   /   TURNO 03</small>
    <h2 id="journal-title"></h2>
    <div id="reports"><div>A · Archivo <b id="report-a"></b>Tarjeta azul · 01</div><div>B · Laboratorio <b id="report-b"></b>Tarjeta ámbar · 02</div></div>
    <p id="journal-guide"></p>
    <p id="travel">Pasa agachado sobre el vidrio. Agáchate y salta hacia una camilla para deslizarte por debajo. En un escondite, mantén Aire (N) para contener la respiración.</p>
    <div id="keypad"><div>RELÉS &nbsp; <b id="relay-order"></b><output id="digits"></output></div>
    ${"123456789←0".split("").concat("OK").map(k=>'<button>'+k+'</button>').join("")}</div>
    <div id="voice-guide"><p>Mantén V o Hablar para transmitir. Los jugadores cercanos, incluido el celador, pueden oírte. <span id="radio-info"></span></p><button id="enable-voice">Activar micrófono</button></div>
  </dialog>`);
  initVoice();
  journal().onclose=()=>{if(playing() && !isTouch && !state.me?.caught)void canvas.requestPointerLock?.()?.catch(()=>{})};
  document.querySelectorAll<HTMLButtonElement>("#keypad button").forEach(btn=>btn.onclick=()=>digit(btn.textContent!));
  for(const [k] of tools){
    const el=tool(k);
    el.onpointerdown=e=>{e.preventDefault();el.setPointerCapture(e.pointerId);press(k)};
    el.onlostpointercapture=()=>release(k);
    el.onclick=e=>{if(!e.detail){press(k);release(k)}};
  }
  window.addEventListener("blur",releaseAll);
  window.addEventListener("keydown",e=>{
    if(e.repeat || e.altKey || e.ctrlKey || e.metaKey || $("#options").hasAttribute("open"))return;
    if(journal().open){
      if(e.code==="KeyJ")journal().close();
      else if(generator && !$("#keypad").hidden && (/^\d$/.test(e.key)||e.key==="Backspace"||e.key==="Enter")){
        e.preventDefault();digit(e.key==="Enter"?"OK":e.key==="Backspace"?"←":e.key);
      }
      return;
    }
    if(!e.code.startsWith("Key"))return;
    const key=e.code.slice(3);
    if(tools.some(t=>t[0]===key) && playing())press(key);
  });
  window.addEventListener("keyup",e=>release(e.code.slice(3)));
  socket.on("ward:event",({kind,x,z})=>{
    if(!playing())return;
    if(kind==="evacuate"){playEffect(kind);showToast("Alarma activa · Salida en Urgencias",3100)}
    else{
      if(kind==="tv")getScene().wing.staticUntil=performance.now()+2300;
      spatialSound(x,z,kind);
    }
  });
}
