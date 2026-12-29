import { GLASS_MS } from "../../shared/intro";
﻿import * as T from "three";
import { LAB, RISE, MONSTER_SPAWN } from "../../shared/map";
import { batchHospital } from "./hospital";
import { orderly } from "./characters";
import { ease, pulse } from "./animation";
import { playEffect } from "./audio";
import { options } from "./preferences";
import type { HospitalScene } from "./scene";

// Se usa el mismo decorado para la fuga y para la sala visitable.
function buildLab(room:T.Object3D,playable:boolean){
  const unit=new T.BoxGeometry();
  const tube=new T.CylinderGeometry(.5,.5,1,12);
  const materials=new Map<string,T.Material>();
  const maps:T.CanvasTexture[]=[];
  function paint(hex:number,lit=false){
    const key=hex+"-"+lit;
    if(!materials.has(key))materials.set(key,lit?new T.MeshBasicMaterial({color:hex}):new T.MeshLambertMaterial({color:hex}));
    return materials.get(key)!;
  }
  const steel=paint(0x415961),black=paint(0x101d24),tile=paint(0x829999),white=paint(0xd6ebe3);
  const amber=paint(0xe69c3c),red=paint(0xff4024,true),led=paint(0xa7fff5,true);
  function box(x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material,parent:T.Object3D=room,geo:T.BufferGeometry=unit){
    const mesh=new T.Mesh(geo,m);
    mesh.scale.set(w,h,d);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  function panel(title:string,sub:string,color:string,graph=false){
    const c=document.createElement("canvas");
    c.width=768;c.height=240;
    const p=c.getContext("2d")!;
    p.fillStyle="#071418";p.fillRect(0,0,768,240);
    p.fillStyle=color;p.fillRect(0,0,12,240);
    p.font="bold 39px monospace";p.fillText(sub,42,60);
    p.font="bold 74px monospace";p.fillText(title,39,156,685);
    p.fillRect(42,194,684,3);
    if(graph){
      p.fillStyle="#0b2020";p.fillRect(22,70,740,170);
      p.strokeStyle=color;p.lineWidth=7;p.beginPath();
      for(let i=30;i<760;i++){
        const t=i%150;
        p.lineTo(i,157+3*Math.sin(i*.15)-66*pulse(t,43,52,60)+37*pulse(t,58,66,76)-14*pulse(t,82,98,116));
      }
      p.stroke();
    }
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;maps.push(map);
    const mat=new T.MeshBasicMaterial({map});
    materials.set(title,mat);
    return mat;
  }
  const scope=panel("ECG","ECG   /   138 BPM","#55ffce",true);
  const hazard=panel("SUJETO 01","BIOSEGURIDAD   /   04","#ffad69");
  const center=playable?2:5, length=playable?12:20;
  box(0,-.12,center,11,.22,length,steel);
  box(0,4.5,center,11,.12,length,black);
  const back=new T.Group();
  if(!playable)room.add(back);
  box(0,2.2,-4.1,11,4.5,.15,tile,back);
  box(0,3.59,.01,3.62,.82,.1,panel("LABORATORIO 02","AISLAMIENTO   /   NIVEL -2","#c1f7ed"));
  box(0,.05,-1.9,3.6,.1,4,black);
  box(0,.105,-.07,3.28,.03,.09,led);
  box(0,3.14,-1.93,3.56,.16,4.1,steel);
  box(0,3.04,-1.6,2.5,.04,.5,led);
  for(let i=-4;i<=4;i++){
    box(i,0,center,.015,.008,length,black);
    box(i,2.1,-4,.014,4.2,.02,steel,back);
  }
  for(const y of [.47,.94,1.41,1.88,2.35,2.82])box(0,y,-4,9,.012,.02,steel,back);
  const gates:T.Group[]=[];
  for(const s of [-1,1]){
    box(5*s,2.18,center,.2,4.5,length,tile);
    box(1.59*s,.001,4,.07,.01,8,amber);
    box(s*1.71,1.58,-.05,.19,3.16,.22,steel);
    box(s*1.59,1.57,.064,.035,2.9,.02,led);
    box(s*1.64,1.58,-3.7,.13,3.16,.15,black);
    for(let i=0;i<5;i++){
      box(s*(2.05+i*.32),2.18,-3.7,.18,4.4,.18,i===1?amber:steel,room,tube);
      box(s*1.72,.046,.03+i*.17,.23,.06,.07,amber).rotation.y=s*.64;
    }
    for(let z=-2;z<=(playable?8:12);z+=2){
      box(0,0,z,10,.008,.021,black);
      box(4.8*s,1.27,z,.12,.25,2,steel);
      box(4.67*s,2.22,z,.27,4.45,.2,black);
      box(4.77*s,3.6,z,.15,.11,2,led);
      box(3*s,4.22,z,.23,.21,2,steel);
    }
    // Botellas de presión, válvulas y consolas de constantes vitales.
    for(let i=0;i<2;i++){
      const x=s*(3.93+.47*i);
      box(x,1,-1,.42,2,.42,i?white:steel,room,tube);
      box(x,1.69,-1,.43,.19,.43,amber,room,tube);
      box(x,2.1,-1,.13,.2,.13,steel,room,tube);
      box(x,2.23,-1,.29,.05,.29,red,room,tube);
    }
    const x=s*2.77;
    box(x,.5,0,1.52,1,.89,steel);
    for(let j=0;j<3;j++)box(x,.2+j*.27,.45,1.42,.24,.03,black);
    box(x,1.04,0,1.68,.09,1,white);
    box(x,1.36,-.18,.12,.61,.16,black);
    box(x,1.8,-.18,1.43,.85,.12,black);
    box(x,1.8,-.11,1.36,.72,.02,s<0?scope:hazard);
    for(let j=0;j<6;j++)box(x-.52+.14*j,1.1,.26,.1,.054,.16,j===1?red:black);
    box(s*3.26,2.2,8,3.5,4.4,.28,steel);
    box(s*1.67,1.68,7.74,.16,3.34,.14,red);
    const gate=new T.Group();room.add(gate);gates.push(gate);
    box(.75*s,1.62,8,1.5,3.24,.19,tile,gate);
    box(s*.08,1.62,7.88,.14,3.24,.09,black,gate);
    box(s*.81,1.89,7.88,.82,.52,.06,black,gate);
    box(s*.81,1.89,7.84,.7,.4,.04,steel,gate);
    box(s*.74,1.17,7.87,1.43,.14,.08,amber,gate);
    if(playable)continue;
    box(s*1.56,1.85,11.6,.1,3.7,7,steel);
    for(let j=0;j<4;j++)box(s*1.48,1.86,9+j*1.5,.05,3.67,.06,led);
  }
  box(0,3.85,8,4,1.3,.3,black);
  box(0,3.8,7.81,3.36,.92,.04,panel("GENERADOR","SUBIR   /   NIVEL -1","#ffb488")).rotation.y=Math.PI;
  if(!playable)box(0,1.84,14.7,3.2,3.68,.05,black);
  else {
    // Restos del cristal tras la fuga. La puerta queda abierta para ambos roles.
    for(let i=0;i<32;i++){
      const angle=i*2.4;
      box(Math.cos(angle)*1.4,.017,.35+(i%9)*.27,.055+i%3*.055,.018,.048,i%6?tile:led).rotation.y=angle;
    }
  }
  return {back,gates,unit,tube,maps,materials,box,led,tile};
}

export function addLaboratory(scene:T.Scene){
  const lab=new T.Group();
  const {back,gates,unit,led}=buildLab(lab,true);
  // Las hojas móviles se montan después de agrupar la geometría estática.
  const seal=new T.Group();
  for(const [i,gate] of gates.entries()){
    const x=i ? .75 : -.75;
    const pivot=new T.Vector3(x,1.62,8);
    for(const part of gate.children)part.position.sub(pivot);
    gate.position.set(x,1.62,0);
    seal.add(gate);
  }
  seal.rotation.y=Math.PI/2;
  seal.position.set(LAB.landing,-2*RISE,LAB.z);
  seal.visible=false;
  lab.rotation.y=Math.PI/2;
  lab.position.set(LAB.chamber,-2*RISE,LAB.z);
  back.rotation.copy(lab.rotation);
  back.position.copy(lab.position);
  scene.add(lab);
  const shards=new T.InstancedMesh(unit,led,46);
  shards.position.set(LAB.chamber,-2*RISE,LAB.z);
  shards.visible=false;
  shards.frustumCulled=false;
  const piece=new T.Object3D();
  for(let i=0;i<shards.count;i++)shards.setColorAt(i,new T.Color(i%4?0x709db5:0xfaffff));
  let glassAge=Infinity,impactAge=Infinity,damage=0;
  let closed=false,age=Infinity;
  return {
    back,seal,shards,
    shatter(){glassAge=0;shards.visible=true;},
    strike(hits:number){
      if(!closed || damage===hits)return;
      damage=hits;impactAge=0;
    },
    sync(shut:boolean){
      if(shut===closed)return;
      closed=shut;
      age=shut?Infinity:-.11;
      damage=0;impactAge=Infinity;
      if(shut){glassAge=Infinity;shards.visible=false;}
      seal.visible=true;
      gates.forEach((g,i)=>{
        g.position.set(i ? .75 : -.75,1.62,0);
        g.rotation.set(0,0,0);
      });
    },
    update(dt:number){
      if(shards.visible){
        glassAge+=dt;
        const a=glassAge;
        shards.visible=a<1.35;
        for(let i=0;i<shards.count;i++){
          const dx=Math.cos(i*2.4),dy=Math.sin(i*2.4);
          const y=1.6+dy*1.25+a*(1.6+dy*2)-4.9*a*a;
          piece.position.set(a*(.9+i%7*.49),Math.max(.025,y),dx*(.93+a*1.4));
          piece.rotation.set(i+a*5,a*8,dx+a*11);
          piece.scale.set(.009,.044+i%5*.037,.025+i%4*.02).multiplyScalar(1-ease(a,.68,1.35));
          piece.updateMatrix();
          shards.setMatrixAt(i,piece.matrix);
        }
        shards.instanceMatrix.needsUpdate=true;
      }
      if(!seal.visible)return;
      if(closed){
        if(impactAge<.57){
          impactAge+=dt;
          const hit=pulse(impactAge,.075,.15,.46);
          gates.forEach((g,i)=>{
            const s=i?1:-1;
            g.position.set(s*(.75+.034*damage+.045*hit),1.62,.15*hit);
            g.rotation.y=s*(.043*damage+.14*hit);
          });
        }
        return;
      }
      age+=dt;
      if(age<0)return;
      if(age>=.52){seal.visible=false;return;}
      gates.forEach((g,i)=>{
        const side=i?1:-1;
        g.position.set(side*(.75+age*2.35),1.62+age*(1.1-5*age),age*6);
        g.rotation.set(-age*2.9,side*age*4,side*age*1.6);
      });
    }
  };
}

export function createLabEscape(){
  const room=new T.Scene(), camera=new T.PerspectiveCamera(55,1,.05,36);
  room.background=new T.Color(0x040a0e);
  room.fog=new T.FogExp2(0x081519,.048);
  const actor=orderly();
  actor.group.rotation.y=Math.PI;
  room.add(actor.group);
  const labStart=room.children.length;
  const {unit,tube,maps,materials,box}=buildLab(room,false);
  batchHospital(room,labStart);
  const batches=room.children.filter((child):child is T.InstancedMesh=>child instanceof T.InstancedMesh);
  const lamp=new T.PointLight(0x84fff5,31,8),alarm=new T.PointLight(0xff3814,25,9);
  lamp.position.set(0,2.91,-.48);alarm.position.set(1,3.25,5.8);
  const key=new T.DirectionalLight(0xc2efff,1.48);key.position.set(2,3,5);
  room.add(lamp,alarm,key,new T.HemisphereLight(0xc9f6ff,0x385163,1.23));
  const pane=new T.MeshBasicMaterial({color:0x69e0f1,transparent:true,opacity:.12,depthWrite:false});
  const glass=box(0,1.58,0,3.18,2.93,.015,pane);
  const first=5.62,second=9.03,last=GLASS_MS/1000;
  // Cada golpe deja una estrella de fracturas que se ramifica desde la mano.
  function fracture(x:number,y:number,seed:number){
    const points:number[]=[];
    for(let i=0;i<12;i++){
      let a=i*Math.PI/6+seed,px=x,py=y;
      for(let j=0;j<5;j++){
        const length=.064+.073*(1+Math.sin(i*4+j+seed));
        a+=.38*Math.sin(7*i+2*j);
        const nx=px+length*Math.cos(a),ny=py+length*Math.sin(a);
        points.push(px,py,.025,nx,ny,.025);
        if(j%2)points.push(px,py,.026,px+.11*Math.cos(a+.76),py+.11*Math.sin(a+.76),.026);
        px=nx;py=ny;
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(points,3));
    const lines=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0xc7faff}));
    room.add(lines);
    return lines;
  }
  const cracks=[fracture(.42,1.65,.2),fracture(-.4,1.63,.6)];
  let previous=-1;
  function render(scene:HospitalScene,time:number){
    const t=Math.min(time,last);
    const crossed=(at:number)=>previous<at && t>=at && t-at<.45;
    const steady=!options.flicker;
    const hit=pulse(t,first-.04,first,first+.28)+pulse(t,second-.04,second,second+.28);
    const retreat=pulse(t,10.1,12.7,14);
    const advance=.445*(ease(t,2.75,3.7)+ease(t,3.55,4.62));
    const distance=2.05-advance+.26*retreat-.12*hit+(LAB.chamber-MONSTER_SPAWN.x-1.16)*ease(t,13.55,last);
    actor.group.position.set(0,.1,-distance);
    actor.escapePose(t,distance,first,second,last);
    if(crossed(1.85)||crossed(11.08))playEffect("distantScare");
    if(crossed(3.66)||crossed(4.58))playEffect("steps");
    if(crossed(first)||crossed(second))playEffect("glassHit");
    if(crossed(10.38))playEffect("alarm");
    previous=t;
    cracks.forEach((line,i)=>{
      const age=t-(i?second:first);
      line.visible=age>=0;
      line.geometry.setDrawRange(0,2*Math.floor(84*ease(age,0,.17)));
    });
    glass.position.z=.038*hit;
    pane.opacity=.085+.13*hit;
    lamp.intensity=27+3*Math.sin(t*1.75);
    alarm.intensity=steady?12:8+14*ease(t,7,12)+14*hit;
    const dolly=ease(t,.15,5.34),pull=ease(t,8.8,11.9);
    const kick=steady?0:hit*.064*Math.sin(69*t);
    camera.aspect=scene.camera.aspect;
    camera.fov=52+Math.max(0,1-camera.aspect)*43+5*pull;
    camera.updateProjectionMatrix();
    camera.position.set(1.12-1.88*dolly+1.32*ease(t,5.5,9.1)-.53*pull,
      1.32+.48*dolly-.22*pull+kick,5.04-3.49*dolly+1.61*pull+.17*hit-1.71*ease(t,12.8,last));
    camera.lookAt(.09*Math.sin(t*1.16),1.32+.47*ease(t,0,3.6)-.15*pull,-distance+.28);
    scene.renderer.render(room,camera);
  }
  return {render,dispose(){
    for(const batch of batches)batch.dispose();
    new Set([unit,tube,...batches.map(batch=>batch.geometry)]).forEach(g=>g.dispose());
    actor.dispose();pane.dispose();
    for(const line of cracks){line.geometry.dispose();line.material.dispose();}
    materials.forEach(m=>m.dispose());maps.forEach(m=>m.dispose());
  }};
}
