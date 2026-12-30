import * as THREE from "three";
import { GLASS_MS, INTRO_MS, monitorLevel } from "../../shared/intro";
import { state } from "./state";
import { OBSTACLES } from "../../shared/map";
import { shell, isTouch, canvas } from "./dom";
import { socket } from "./network";
import { createLabEscape } from "./labEscape";
import { options } from "./preferences";
import { setBroadcastLevel, radioSamples, startBroadcast, stopBroadcast } from "./audio";
import type { HospitalScene } from "./scene";
import "./intro.css";

const desk=OBSTACLES.find(o=>o.kind==="console")!;
const screens=new THREE.Group();
const surface=document.createElement("canvas");
surface.width=384;
surface.height=224;
const pen=surface.getContext("2d")!;
const map=new THREE.CanvasTexture(surface);
map.colorSpace=THREE.SRGBColorSpace;
map.generateMipmaps=false;
map.minFilter=THREE.LinearFilter;
const material=new THREE.MeshBasicMaterial({map});
for(const side of [-1,1]){
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,.60),material);
  panel.position.set(desk.x+side*.96,1.58,desk.z+.099);
  screens.add(panel);
}

let start=0;
const caption=document.createElement("div");
caption.id="radio-caption";
const signalCut=29.7;
const cues:[number,string][]=[
  [0,""],[.48,"¿Hola?"],[1.32,"¿Alguien me escucha?"],
  [3.1,"Si puedes oírme… no hagas ruido."],[5.9,"O te encontrará."],
  [7.95,"Solo hay una manera de salir de aquí."],
  [10.25,"Tienes que restaurar la electricidad"],
  [11.9,"e introducir el código de seguridad."],
  [14.05,"Pero si eres enfermero o paciente…"],
  [16.4,"seguramente no lo conoces."],[18.2,""],
  [19.06,"El código está dividido en dos partes."],
  [21.36,"¡Búscalas en las habitaciones y escapa de aquí!"],[24,""],
  [25.05,"Oh, no…"],[26.55,"Está aquí…"],
  [28.53,"Su debilidad es la…"],[signalCut,""]
];

const skip=document.createElement("button");
skip.type="button";
skip.id="skip-intro";
skip.textContent=isTouch?"Saltar intro ›":"Saltar intro · Espacio";
skip.onclick=()=>{
  if(!socket.connected)return;
  socket.emit("intro:skip");
  if(!isTouch)void canvas.requestPointerLock?.()?.catch(()=>{});
};
let lab: ReturnType<typeof createLabEscape> | undefined;
let radioPlaying=false;

export function syncIntro(ms:number,scene:HospitalScene,radioMs=0,monster=false){
  const audioLeft=monster ? 0 : radioMs || ms;
  if(audioLeft && !radioPlaying){
    start=performance.now()+audioLeft-INTRO_MS;
    void startBroadcast(start);
    radioPlaying=true;
  }else if(!audioLeft && radioPlaying){
    stopBroadcast();
    radioPlaying=false;
  }
  if(audioLeft && !ms){
    setBroadcastLevel(monitorLevel(state.pos.x-desk.x,state.pos.z-desk.z));
  }
  if(!ms){
    if(!lab && !screens.parent)return;
    lab?.dispose();
    lab=undefined;
    screens.removeFromParent();
    shell.classList.remove("radio-on");
    caption.remove();
    skip.remove();
    return;
  }
  if(lab || screens.parent)return;
  shell.classList.add("radio-on");
  scene.hands(0,0,false,false,false);
  if(monster){
    start=performance.now()+ms-GLASS_MS;
    lab=createLabEscape();
  }else{
    shell.append(caption,skip);
    scene.scene.add(screens);
  }
}

export function renderIntro(scene:HospitalScene,now:number,dt:number){
  const t=Math.max(0,(now-start)/1000);
  if(lab)return lab.render(scene,t);
  const cut=t>=signalCut;
  const samples=radioSamples();
  let subtitle="";
  for(const [time,line] of cues)if(t>=time)subtitle=line;
  if(caption.textContent!==subtitle)caption.textContent=subtitle;
  pen.fillStyle="#031915";
  pen.fillRect(0,0,384,224);
  pen.fillStyle="#164237";
  for(let i=0;i<384;i+=24)pen.fillRect(i,0,1,224);
  for(let i=0;i<224;i+=24)pen.fillRect(0,i,384,1);
  if(cut || t<.55){
    if(options.flicker){
      for(let y=0;y<224;y+=3){
        pen.fillStyle="rgba(170,220,201,"+Math.random()*.52+")";
        pen.fillRect(0,y,384,2);
      }
    }
    pen.fillStyle="#d2ffdc";
    pen.font="bold 36px monospace";
    pen.fillText("SIN SEÑAL",92,127);
  }else{
    pen.fillStyle="#ffa372";
    pen.font="bold 26px monospace";
    pen.fillText("● AUDIO   /   LAB 02",20,40);
    pen.strokeStyle="#9effc2";
    pen.lineWidth=3;
    pen.beginPath();
    const index=Math.floor(t*1000*(samples?.length??0)/INTRO_MS);
    for(let x=0;x<384;x+=2){
      const sample=samples?.[index+(x-192)*4]??0;
      pen.lineTo(x,116+Math.max(-52,Math.min(52,sample*90)));
    }
    pen.stroke();
    pen.fillStyle="#91ecc0";
    pen.fillRect(18,193,348*Math.min(t/signalCut,1),5);
  }
  map.needsUpdate=true;
  const aspect=scene.camera.aspect;
  const wide=aspect>1.15;
  const distance=wide ? Math.max(1.1,2.15/aspect) : Math.max(.8,.77/aspect);
  scene.setPose(desk.x+(wide?0:-.96),desk.z+.1+distance,0,0,1.58);
  scene.update(dt);
  scene.render();
}
