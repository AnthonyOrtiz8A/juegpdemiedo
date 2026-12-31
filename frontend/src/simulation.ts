import "@fontsource/archivo-narrow/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./simulation.css";
import { createMeter } from "./meter";
import { options } from "./preferences";
import { PICKUP_LABELS, floorY, hasLineOfSight, powered, wrapAngle, type PickupKind } from "../../shared/map";
import { $, app, canvas, shell, drawIcons } from "./dom";
import { expandSnapshot } from "../../shared/snapshot";
import { socket, connectPlayer } from "./network";
import { HospitalScene } from "./scene";
import { SimulationBots, type Actor } from "./simulationBots";
import type { RoomView } from "./types";
import { breathe, playEffect, soundStep, spatialSound, unlockAudio } from "./audio";

document.title="Pasillo Ciego · Simulación de cuatro jugadores";
const clients=[socket,...Array.from({length:3},()=>connectPlayer())];
const names=["Lucía","Dani","Leo","Mara"];
const bots=new SimulationBots(clients);
app.innerHTML=`
<header>
  <div><b>PASILLO CIEGO</b><span id="code">Conectando a los jugadores…</span></div>
  <div id="tools">
    <button id="view" title="Cambiar cámara (V)"><i data-lucide="users"></i><span>Tercera persona</span></button>
    <button id="full" aria-label="Pantalla completa"><i data-lucide="maximize"></i></button>
    <button id="restart" title="Reiniciar simulación">Reiniciar</button>
    <button id="exit">Salir</button>
  </div>
</header>
<section><div id="goal"></div><div id="event" role="status"></div></section>
<nav aria-label="Cámara de seguimiento">
  <button id="auto" aria-pressed="true"><i data-lucide="play"></i>Auto</button>
  ${names.map((name,i)=>`<button id="cam${i}" aria-pressed="false"><strong>${i+1} · ${name}</strong><span></span><small></small></button>`).join("")}
</nav>
<div id="result" hidden><h1></h1><button id="again">Otra partida</button></div>`;
drawIcons();
const meter=createMeter(socket,$("header > div:first-child"));
const scene=new HospitalScene(canvas);
scene.setTitleMode(true);
scene.setTitleMode(false);
scene.setRenderScale(.86);
let room:RoomView | undefined;
let focus=0, auto=true, first=false, lastCamera="", nextCut=0;
let lastFrame=performance.now(), lastStep=lastFrame, eventUntil=0, started=0;
let ended=false, lastDoors="";
let camX=0,camZ=0,camYaw=0,camHeight=0;
const buttons=names.map((_,i)=> $<HTMLButtonElement>("#cam"+i));
const set=(node:Element,text:string)=>{if(node.textContent!==text) node.textContent=text;};

function notice(message:string) {
  set($("#event"),message);
  eventUntil=performance.now()+3200;
}
function stop(){
  ended=true;
  for(const c of clients) c.disconnect();
}
function finish(message:string){
  if(ended) return;
  stop();
  set($("#result h1"),message);
  $("#result").hidden=false;
}
function select(i:number){
  auto=i<0;
  if(!auto) focus=i;
  nextCut=0;
  $("#auto").setAttribute("aria-pressed",String(auto));
}
buttons.forEach((button,i)=>button.onclick=()=>select(i));
$("#auto").onclick=()=>select(-1);
$("#view").onclick=()=>{
  first=!first;
  set($("#view span"),first?"Primera persona":"Tercera persona");
};
$("#restart").onclick=$("#again").onclick=()=>{stop();location.reload();};
$("#exit").onclick=()=>{stop();location.assign(location.pathname);};
$("#full").onclick=async()=>{
  try { if(document.fullscreenElement) await document.exitFullscreen(); else await shell.requestFullscreen(); }
  catch {notice("El navegador no permite la pantalla completa.");}
};
window.addEventListener("keydown",e=>{
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (/^[0-4]$/.test(e.key)) select(Number(e.key)-1);
  if(e.code==="KeyV") $("#view").click();
});
window.addEventListener("pointerdown",unlockAudio);
window.addEventListener("keydown",unlockAudio);
window.addEventListener("resize",()=>scene.resize());
window.addEventListener("pagehide",stop);

// Las pistas proceden de la conexión de un superviviente, incluso si el
// anfitrión de la simulación resulta ser el celador.
for(const client of clients)client.on("room:update",(packet:RoomView)=>{
  const next=expandSnapshot(packet);
  if(next.players.find(p=>p.role==="survivor")?.id!==client.id)return;
  if(ended || next.phase==="lobby") return;
  room=next;
  if(!started) started=performance.now();
  const signature=next.closed.join();
  if(lastDoors!==signature){scene.syncDoors(next.closed);lastDoors=signature;}
  scene.setPanel(next.panel);
  scene.setPickups(next.pickups);
});
function ambient({x,z,kind}:{x:number;z:number;kind:string}){
  spatialSound(x,z,kind,{x:camX,z:camZ,yaw:camYaw,room});
}
socket.on("world:sound",ambient);
socket.on("ward:event",ambient);
socket.on("monster:jammed",()=>{scene.react("jam",false);playEffect("jam");});
socket.on("player:scared",()=>scene.react("strike",false));
socket.on("player:healed",e=>scene.reach(e.helperId,false,"heal"));
socket.on("hiding:open",e=>scene.openRefuge(e.id));
socket.on("monster:dashed",({x,z})=>ambient({x,z,kind:"dash"}));
socket.on("player:scared",e=>playEffect(room?.players[focus]?.id===e.playerId ? "scare" : "distantScare"));
socket.on("pickup:found",({playerId,kind}:{playerId:string;kind:PickupKind})=>{
  scene.reach(playerId,false);
  if(room?.players[focus]?.id===playerId) playEffect("pickup");
  notice(names[clients.findIndex(c=>c.id===playerId)]+" recoge "+PICKUP_LABELS[kind].toLowerCase());
});
socket.on("monster:jammed",()=>notice("El celador interfiere las linternas"));
socket.on("player:scared",e=>notice(e.name+(e.out?" se queda sin vidas":" pierde una vida")));
socket.on("flare:used",e=>{ambient({...e,kind:"flare"});scene.reach(e.playerId,false,"throw");scene.addFlare(e.x,e.z,e.fromX,e.fromZ,e.flash);notice(e.name+(e.flash?" lanza una cegadora":" lanza una bengala"));});
socket.on("game:end",e=>finish(e.phase==="won"?"El equipo escapó":"El celador ganó"));
for(const c of clients) c.on("disconnect",()=>{if(!ended) finish("Se perdió la conexión");});

async function start(){
  await Promise.all(clients.map(c=>c.connected?Promise.resolve():new Promise<void>((resolve,reject)=>{
    c.once("connect",()=>resolve());
    c.once("connect_error",reject);
  })));
  const {ok,code}=await socket.timeout(5000).emitWithAck("room:create",{name:names[0]});
  if(!ok) throw Error("No se pudo crear la sala");
  // Unirse en orden conserva la correspondencia entre nombre, botón y cámara.
  for(let i=1;i<clients.length;i++) {
    const joined=await clients[i].timeout(5000).emitWithAck("room:join",{code,name:names[i]});
    if(!joined.ok) throw Error("No se pudo reunir al grupo");
    clients[i].emit("profile:set",i);
  }
  const game=await socket.timeout(5000).emitWithAck("game:start","normal");
  if(!game.ok) throw Error("No se pudo iniciar la partida");
  set($("#code"),"Simulación · 4 jugadores · "+code);
  notice("Tres supervivientes contra el celador");
}

function updateBoard(current:RoomView,now:number) {
  const actors=current.players as Actor[];
  if(actors.length!==4) return;
  const monster=actors.find(p=>p.role==="monster")!;
  if(auto && (now>=nextCut || actors[focus].caught || actors[focus].respawning)){
    const visible=actors.filter(p=>!p.caught && !p.respawning);
    const victims=visible.filter(p=>p!==monster);
    const near=victims.sort((a,b)=>Math.hypot(a.x-monster.x,a.z-monster.z)-Math.hypot(b.x-monster.x,b.z-monster.z))[0];
    let next=actors[(focus+1)%4];
    if(!nextCut) next=near??monster;
    else if(near && Math.hypot(near.x-monster.x,near.z-monster.z)<8) next=actors[focus]===monster?near:monster;
    if(!visible.includes(next)) next=near??monster;
    focus=actors.indexOf(next);
    nextCut=now+5800;
  }
  const subject=actors[focus];
  const camera=subject.caught || subject.respawning ? monster : subject;
  const watched=first?camera.id:"";
  scene.setPlayers(actors,"",true,watched);
  scene.setMonsterTarget(monster.x,monster.z,monster.yaw,monster.id!==watched,current.monsterStunned,current.monsterDashing || current.rageIn>0);
  scene.syncEquipment(current,camera);
  scene.setRole(first?camera.role:"survivor");
  scene.setFlashlight(first && camera.flashlight);
  const found=5-current.pickups.filter(p=>["lever","switch","cable"].includes(p.kind)).length;
  const sec=Math.floor((now-started)/1000);
  set($("#goal"),Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0")+"   /   "+
    (current.shift.exitIn===0?"Salida abierta":current.shift.exitIn>0?"Alarma · "+Math.ceil(current.shift.exitIn/1000)+" s":powered(current.panel)?"Encender generador":found===5?"Reparar el tablero":found+" de 5 piezas"));
  buttons.forEach((b,i)=>{
    const p=actors[i], beast=p===monster;
    b.disabled=p.caught || p.respawning;
    b.classList.toggle("beast",beast);
    b.setAttribute("aria-pressed",String(camera===p));
    set(b.querySelector("span")!,beast?"CELADOR":p.lives+" VIDA"+(p.lives===1?"":"S"));
    set(b.querySelector("small")!,bots.agents[i].label);
  });
  if(now>eventUntil) set($("#event"),"");
}

function follow(current:RoomView,dt:number) {
  const actors=current.players as Actor[];
  const target=actors[focus];
  if(!target) return;
  const p=target.caught || target.respawning ? actors.find(a=>a.role==="monster")! : target;
  const key=p.id+first;
  const cut=key!==lastCamera || Math.hypot(camX-p.x,camZ-p.z)>4;
  if(!cut && Math.hypot(camX-p.x,camZ-p.z)>.065 && !p.hidden && !p.carriedBy && !p.jump) {
    soundStep(performance.now(),p.sprint,p.crouching,p.role==="monster",p.injured);
  }
  if(first) breathe(performance.now(),p.stamina,p.hidden);
  const follow=cut?1:1-Math.exp(-14*dt);
  camX+=(p.x-camX)*follow;
  camZ+=(p.z-camZ)*follow;
  camYaw+=wrapAngle(p.yaw-camYaw)*(cut?1:1-Math.exp(-6*dt));
  lastCamera=key;
  if(first){scene.setPose(camX,camZ,camYaw,p.pitch,(p.crouching?1.07:1.63)+.66*Math.sin(Math.PI*p.jump));return;}
  // Acercar la cámara antes de tocar una pared al doblar las esquinas.
  let back=0;
  const sin=Math.sin(camYaw),cos=Math.cos(camYaw);
  for(let d=.2;d<=3.6;d+=.2){
    if(!hasLineOfSight(camX,camZ,camX+sin*d,camZ+cos*d,undefined,bots.layout)) break;
    back=d;
  }
  back=Math.max(0,back-.28);
  const x=camX+back*sin,z=camZ+back*cos;
  const height=floorY(x)+2.95;
  camHeight+=(height-camHeight)*follow;
  scene.setPose(x,z,camYaw,-.35-(3.2-back)*.106,camHeight-floorY(x));
}

function frame(now:number){
  if(ended) return;
  requestAnimationFrame(frame);
  const dt=Math.min(.1,(now-lastFrame)/1000);
  lastFrame=now;
  if(!room || room.phase!=="playing" || room.players.length!==4) return;
  if(now-lastStep>=55) {
    bots.step(room,now,Math.min(.12,(now-lastStep)/1000));
    updateBoard(room,now);
    lastStep=now;
  }
  scene.advanceActions();
  follow(room,dt);
  scene.update(dt);
  scene.render();
  meter(now,options.metrics);
}
start().catch(()=>finish("No se pudo conectar la sala"));
requestAnimationFrame(frame);
