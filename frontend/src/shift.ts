import { initProtocol,syncProtocol } from "./protocol";
import { showPack, syncPack } from "./pack";
import { CORE_GATE_X, flights, airParts, pumpParts, safeClues, BIO, BIO_Z, TURN_MS, colors, PAD, ROOF, zone } from "../../shared/expansion";
import { routes } from "../../shared/book";
import { stationAt, placeOf, wrapAngle, DOORS, powered, distanceToBoxCenter } from "../../shared/map";
import { $, canvas,isTouch } from "./dom";
import { state,playing } from "./state";
import { socket, net } from "./network";
import { showToast,setText } from "./hud";
import { bindAction,releasePointerLock,resetInput } from "./input";
import { getScene } from "./runtime";
import { playEffect,spatialSound,tension,rotorSound } from "./audio";
import { talk,initVoice,micReady,disconnectVoice } from "./voice";
import "./shift.css";

const tools=[
  ["B","Sabotear","zap"],["J","Diario","book-open"],["I","Mochila","backpack"],["V","Hablar","mic"],["L","Cerrar","door-closed"],
  ["Y","Rastrear","map-pin"],["N","Aire","wind"],["X","Acecho","footprints"],["K","Engaño","hand"],["Z","Izq.","chevrons-left"],["U","Der.","chevrons-right"]
];
const held=new Set<string>();
type Terminal="generator"|"dispatch"|"safe";
let input="",terminal:Terminal|undefined;
const journal=()=> $<HTMLDialogElement>("#journal");
const tool=(k:string)=> $<HTMLButtonElement>("#tool-"+k);
const door=()=>DOORS.find(d=>!state.room?.closed.includes(d.id) && distanceToBoxCenter(d,state.pos.x,state.pos.z)<=2.05);
export const peek=()=>Number(held.has("U"))-Number(held.has("Z"));

export function shiftAction(kind:string,target=""){
  socket.emit("action:shift",{kind,target},(r:{ok:boolean;message?:string})=>{
    const keypad=kind==="generator" || kind==="dispatch" || kind==="safe";
    if(keypad && !r.ok){
      input="";setText($("#digits"),"ERROR");playEffect("jam");return;
    }
    if(r.ok && state.me){
      if(kind==="search" || kind==="tip" || kind==="extension")getScene().reach(state.me.id,true,"switch");
      if(keypad)journal().close();
    }
    if(r.message)showToast(r.message,2400);
  });
}
const nearestStair=()=>flights.find(l=>!(l.id==="seal" && state.room?.extra?.core?.operator) && !state.room?.closed.includes(l.id) && Math.hypot(l.x-state.pos.x,l.z-state.pos.z)<=2.4);
const codeSize=()=>terminal==="safe"?4:2*(state.room?.shift.notes.length??2);
function digit(k:string){
  if(k==="OK"){
    if(terminal && input.length===codeSize())shiftAction(terminal,input);
    return;
  }
  if(k==="←")input=input.slice(0,-1);
  else if(input.length<codeSize() && /^\d$/.test(k))input+=k;
  setText($("#digits"),input.padEnd(codeSize(),"–"));playEffect("signal");
}
const routePicker=()=>$<HTMLSelectElement>("#route-choice");
function refresh(){
  const room=state.room!;
  const s=room.shift,beast=state.me?.role==="monster";
  const safe=terminal==="safe";
  const notes=safe?room.extra?.safe??["",""]:s.notes;
  const names=safe?safeClues.map(c=>placeOf(stationAt(c,room.extra))):["Archivo","Laboratorio","Psiquiatría","Contención"];
  const hints=safe?["Primera mitad","Segunda mitad"]:room.extra?["Tarjeta azul · 0","Tarjeta roja · +1","Archivo secreto · +2","Informe biológico · −3"]:["Tarjeta azul · 01","Tarjeta ámbar · 02"];
  const order=notes.map((_,i)=>String.fromCharCode(65+i));
  for(let i=0;i<4;i++){
    const row=$("#reports").children[i] as HTMLElement;
    row.hidden=i>=notes.length;
    if(!row.hidden){
      setText(row.querySelector("span")!,order[i]+" · "+names[i]);
      setText(row.querySelector("small")!,hints[i]);
      setText(row.querySelector("b")!,notes[i]||"— —");
    }
  }
  const radio=terminal==="dispatch";
  setText($("#relay-label"),safe?"CAJA":radio?"RADIO":"RELÉS");
  const reversed=safe?false:radio?!s.reverse:s.reverse;
  setText($("#relay-order"),(reversed?order.reverse():order).join(" → "));
  setText($("#journal-title"),safe?"Caja fuerte · Cizalla":radio?"Frecuencia de rescate":terminal?(room.extra?"Salida de Urgencias":"Generador 03"):beast?"El celador":"Diario de guardia");
  $("#reports").hidden=beast;
  $("#keypad").hidden=!terminal || !notes.every(Boolean);
  $("#journal-guide").hidden=!!terminal && notes.every(Boolean);
  setText($("#journal-guide"),beast?
    "Rastrear (Y) señala durante 5 s la dirección del humano más cercano. Usa Acecho para silenciar tus pasos durante 6 s. Engaño golpea puertas cerradas o imita pasos. Apagón corta el haz de luz. La alarma desbloquea Furia.":
    "Registra los cajones iluminados de Archivo y Laboratorio y recoge los informes que caigan. Lleva la palanca, el cable y tres switches al sótano por Mantenimiento o Morgue. Activa el generador y reúne al equipo en la salida de Urgencias.");
  $("#journal-links").hidden=!!terminal;
  routePicker().hidden=!room.extra || beast;
  const routes=$("#routes");
  const ex=room.extra;
  routes.hidden=!ex || !!terminal;
  for(const id of ["main","air","dark","core"]){
    const row=$("#route-"+id);
    row.hidden=id==="core" && (beast || !ex?.core?.digits.length) || !beast && routePicker().value!==(id==="dark"?"drain":id);
    (row.previousElementSibling as HTMLElement).hidden=row.hidden;
  }
  if(ex){
    const done=(k:string)=>ex.done.includes(k)?"✓ ":"○ ";
    setText($("#journal-guide"),beast?"Rastrear (Y) señala durante 5 s la dirección del humano más cercano. Junto a la reja de una escalera, pulsa B o toca Sabotear para cerrarla durante 12 s. Las alarmas indican dónde escapar.":routePicker().value==="core"?"Las tarjetas y los fusibles son compartidos. Aceptar el sacrificio inicia la evacuación definitiva.":"La ruta que elijas cambia tus misiones. Para escapar, todos los supervivientes deben reunirse en una misma salida.");
    setText($("#route-main"),(powered(room.panel)?"✓ ":"○ ")+"Instala palanca, cable y tres switches en el sótano por Morgue o Mantenimiento. Recoge los informes que salgan de los cajones y busca los demás expedientes. Teclea los "+codeSize()+" dígitos en la salida norte y resiste 25 s.");
    const c=ex.core;
    if(c)setText($("#route-core"),[
      "Tarjetas negras "+c.digits.length+"/3 · Autorización "+c.digits.join(" ")+" · Fusibles "+c.fuses+"/2",
      (powered(room.panel) && room.cards.includes("red")?"✓ ":"○ ")+"Repara la electricidad y consigue la tarjeta roja.",
      (c.unlocked?"✓ ":"○ ")+"Introduce las seis cifras en Laboratorio −2 y baja por el oeste de Contención −3.",
      "60 s en total. La reja se cierra a los 10 s. Comparte las pulsaciones o evacúa por Urgencias. Dos rondas fallidas provocan la explosión."
    ].join("\n"));
    const parts=airParts.map(part=>{
      const owner=ex.carriers?.[part.id];
      const carrier=room.players.find(p=>p.id===owner)?.name;
      const status=ex.done.includes(part.mount)?(part.id==="fuel"?"Depósito lleno":"Instalada"):
        owner===state.me?.id?"La llevas tú":carrier?"La lleva "+carrier:placeOf(stationAt(part,ex))+" · Tarjeta "+colors[part.card];
      return done(part.mount)+part.name+" · "+status;
    });
    setText($("#route-air"),[
      "Lleva cada pieza a su soporte en la central, al sur de Contención −3 (tarjeta roja).",
      ...parts,
      (powered(room.panel)?"✓ ":"○ ")+"Restaura la corriente en el sótano.",
      done("call")+"Con la tarjeta blanca, usa los informes en la radio instalada en −3. Sigue el orden indicado en el teclado.",
      "Sube por Preoperatorio y la sala 202 hasta la H de la azotea. El helicóptero llega en 60 s."
    ].join("\n"));
    if(terminal && !notes.every(Boolean))setText($("#journal-guide"),safe?
      "Busca las dos mitades de la combinación y regresa a la caja fuerte.":
      "Faltan informes. Busca los que aparecen sin dígitos y regresa a este teclado.");
    const valves=pumpParts.map(part=>{
      const owner=ex.carriers?.[part.id];
      const carrier=room.players.find(p=>p.id===owner)?.name;
      return done(part.mount)+part.name+" · "+(ex.done.includes(part.mount)?"Instalada":
        owner===state.me?.id?"La llevas tú":carrier?"La lleva "+carrier:placeOf(stationAt(part,ex)));
    });
    const code=safeClues.map((c,i)=>placeOf(stationAt(c,ex))+" [ "+(ex.safe?.[i]||"– –")+" ]").join(" → ");
    const alone=room.players.filter(p=>p.role==="survivor" && !p.caught).length===1;
    setText($("#route-dark"),[
      "Baja por Laboratorio −2 con la tarjeta roja. Instala las dos válvulas en las bombas al este de Contención −3.",
      ...valves,
      (powered(room.panel)?"✓ ":"○ ")+"Restaura la electricidad en el sótano.",
      done("pump")+"Apaga las bombas. "+(ex.drainIn<0?"El agua tarda 40 s en bajar.":ex.drainIn?"Drenando · "+Math.ceil(ex.drainIn/1000)+" s":"Túnel drenado."),
      done("cutters")+"Saca la cizalla de la caja fuerte al oeste de Contención."+(beast?"":"\n"+code),
      done("chains")+"Corta las cadenas. La humedad del laberinto hace parpadear las linternas.",
      done("sluice")+(alone?"Gira una de las válvulas":"Dos personas deben girar una válvula cada una a la vez")+" durante "+TURN_MS/1000+" s. Mantén "+(isTouch?"el botón de la mano":"E")+" y cruza la compuerta."
    ].join("\n"));
  }
  $("#voice-guide").hidden=!!terminal || !!room.practice;
  $("#travel").hidden=!!terminal || beast;
  setText($("#radio-info"),s.radio && !beast?"Radio conectada · Habla también con aliados lejanos.":"Las radios de voz están en Recepción.");
}
export function showJournal(panel?:Terminal){
  if(!playing() || state.me?.activity || state.tabletOpen || journal().open || state.me?.caught)return;
  terminal=panel;input="";setText($("#digits"),"–".repeat(codeSize()));
  releasePointerLock();resetInput();releaseAll();
  refresh();journal().showModal();journal().scrollTop=0;
}
function press(key:string){
  if(!playing() || state.me?.caught || state.tabletOpen || tool(key).hidden || tool(key).disabled || journal().open)return;
  if(key==="J")return showJournal();
  if(key==="I"){releaseAll();return showPack();}
  if(key==="Y")return shiftAction("trace");
  if(key==="B" && nearestStair())return shiftAction("extension","cut:"+nearestStair()!.id);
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
export {press as pressTool,release as releaseTool};
function releaseAll(){for(const k of held)release(k)}
let lastUpdate=0;
export function syncShift(){
  syncProtocol();
  syncPack();
  const room=state.room,me=state.me;
  if(!room || !playing() || !me || me.caught || state.tabletOpen){
    $("#trace").hidden=true;
    if(journal().open)$<HTMLDialogElement>("#archive").close();
    releaseAll();journal().close();
    if(!room || room.phase!=="playing" || me?.caught){if(micReady() || $<HTMLButtonElement>("#enable-voice").disabled)disconnectVoice()}
    return;
  }
  const s=room.shift,monster=me.role==="monster";
  $("#trace").hidden=!monster || room.trace?.yaw===undefined;
  if(monster && room.trace?.yaw!==undefined){
    $("#trace i").style.transform="rotate("+wrapAngle(state.yaw-room.trace.yaw)+"rad)";
  }
  if(journal().open){
    if((terminal==="safe" && room.extra?.done.includes("cutters")) || (terminal==="generator" && s.exitIn>=0) || (terminal==="dispatch" && room.extra?.done.includes("call")))journal().close();
    else refresh();
  }
  const now=performance.now();
  tension(now,Math.max(0,Math.min(.16,(now-lastUpdate)/1000)),s.chase,s.exitIn>0 || !!room.extra?.core?.operator);
  if(room.extra && zone(state.pos.x)===ROOF)
    rotorSound(now,room.extra.heliIn,Math.hypot(state.pos.x-PAD.x,state.pos.z-PAD.z));
  lastUpdate=now;
  const close=door();
  for(const [key,label] of tools){
    const btn=tool(key);
    const hidden=key==="I"?isTouch || monster:key==="B" ? !monster || !room.extra || !nearestStair() || room.gateHits!==undefined : key==="V"?!!room.practice:key==="N"?!me.hidden:key==="L"?!close || me.hidden:
      key==="Y"?!monster || room.gateHits!==undefined:key==="X"||key==="K"?!monster:key==="Z"||key==="U"?!monster:false;
    if(btn.hidden!==hidden)btn.hidden=hidden;
    const cd=key==="Y"?room.trace?.cooldown??0:key==="B"?room.extra?.cooldown??0:key==="X"?s.hushCooldown:key==="K"?s.trickCooldown:0;
    const disabled=!!cd || (key==="N" && me.exhausted) || (["X","K","B","Y"].includes(key) && room.monsterStunned);
    if(btn.disabled!==disabled)btn.disabled=disabled;
    if(hidden || btn.disabled)release(key);
    setText($("#tool-"+key+" span"),cd?Math.ceil(cd/1000)+" s":key==="V" && !micReady()?"Voz":label);
  }
  const flight=room.extra?.heliIn??-1;
  const ex=room.extra;
  const atGate=ex && !monster && zone(state.pos.x)===BIO && state.pos.z<BIO_Z-50;
  const c=ex?.core;
  const closing=!!c?.operator && c.sealIn>0;
  $("#warning").classList.toggle("core-closing",closing);
  const status=closing?"Las puertas del núcleo se cierran en "+Math.ceil(c.sealIn/1000)+" s\nAutodestrucción en "+Math.ceil(c.remaining/1000)+" s · Salida por Urgencias":
    c?.operator?"AUTODESTRUCCIÓN · "+Math.ceil(c.remaining/1000)+" s · "+(monster?"FURIA":c.saved.includes(me.id)?"A SALVO":state.pos.x<CORE_GATE_X?"FALLOS "+c.failures+"/2":"URGENCIAS"):atGate && ex.turnIn>=0?"MANTÉN · "+Math.ceil(ex.turnIn/1000)+" s":
    atGate && ex.turning?"FALTA GIRAR LA VÁLVULA "+(ex.turning===1?"B":"A"):
    !monster && ex && ex.drainIn>0 && zone(state.pos.x)===BIO?"DRENANDO · "+Math.ceil(ex.drainIn/1000)+" s":
    flight>0?"HELICÓPTERO · "+Math.ceil(flight/1000)+" s":s.exitIn>0?"EVACUACIÓN · "+Math.ceil(s.exitIn/1000)+" s":s.holding?"SIN RESPIRAR":
    monster && s.quiet?"ACECHO · "+Math.ceil(s.quiet/1000)+" s":monster && s.slowed?"RALENTIZADO":
    s.outage?"APAGÓN · "+Math.ceil(s.outage/1000)+" s":s.covered?"SIN CORRIENTE":"";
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
    <div id="journal-links"><select id="route-choice" aria-label="Ruta que quieres seguir">${Object.entries(routes).map(([id,label])=>'<option value="'+id+'">Ruta · '+label+'</option>').join("")}</select><button id="round-items">Objetos</button></div>
    <div id="reports">${[0,1,2,3].map(()=>"<div><span></span><b></b><small></small></div>").join("")}</div>
    <p id="journal-guide"></p>
    <section id="routes" hidden><b>01 · Urgencias</b><p id="route-main"></p><b>02 · Helipuerto</b><p id="route-air"></p><b>03 · Desagüe</b><p id="route-dark"></p><b>04 · El último turno</b><p id="route-core"></p></section>
    <p id="travel">Pasa agachado sobre el vidrio. Agáchate y salta hacia una camilla para deslizarte por debajo. En un escondite, mantén Aire (N) para contener la respiración.</p>
    <div id="keypad"><div><span id="relay-label">RELÉS</span> &nbsp; <b id="relay-order"></b><output id="digits"></output></div>
    ${"123456789←0".split("").concat("OK").map(k=>'<button>'+k+'</button>').join("")}</div>
    <div id="voice-guide"><p>Mantén V o Hablar para transmitir. Los jugadores cercanos, incluido el celador, pueden oírte. <span id="radio-info"></span></p><button id="enable-voice">Activar micrófono</button></div>
  </dialog>`);
  initProtocol();
  bindAction($("#objective"),()=>{if(state.me?.role==="survivor")showJournal();});
  routePicker().onchange=()=>journal().close();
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
    if($("#protocol").hasAttribute("open") || $("#pack").hasAttribute("open") || e.repeat || e.altKey || e.ctrlKey || e.metaKey || $("#options").hasAttribute("open"))return;
    if(journal().open){
      if(e.code==="KeyJ")journal().close();
      else if(terminal && !$("#keypad").hidden && (/^\d$/.test(e.key)||e.key==="Backspace"||e.key==="Enter")){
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
