import { $, app, isTouch, shell } from "./dom";
import { resetInput, releasePointerLock } from "./input";
import { state } from "./state";
import { reviewRandom } from "../../shared/room";
import { cargoParts } from "../../shared/expansion";
import {pad} from "./padAxes";
import {soundStep,unlockAudio} from "./audio";
import { BOUNDS, MONSTER_SPAWN, SPEED, emptyParts, floorY, resolveMove, type Point } from "../../shared/map";
import { floorNumber, floorOf, inspectPose, makeReview, type Marker } from "./reviewMap";
import { createPlan } from "./reviewPlan";
import type { HospitalScene } from "./scene";
import { initEndingReview } from "./reviewEndings";
import "./review.css";

// La revisión comparte la cámara y los mandos. No crea jugadores ni una sala.
export function startReview(scene:HospitalScene,extended:boolean,exit:()=>void,test:(extended:boolean,seed:number,pose:Point & {yaw:number;pitch:number})=>void){
  const root=document.createElement("section");
  root.id="review";
  root.setAttribute("aria-label","Modo desarrollador");
  root.innerHTML=`
    <header>
      <b>DEV</b>
      <select id="review-mode" aria-label="Mapa"><option value="original">Original</option><option value="extended">Con extensiones</option></select>
      <select id="review-level" aria-label="Ir al piso"></select>
      <button id="review-map" title="Plano y búsqueda (M)">Plano y objetos</button>
      <button id="review-test" title="Partida privada sin logros (T · ✕ / A)">Probar partida</button>
      <button id="review-endings" title="Finales (C · □ / X)">Finales</button>
      <button id="review-leave">Salir</button>
    </header>
    <output id="review-target"></output>
    <div id="review-stats"></div>
    <footer>
      <span>${isTouch?"Desliza para mirar":"WASD · Arrastra para mirar · Mayús para acelerar · M para el plano"}</span>
      <div>
        <button id="review-speed" aria-label="Velocidad">×2</button>
        <button id="review-eye" title="Cambiar altura de cámara">Altura 1.6</button>
        <button id="review-light" title="Linterna (F)">Linterna</button>
        <button id="review-doors" title="Abrir o cerrar todos los accesos (P)"></button>
        <button id="review-ghost" title="Atravesar paredes (N)">Atravesar</button>
      </div>
    </footer>
    <dialog id="review-plan" aria-label="Plano y objetos"></dialog>`;
  app.append(root);
  const find=<T extends HTMLElement=HTMLButtonElement>(id:string)=>root.querySelector<T>("#review-"+id)!;
  const mode=find<HTMLSelectElement>("mode"), level=find<HTMLSelectElement>("level");
  const plan=find<HTMLDialogElement>("plan"), target=find<HTMLElement>("target"), stats=find<HTMLElement>("stats");
  const {keys,joy,pos}=state;
  const previous={...pos,yaw:state.yaw,pitch:state.pitch};
  let seed=0;
  function generate(mode:boolean){
    seed=Math.floor(Math.random()*4294967296);
    return makeReview(mode,reviewRandom(seed));
  }
  let model=generate(extended),doors=true,ghost=false,light=true,eye=1.62,speed=2;
  let lastRead=-Infinity, frames=0;
  const layout=()=>doors?model.openLayout:model.closedLayout;
  const allDoors=()=>doors?[]:model.closed;
  const pressed=(id:string,value:boolean)=>find(id).setAttribute("aria-pressed",String(value));

  unlockAudio();
  releasePointerLock();
  (document.activeElement as HTMLElement)?.blur();
  shell.classList.add("reviewing");
  $("#setup-screen").hidden=true;
  $("#game-hud").hidden=false;
  scene.setTitleMode(false);
  scene.resetEffects();
  scene.setBattery(100);
  scene.setMonsterTarget(MONSTER_SPAWN.x,MONSTER_SPAWN.z,-Math.PI/2,true,false,false);
  mode.value=extended?"extended":"original";

  function syncDoors(){
    const closed=allDoors();
    scene.syncDoors(closed);
    scene.setExitOpen(doors);
    scene.setPanel(doors?{lever:1,cable:1,switch:3}:emptyParts());
    scene.syncArchitecture(model.extended?{
      core:{digits:["00","00","00"],fuses:2,unlocked:false,solo:false,remaining:0,drift:0,saved:[],sealIn:0,failures:0,round:0,required:0,hits:0},
      sites:model.sites,done:doors?["cutters","pump","chains","sluice","vault",...cargoParts.map(p=>p.mount)]:[],drainIn:doors?0:-1,turnIn:-1,turning:0,heliIn:doors?0:-1,disabled:"",repairIn:0,cooldown:0
    }:undefined,closed,4);
    find("doors").textContent=doors?"Cerrar puertas":"Abrir puertas";
  }
  function updateControls(){
    find("eye").textContent="Altura "+eye.toFixed(1);
    find("speed").textContent="×"+speed;
    pressed("ghost",ghost);
    pressed("light",light);
    scene.setFlashlight(light);
    level.value=String(floorOf(pos.x));
  }
  function clearTarget(){
    if(!target.textContent)return;
    target.textContent="";
    scene.setHighlight(null);
  }
  function jump(p:Point,marker?:Marker,yaw=0){
    resetInput();
    plan.close();
    clearTarget();
    const view=marker?inspectPose(marker,layout()):{...p,yaw,pitch:-.05,eye:1.62};
    pos.x=view.x;pos.z=view.z;state.yaw=view.yaw;state.pitch=view.pitch;eye=view.eye;
    if(marker){
      target.textContent=marker.type+" / "+marker.name+"   ·   "+(marker.id??"")+"   X "+marker.x+"   Z "+marker.z;
      if(marker.type==="Objeto")scene.setHighlight({...marker,width:.85,height:.85,depth:.85});
    }
    updateControls();
  }
  function goFloor(n:number){
    const l=model.floors.find(f=>f.n===n)??model.floors.find(f=>f.n===0)!;
    jump(l,undefined,l.yaw);
    level.blur();
  }
  function refreshLoot(){
    // La redistribución conserva los identificadores, pero cambia las posiciones.
    scene.setPickups([]);
    scene.setPickups(model.pickups);
  }
  function load(){
    level.replaceChildren(...model.floors.map(l=>new Option(floorNumber(l.n)+"  "+l.name,String(l.n))));
    refreshLoot();
    syncDoors();
    goFloor(0);
  }
  mode.onchange=()=>{
    model=generate(mode.value==="extended");
    mode.blur();
    load();
  };
  level.onchange=()=>goFloor(Number(level.value));
  function showMap(){
    resetInput();
    createPlan(plan,model,layout(),pos,state.yaw,jump,()=>{
      model=generate(model.extended);
      refreshLoot();
      syncDoors();
      clearTarget();
      showMap();
    });
    if(!plan.open)plan.showModal();
    lastRead=-Infinity;
    frames=0;
  }
  const endings=initEndingReview(root,find("endings"));
  find("map").onclick=showMap;
  find("test").onclick=()=>test(model.extended,seed,{...pos,yaw:state.yaw,pitch:state.pitch});
  find("leave").onclick=exit;
  find("doors").onclick=()=>{
    doors=!doors;
    syncDoors();
    if(!ghost)Object.assign(pos,resolveMove(pos.x,pos.z,false,layout()));
  };
  find("eye").onclick=()=>{eye=eye<1.5?1.62:eye<2?3.2:.56;updateControls();};
  find("speed").onclick=()=>{speed=speed===4?1:speed*2;updateControls();};
  find("light").onclick=()=>{light=!light;updateControls();};
  find("ghost").onclick=()=>{
    ghost=!ghost;
    if(!ghost){
      const safe=resolveMove(pos.x,pos.z,false,layout());
      if(Math.hypot(safe.x-pos.x,safe.z-pos.z)>1)goFloor(floorOf(pos.x));
      else Object.assign(pos,safe);
    }
    updateControls();
  };
  const shortcuts:Record<string,string>={KeyT:"test",KeyF:"light",KeyP:"doors",KeyN:"ghost",KeyM:"map",KeyC:"endings"};
  function keyDown(e:KeyboardEvent){
    if(e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement)return;
    if(endings.dialog.open)return;
    if(plan.open){
      if(e.code==="KeyM" && !e.repeat)plan.close();
      return;
    }
    if(e.target instanceof HTMLSelectElement && e.code.startsWith("Arrow"))return;
    if(shortcuts[e.code]){
      e.preventDefault();
      if(!e.repeat)find(shortcuts[e.code]).click();
    }else if(["KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","ShiftLeft","ShiftRight"].includes(e.code)){
      e.preventDefault();
      keys.add(e.code);
    }
  }
  window.addEventListener("keydown",keyDown);
  load();

  function update(now:number,dt:number){
    if(dt<=0)return;
    const forward=Number(keys.has("KeyW")||keys.has("ArrowUp"))-Number(keys.has("KeyS")||keys.has("ArrowDown"))-joy.y-pad.y;
    const right=Number(keys.has("KeyD")||keys.has("ArrowRight"))-Number(keys.has("KeyA")||keys.has("ArrowLeft"))+joy.x+pad.x;
    const len=Math.hypot(forward,right);
    if(len>.05){
      clearTarget();
      const sprint=pad.sprint || keys.has("ShiftLeft") || keys.has("ShiftRight");
      const distance=SPEED.walk*(sprint?4:speed)*dt/Math.max(1,len);
      const cos=Math.cos(state.yaw),sin=Math.sin(state.yaw);
      // Pasos cortos para poder revisar el grosor de paredes a velocidad alta.
      const oldX=pos.x,oldZ=pos.z;
      const steps=Math.ceil(distance/.18);
      for(let i=0;i<steps;i++){
        const x=pos.x+(cos*right-sin*forward)*distance/steps;
        const z=pos.z-(cos*forward+sin*right)*distance/steps;
        if(ghost){
          const floor=model.floors[0],bottom=model.floors[model.floors.length-1];
          pos.x=Math.max(bottom.left,Math.min(floor.right,x));
          pos.z=Math.max(Math.min(bottom.top,BOUNDS.minZ),Math.min(BOUNDS.maxZ,z));
        }else Object.assign(pos,resolveMove(x,z,false,layout()));
      }
      if(!ghost && (pos.x!==oldX || pos.z!==oldZ))soundStep(now,sprint,false,false,false);
      const n=String(floorOf(pos.x));
      if(level.value!==n)level.value=n;
    }
    scene.setPose(pos.x,pos.z,state.yaw,state.pitch,eye);
    frames++;
    if(now-lastRead>300){
      const fps=Number.isFinite(lastRead)?"  ·  "+Math.round(1000*frames/(now-lastRead))+" FPS":"";
      stats.textContent="X "+pos.x.toFixed(1)+"   Y "+(floorY(pos.x)+eye).toFixed(1)+"   Z "+pos.z.toFixed(1)+fps;
      lastRead=now;frames=0;
    }
  }
  function stop(){
    window.removeEventListener("keydown",keyDown);
    endings.stop();
    plan.close();
    root.remove();
    shell.classList.remove("reviewing");
    $("#game-hud").hidden=true;
    $("#setup-screen").hidden=false;
    resetInput();
    pos.x=previous.x;pos.z=previous.z;state.yaw=previous.yaw;state.pitch=previous.pitch;
    scene.setPickups([]);
    scene.syncDoors([]);
    scene.setPanel(emptyParts());
    scene.setExitOpen(false);
    scene.setTitleMode(true);
  }
  return {update,stop,plan,endings:endings.dialog};
}
