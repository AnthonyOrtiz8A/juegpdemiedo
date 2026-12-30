import * as T from "three";
import {orderly,survivor} from "./characters";
import {getScene} from "./runtime";
import {collapse} from "./collapse";
import {options} from "./preferences";
import type {Evacuee,EscapeRoute} from "../../shared/book";

export type Ending=EscapeRoute|"failed"|"lost"|"abandoned";
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
function ease(x:number){x=clamp(x);return x*x*(3-2*x);}
const dark=0x10191d,steel=0x39494b,white=0xc2d2c9,red=0xff4024,amber=0xffb459;
const motion={hidden:false,injured:false,carrying:null,carriedBy:null,pitch:0,crouching:false,exhausted:true,sprint:true};

// La cámara mantiene el mismo encuadre en el lienzo panorámico en todos los dispositivos.
export function createStage(kind:Ending,people:Evacuee[]){
  const renderer=getScene().renderer;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,2,.05,100);
  const materials=new Map<number,T.Material>(),geometries=new Set<T.BufferGeometry>();
  const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,16,10);
  const animated:((t:number)=>void)[]=[];
  function mesh(geo:T.BufferGeometry,color:number,x:number,y:number,z:number,parent:T.Object3D=scene){
    geometries.add(geo);
    let mat=materials.get(color);
    if(!mat){
      mat=[red,amber,white].includes(color)?new T.MeshBasicMaterial({color}):new T.MeshLambertMaterial({color});
      materials.set(color,mat);
    }
    const obj=new T.Mesh(geo,mat);
    obj.position.set(x,y,z);parent.add(obj);return obj;
  }
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,parent:T.Object3D=scene){
    const m=mesh(cube,color,x,y,z,parent);m.scale.set(w,h,d);return m;
  }
  const sky=document.createElement("canvas");sky.width=880;sky.height=440;
  const ctx=sky.getContext("2d")!;
  const texture=new T.CanvasTexture(sky);
  texture.colorSpace=T.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  scene.background=texture;
  const gradient=ctx.createLinearGradient(0,0,0,330);
  gradient.addColorStop(0,"#061021");gradient.addColorStop(.54,"#607c87");gradient.addColorStop(.85,"#ffa078");gradient.addColorStop(1,"#252f30");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,880,440);
  for(let i=0;i<62;i++){
    const y=225+Math.sin(i*11)*25;
    ctx.fillStyle="#20313d";ctx.fillRect(i*15,y,17,220);
    ctx.fillStyle="#deb880";ctx.fillRect(i*15+6,y+7,3,3);
  }
  const air=kind==="air",drain=kind==="drain",core=kind==="core";
  const failure=kind==="lost"||kind==="failed";
  const corridor=failure || kind==="abandoned";
  const key=new T.DirectionalLight(drain?0xb5f8ff:0xffdeba,2.1);
  key.position.set(4,5,4);
  const rim=new T.DirectionalLight(core?0xff622c:0x9fdfff,2.8);
  rim.position.set(-3,4,-5);
  scene.add(key,rim,new T.HemisphereLight(0xd5e8ff,0x887e7a,1.5));
  if(!core)box(drain?0x1d4245:0x232e32,0,-.11,0,40,.2,35);
  const glow=new T.PointLight(red,12,8);
  glow.position.set(0,2.5,-2);scene.add(glow);
  if(core){
    const explode=collapse(ctx);
    animated.push(t=>{explode(t);texture.needsUpdate=true;rim.intensity=2+5*ease((t-1.5)*3);});
  }else if(air){
    const heli=new T.Group(),rotor=new T.Group(),tail=new T.Group();
    scene.add(heli);heli.add(rotor,tail);
    const shell=0x52655b;
    const part=(c:number,x:number,y:number,z:number,w:number,h:number,d:number)=>box(c,x,y,z,w,h,d,heli);
    for(const side of [-1,1]){
      part(dark,0,.1,side*.83,4.6,.1,.11);
      for(const x of [-1.35,1.35])part(steel,x,.31,side*.8,.09,.5,.08);
      part(white,1.48,1.17,side*1.03,.7,.17,.03);
      part(white,1.48,1.17,side*1.03,.17,.68,.03);
      box(amber,side*4,.006,0,.1,.02,9);
      box(white,side*.94,.012,0,.32,.02,3);
      for(let i=-3;i<=3;i++)box(red,side*5,.13,i*1.5,.16,.2,.16);
    }
    box(white,0,.012,0,1.8,.02,.32);
    part(shell,0,1.53,0,3.9,2.08,2);
    mesh(sphere,shell,1.86,1.5,0,heli).scale.set(1.4,1.03,1);
    mesh(sphere,0x10222e,2,1.78,.04,heli).scale.set(1.21,.72,1);
    part(shell,2.21,1.77,.99,.08,1.26,.06).rotation.z=.32;
    part(dark,0,1.49,1.01,1.65,1.95,.04);
    part(amber,0,2.43,1.05,1.59,.04,.04);
    const door=part(shell,-1.67,1.5,1.07,1.66,1.96,.06);
    part(shell,-3.68,2,0,4.3,.44,.48).rotation.z=-.17;
    part(shell,-5.65,2.7,0,.54,1.69,.19).rotation.z=.29;
    part(red,-5.86,3.53,0,.25,.12,.18);
    part(steel,0,2.76,0,2,.35,1.1);part(dark,0,3,0,.18,.64,.18);
    rotor.position.y=3.26;tail.position.set(-5.58,2.55,.28);
    for(let i=0;i<2;i++){
      box(dark,0,0,0,11,.045,.18,rotor).rotation.y=i*Math.PI/2;
      box(dark,0,0,0,1.58,.09,.05,tail).rotation.z=i*Math.PI/2;
    }
    animated.push(time=>{
      const t=time-(duration-6.4);
      const lift=Math.max(0,t-4);
      rotor.rotation.y=time*24;tail.rotation.z=time*32;
      door.position.x=-1.67*(1-ease((t-3.5)*2));
      heli.position.set(.45*lift*lift,.05+.39*lift*lift,-2-lift*lift);
      heli.rotation.z=-.1*ease(lift);
    });
  }else if(drain){
    scene.fog=new T.Fog(0x0b282c,9,24);
    // Boca del colector y muros de contención en el canal exterior.
    for(const side of [-1,1]){
      box(0x273237,side*7,1.45,-1.44,8,3,.72);
      box(steel,side*7,2.95,-1.38,8.2,.17,1);
      for(let j=0;j<5;j++){
        box(dark,side*(3.5+1.45*j),1.4,-1.04,.2,3,.2);
        box(amber,side*(3.5+1.45*j),2.36,-.92,.22,.13,.16);
      }
      box(steel,side*3.7,.13,3,.8,.43,8.4);
    }
    const arch=new T.TorusGeometry(3,.21,7,28,Math.PI);
    for(let i=0;i<10;i++){
      const z=-1-i*2;
      mesh(arch,steel,0,0,z);
      for(const side of [-1,1]){
        box(0x804832,side*2.65,.65,z,.25,.26,2.02);
        box(amber,side*2.5,1.26,z,.08,.2,.16);
      }
    }
    const pipe=mesh(new T.CylinderGeometry(3.12,3.12,20,32,1,true),0x182428,0,0,-10);
    pipe.rotation.x=Math.PI/2;pipe.material.side=T.DoubleSide;
    box(dark,0,1,-19,7,5,.5);
    const gate=box(steel,0,1.6,-.7,6,3.25,.15);
    for(let i=-4;i<=4;i++)box(0x986339,i*.62,0,.55,.45,.045,.15,gate);
    animated.push(t=>gate.position.y=1.6+4.4*ease(t/1.52));
    for(let i=0;i<38;i++){
      const stripe=box(i%4?0x376062:0x658384,Math.sin(i*36)*6,.003,0,.12+i%6*.12,.005,.03);
      animated.push(t=>stripe.position.z=(i*2.73+t*1.45)%12-5);
    }
  }else if(corridor){
    scene.background=new T.Color(0x050909);
    for(const side of [-1,1]){
      box(steel,side*2,1.7,-2,.12,3.5,22);
      box(0x181c20,side*1.9,1,-2,.15,.12,22);
    }
    box(dark,0,3.5,-2,4,.2,22);
    for(let i=0;i<7;i++){
      const z=5-2.8*i;
      box(kind==="failed"?red:white,0,3.35,z,1.8,.05,.3);
      for(const side of [-1,1])box(dark,1.88*side,1.3,z,.16,2.6,1.55);
    }
    key.color.set(failure?0xff4931:0xc3dfd8);
    animated.push(t=>{
      glow.position.z=t-3;
      key.intensity=failure?.6+ease((t-3)/2):1.6;
      if(options.flicker && failure)glow.intensity=10+8*Math.sin(t*9);
    });
  }else{
    for(const side of [-1,1]){
      box(steel,side*6.6,3,-4,9,9,.5);
      box(white,side*3.35,.006,2,.1,.01,12);
      for(let i=0;i<5;i++){
        box(0x13212b,side*(3.2+i*1.64),2,-3.7,1.37,2,.12);
        box(amber,side*(3.2+i*1.64),2.94,-3.61,1.3,.05,.04);
      }
      const door=box(0x243a42,side*1.07,1.47,-3.43,2.15,3,.12);
      box(white,0,0,.6,.98,.032,.12,door);
      animated.push(t=>door.position.x=side*(1.07+2.1*ease(t/1.15)));
      for(let i=0;i<6;i++)box(0x697573,side*(.5+i),.003,1.2,.68,.012,1.7);
    }
    box(dark,0,5.5,-4,5,5,.55);
    box(red,0,3.94,-3.6,1.05,.32,.1);box(red,0,3.94,-3.6,.32,1.05,.1);
    box(white,0,3.04,-3.3,4.25,.085,.19);
    box(0x151d1e,0,1.5,-8,8,5,.2);
    animated.push(t=>glow.color.set(options.flicker && Math.sin(t*4)<0?0x366efe:red));
  }

  const ripples:T.Mesh[]=[];
  if(drain){
    const ring=new T.RingGeometry(.95,1,24);
    for(let i=0;i<12;i++){
      const wave=mesh(ring,0x698d90,0,.014,0);
      wave.rotation.x=-Math.PI/2;ripples.push(wave);
    }
  }
  const hunter=failure?orderly():null;
  if(hunter){scene.add(hunter.group);hunter.group.rotation.y=Math.PI;}
  const lamp=new T.MeshBasicMaterial();
  const size=6;
  const groups=Math.max(1,Math.ceil(people.length/size));
  const duration=6.4+(groups-1)*3.8;
  let batch=-1,actors:ReturnType<typeof survivor>[]=[];
  function clear(){
    for(const actor of actors){scene.remove(actor.group);actor.dispose();}
    actors=[];
  }
  // En salas grandes pasan por tandas. Solo se mantienen seis esqueletos en memoria.
  let shade:CanvasGradient|undefined;
  function draw(time:number,dt:number,output:CanvasRenderingContext2D){
    const page=Math.min(groups-1,Math.floor(time/3.8));
    const local=time-page*3.8;
    if(page!==batch){
      clear();batch=page;
      for(const wave of ripples)wave.visible=false;
      actors=people.slice(page*size,(page+1)*size).map(p=>{
        const actor=survivor(p.look,lamp);
        actor.beam.visible=actor.lamp.visible=false;
        scene.add(actor.group);
        return actor;
      });
    }
    for(const update of animated)update(time);
    if(hunter){
      const attack=ease((time-3.4)/1.9);
      hunter.group.position.set(0,0,-5+time*.95+4.9*attack);
      hunter.animate(time,dt,0,dt*(1+4*attack),attack>.02,false);
    }
    const lift=air?ease((time-duration+2.75)/2.7):0;
    camera.position.set(.36*Math.sin(time*.75),air?1.4+lift*2:1.27,air?8+lift*3:7.1+Math.min(1,time*.18));
    camera.lookAt(0,air?1.35+lift*2.35:core?1.16:1.12,0);
    const labels:{x:number;y:number;name:string}[]=[];
    actors.forEach((actor,i)=>{
      const offset=i-(actors.length-1)/2;
      const u=local-i*.095;
      let x=offset*.94,z=0,y=0,yaw=Math.PI,velocity=2.65;
      if(air){
        const pace=1.6/(3.45-(actors.length-1)*.37);
        const a=(local-i*.37)*pace;
        const board=ease((a-.94)/.66);
        x=Math.min(0,-4.8+3.65*a);
        z=2.1-1.23*clamp(a)-1.88*board;
        y=.58*board;yaw=-1.23*(1-ease((a-.93)/.45));
        actor.group.visible=a<1.55;
        velocity=3.75*pace;
      }else{
        const distant=core?-.65:-5.6;
        const run=clamp((u-(core?0:.3))/(core?3.45:4.1));
        const progress=1-(1-run)**1.45;
        z=distant+(3.45-distant)*progress-.15*Math.abs(offset);
        x*=core?1:.53+.47*progress;
        yaw+=offset*(.08+.14*ease((u-3)/1.4));
        velocity=(3.45-distant)*1.45*Math.sqrt(1-run)/(core?3.45:4.1);
        if(drain){
          y=-.12;
          for(let j=0;j<2;j++){
            const wave=ripples[2*i+j];
            const age=(time*1.8+i*.24+j*.5)%1;
            wave.visible=run>0 && run<1;
            wave.position.set(x+(j?-.16:.16),.014,z-age*.55*velocity);
            wave.scale.setScalar(.07+age*.49);
          }
        }
        if(core)actor.shadow.visible=false;
      }
      actor.group.position.set(x,y,z);actor.group.rotation.y=yaw;
      actor.animate(time,dt,-Math.sin(yaw)*velocity*dt,-Math.cos(yaw)*velocity*dt,
        {...motion,sprint:velocity>2.1,crouching:air && z<.75},0,0,null);
      if(actor.group.visible && (air?z>.25:core || z>-.9)){
        const p=new T.Vector3(x,y+1.97,z).project(camera);
        labels.push({x:(p.x+1)*440,y:(1-p.y)*220,name:people[page*size+i].name});
      }
    });
    renderer.render(scene,camera);
    output.drawImage(renderer.domElement,0,0,880,440);
    if(!shade){
      shade=output.createRadialGradient(440,210,158,440,210,490);
      shade.addColorStop(0,"#00000000");shade.addColorStop(1,"#03090ed4");
    }
    output.fillStyle=shade;output.fillRect(0,0,880,440);
    output.font="bold 14px monospace";output.textAlign="center";
    const spacing=labels.reduce((limit,p,i)=>i?Math.min(limit,Math.abs(p.x-labels[i-1].x)):limit,104);
    for(const {x,y,name} of labels){
      const width=Math.min(Math.max(32,spacing-4),output.measureText(name).width+14);
      if(x<width/2 || x>880-width/2)continue;
      output.fillStyle="#031113ce";output.fillRect(x-width/2,y-16,width,22);
      output.fillStyle="#edfff7";output.fillText(name,x,y,width-10);
    }
    const cut=Math.min(page>0?local:1,page<groups-1?3.8-local:1);
    if(cut<.22){
      output.fillStyle="rgba(2,6,9,"+(1-ease(cut/.22))+")";output.fillRect(0,0,880,440);
    }
  }
  return {duration,draw,dispose(){
    clear();hunter?.dispose();lamp.dispose();texture.dispose();
    for(const geo of geometries)geo.dispose();
    for(const mat of materials.values())mat.dispose();
  }};
}
