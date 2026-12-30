import * as T from "three";
import {cargoParts, airParts, pumpParts, safeClues, sluiceWheels, DRAIN_END, DRAIN_MS, centralZ, CORE, PSY, ROOF, BIO, zone, gates, flights, stairWalls, RUN, BIO_Z, HALF_STAIR, type ExpansionView, stations, extensionWalls} from "../../shared/expansion";
import {stationAt, floorY, RISE, DOORS, doorKey} from "../../shared/map";
import {batchHospital} from "./hospital";

type Mat=T.Material;
type Skin=number|Mat;
const unit=new T.BoxGeometry(), barrel=new T.CylinderGeometry(1,1,1,16);
const sphere=new T.SphereGeometry(1,16,10);
const steel=0x46535a, dark=0x18232a, cream=0xd5cfb6, brass=0xc78338;
const materials=new Map<number,Mat>();
function paint(c:Skin){
  if(typeof c!=="number")return c;
  if(!materials.has(c))materials.set(c,new T.MeshLambertMaterial({color:c}));
  return materials.get(c)!;
}
const lit=(color:number)=>new T.MeshBasicMaterial({color});
const mint=lit(0x87ffe4),amber=lit(0xffb664),red=lit(0xff4936),ice=lit(0xd6edff);
function draw(root:T.Object3D){
  function mesh(g:T.BufferGeometry,c:Skin,x:number,y:number,z:number,w:number,h:number,d:number){
    const m=new T.Mesh(g,paint(c));m.position.set(x,y,z);m.scale.set(w,h,d);root.add(m);return m;
  }
  const box=(c:Skin,x:number,y:number,z:number,w:number,h:number,d:number)=>mesh(unit,c,x,y,z,w,h,d);
  const cyl=(c:Skin,x:number,y:number,z:number,r:number,h:number)=>mesh(barrel,c,x,y,z,r,h,r);
  const oval=(c:Skin,x:number,y:number,z:number,w:number,h:number,d:number)=>mesh(sphere,c,x,y,z,w,h,d);
  function sign(text:string,x:number,y:number,z:number,w:number,angle=0,color="#b1f5df"){
    const canvas=document.createElement("canvas");canvas.width=512;canvas.height=112;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#0f1d20";ctx.fillRect(0,0,512,112);
    ctx.fillStyle=color;ctx.fillRect(0,0,512,5);ctx.fillRect(0,107,512,5);
    ctx.font="bold 57px Arial";ctx.textAlign="center";ctx.fillText(text,256,77,482);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const m=mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({map,side:T.DoubleSide}),x,y,z,w,w*.219,1);
    m.rotation.y=angle;return m;
  }
  return {box,cyl,oval,sign,mesh};
}

// Las baldosas, juntas y arañazos se hornean una vez por planta.
function finish(base:string,edge:string,times:number,padded=false){
  const canvas=document.createElement("canvas");canvas.width=canvas.height=256;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle=base;ctx.fillRect(0,0,256,256);
  for(let i=0;i<3600;i++){
    ctx.fillStyle=i%2?"#00000012":"#ffffff0c";
    ctx.fillRect(Math.random()*256,Math.random()*256,1+Math.random()*5,1+Math.random()*2);
  }
  for(let x=0;x<256;x+=64)for(let y=0;y<256;y+=64){
    if(padded){
      const g=ctx.createRadialGradient(x+31,y+25,3,x+32,y+32,40);
      g.addColorStop(0,"#ffffff2a");g.addColorStop(.72,"#00000008");g.addColorStop(1,"#0000008a");
      ctx.fillStyle=g;ctx.fillRect(x,y,64,64);
      ctx.fillStyle=edge;ctx.fillRect(x+30,y+30,4,4);
    }
    ctx.strokeStyle=edge;ctx.strokeRect(x,y,64,64);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(times,times);
  return new T.MeshLambertMaterial({map});
}

function helicopter(){
  const craft=new T.Group(),rotor=new T.Group(),tail=new T.Group();
  const {box,oval,cyl,sign}=draw(craft);
  const shell=0xd4dccd,glass=0x142837;
  oval(shell,0,1.52,0,1.45,1.29,2.77);
  oval(glass,0,1.82,1.15,1.38,1.02,1.86);
  oval(0xcc452c,0,1.02,.4,1.43,.62,2.42);
  box(shell,0,2.21,2.69,.09,1.25,.1).rotation.x=-.5;
  for(const s of [-1,1]){
    box(steel,s*.96,.2,0,.13,.16,5);
    for(const z of [-1.15,1.15])box(steel,s*.94,.55,z,.13,.85,.12).rotation.z=s*.2;
    box(glass,s*1.375,1.78,-.46,.055,.85,1.13);
    box(0xce442c,s*1.41,1.12,-.41,.06,.28,1.67);
    sign("RESCATE",s*1.46,1.1,-.43,1.16,s*Math.PI/2);
    oval(s>0?red:mint,s*1.48,1.39,0,.1,.09,.09);
    oval(ice,s*.57,1.21,2.62,.16,.14,.16);
  }
  oval(shell,0,2.7,-.55,.77,.52,1.7);
  cyl(steel,0,3.22,0,.12,.77);
  box(shell,0,2,-4.3,.49,.48,5.6).rotation.x=.14;
  box(0xca3a2c,0,2.96,-6.78,.19,2.13,.86).rotation.x=-.26;
  box(shell,0,2.45,-5.82,2.6,.1,.51);
  rotor.position.y=3.62;tail.position.set(.29,3,-6.85);
  for(const dir of [0,Math.PI/2]){
    draw(rotor).box(dark,0,0,0,.22,.052,12.6).rotation.y=dir;
    draw(tail).box(steel,0,0,0,.09,.12,1.89).rotation.x=dir;
  }
  craft.add(rotor,tail);
  return {craft,rotor,tail};
}

// El mismo equipo se ve en el punto de recogida y una vez instalado en la central.
function radioEquipment(id:string,b:ReturnType<typeof draw>){
  if(id==="fuel"){
    b.box(0xc14623,0,.5,0,.69,.92,.39);
    for(const s of [-1,1]){
      b.box(dark,s*.19,1.01,0,.075,.2,.15);
      for(const d of [-1,1])b.box(0xed7940,0,.52,d*.2,.066,.76,.03).rotation.z=s*.79;
    }
    b.box(dark,0,1.1,0,.45,.07,.15);
    b.cyl(steel,-.275,1,0,.086,.115);
    b.box(amber,0,.8,0,.71,.065,.41);
  }else if(id==="transceiver"){
    b.box(0x475747,0,.29,0,.96,.54,.48);
    b.box(dark,0,.29,0,.88,.46,.53);
    b.box(mint,.11,.38,0,.38,.106,.54);
    b.box(steel,0,.6,0,.62,.06,.1);
    for(const s of [-1,1]){
      b.box(brass,s*.29,.56,0,.045,.12,.09);
      b.cyl(steel,s*.29,.19,0,.074,.6).rotation.x=Math.PI/2;
    }
    for(let i=0;i<5;i++)b.box(steel,-.34+.046*i,.37,0,.02,.13,.54);
    b.cyl(dark,-.39,.85,0,.021,.64);
    b.cyl(amber,-.39,1.17,0,.03,.05);
  }else{
    b.cyl(dark,0,.08,0,.23,.16);
    b.cyl(steel,0,.85,0,.04,1.64);
    const band=id==="antenna-a"?amber:mint;
    for(const h of [.32,1.56])b.cyl(band,0,h,0,.058,.12);
    for(let j=0;j<4;j++){
      b.cyl(cream,0,.67+j*.22,0,.025,1.02-j*.16).rotation.z=Math.PI/2;
      b.box(dark,0,.67+j*.22,0,.115,.086,.11);
    }
  }
}

const rim=new T.TorusGeometry(.37,.05,7,28);
function handwheel(b:ReturnType<typeof draw>,color:number){
  b.mesh(rim,color,0,0,0,1,1,1);
  for(let i=0;i<3;i++)b.box(color,0,0,0,.73,.05,.055).rotation.z=i*Math.PI/3;
  b.cyl(steel,0,0,0,.108,.26).rotation.x=Math.PI/2;
  b.cyl(brass,0,0,.14,.064,.04).rotation.x=Math.PI/2;
  b.cyl(amber,0,.37,.09,.045,.18).rotation.x=Math.PI/2;
}

// Tramos de tubería, marcas de nivel y charcos en las galerías tras el drenaje.
function galleries(b:ReturnType<typeof draw>){
  const {box,cyl,sign}=b;
  const pool=new T.MeshPhongMaterial({color:0x1a626e,specular:0x94d4d9,transparent:true,opacity:.72,depthWrite:false});
  for(const [x,z,w,d] of [[-5,-38,12,3.2],[6,-41.5,11,2.5],[-3,-44.5,15,2.4],[1,-48,14,3.4],[-7,-52,8,5]]){
    box(pool,x,.095,z,w,.14,d);
    for(let i=-3;i<=3;i++)box(steel,x+i*.15,.05,z,.08,.08,d);
  }
  for(const [x,z,width] of [[0,-40,14],[5,-43,14],[-4,-46,16],[3.5,-50,17]]){
    for(const side of [-1,1]){
      const front=z+side*.42;
      cyl(steel,x,2.68,front,.16,width).rotation.z=Math.PI/2;
      cyl(brass,x,3.02,front,.092,width).rotation.z=Math.PI/2;
      for(let dx=-width/2+.6;dx<width/2;dx+=3.1){
        box(steel,x+dx,3.21,front,.09,1.53,.24);
        cyl(dark,x+dx,2.68,front,.21,.13).rotation.z=Math.PI/2;
        box(brass,x+dx,.86,front-side*.15,1.4,.08,.04);
      }
    }
    for(const side of [-1,1]){
      const edge=x+side*(width/2-.21);
      cyl(steel,edge,1.33,z+.42,.16,2.7);
      for(const y of [.4,2.34])cyl(brass,edge,y,z+.42,.19,.09);
      box(amber,edge,1.56,z+.59,.07,.55,.04);
    }
  }
  for(const x of [-11.5,11.5]){
    cyl(steel,x,3.36,-45,.24,18).rotation.x=Math.PI/2;
    for(const z of [-37,-41.5,-44.5,-48,-52]){
      box(dark,x,2.22,z,.71,.36,.48);
      box(mint,x,2.16,z,.75,.13,.38);
      for(let i=0;i<8;i++)box(i%2?cream:brass,x-Math.sign(x)*.1,.24+.14*i,z,.04,.066,i%2?.22:.37);
    }
  }
  sign("GALERÍAS   /   01",0,1.86,-39.73,2.64,0,"#ffce71");
  sign("RETORNO",9.4,1.8,-42.73,1.56,0,"#ffce71");
  box(steel,0,3.5,-55,4.05,1,.66);
  sign("COMPUERTA   /   02",0,3.48,-54.62,3.35);
  for(const side of [-1,1]){
    box(steel,side*2.11,1.5,-54.7,.28,3,.3);
    for(let i=0;i<9;i++)box(brass,side*2.11,.18+i*.32,-54.53,.235,.135,.04).rotation.z=side*.52;
    box(mint,side*1.76,1.5,-59.7,.13,3,.13);
  }
  sign("SALIDA",0,1.74,DRAIN_END+.24,2.22,0,"#afffd3");
}

// Los objetos móviles se crean una vez en el grupo global, aunque cambien de planta.
const sections=[0,BIO,PSY,ROOF,CORE];
const stationIndex=new Map(stations.map(s=>[s.id,s]));
const movable=new Set([...cargoParts,...safeClues].map(p=>p.id));
function build(section:number){
  const group=new T.Scene(),{box,cyl,oval,sign,mesh}=draw(group);
  const moving=new T.Group(),parts=draw(moving);
  const shutters=new Map<string,T.Group>(),devices=new Map<string,T.Group>();
  const signals=new Map<string,T.Mesh>();
  const wheels=new Map<number,T.Group>();
  const drawers=new Map<string,{tray:T.Group;handle:T.Mesh;z:number}>();
  const indicators=new Map<string,T.Mesh>(),installed=new Map<string,T.Group>();
  const roof=section===ROOF,psy=section===PSY,bio=section===BIO;
  const dz=bio || section===CORE?BIO_Z:0;
  const flight=roof?helicopter():undefined;
  let water:T.Mesh|undefined;
  if(section){
    const deck=section===CORE?finish("#513a34","#231e1e",8):psy?finish("#858573","#53574f",9):bio?finish("#35474a","#1e282a",9):finish("#536074","#333f51",6);
    const walls=section===CORE?0x53372f:psy?finish("#c9bc9d","#7c7562",1,true):bio?0x234448:0x445059;
    const len=bio?8-DRAIN_END:32,cz=8-len/2;
    box(deck,0,-.11,cz,24,.22,len);
    if(!roof)box(psy?0x6b695a:dark,0,4.1,cz,24,.2,len);
    for(const o of extensionWalls.filter(o=>zone(o.x)===section)){
      const x=o.x-section,z=o.z-dz;
      if(o.kind==="bed"){
        // Camas de aislamiento con correas y travesaños.
        box(dark,x,.51,z,2.94,.14,1.31);
        box(cream,x,.69,z,2.91,.25,1.27);
        box(0x69837c,x,.834,z,1.77,.07,1.29);
        box(0xe3dfcd,x+Math.sign(x)*1.06,.897,z,.61,.16,.96);
        for(const s of [-1,1]){
          box(0x5b3d2e,x+s*.62,.885,z,.112,.06,1.31);
          for(const t of [-1,1])cyl(steel,x+s*1.38,.57,z+t*.6,.045,1.1);
          box(steel,x+s*1.38,1.11,z,.085,.082,1.25);
        }
      }else if(o.kind==="drawer"){
        // Archivador esmaltado con tirador iluminado en el cajón registrable.
        box(0x324740,x,.51,z,o.w,1.02,o.d);
        box(cream,x,1.05,z,1.48,.07,.68);
        for(const side of [-1,1])box(steel,x+side*.65,.07,z,.08,.14,.55);
        for(const y of [.21,.51]){
          box(0x687f70,x,y,z+.316,1.34,.278,.046);
          box(brass,x,y,z+.37,.35,.043,.064);
          box(cream,x-.45,y,z+.35,.21,.075,.01);
        }
        box(dark,x,.82,z+.315,1.35,.3,.018);
        const tray=new T.Group(),b=draw(tray);
        tray.position.set(x,.82,z);
        b.box(0x596f61,0,0,.35,1.34,.29,.056);
        b.box(dark,0,-.12,.13,1.31,.035,.42);
        for(const side of [-1,1])b.box(steel,side*.64,-.034,.13,.032,.21,.42);
        const handle=b.box(amber,0,0,.41,.38,.054,.075);
        drawers.set(o.id,{tray,handle,z});
        moving.add(tray);
      }else if(o.kind==="wall"){
        const h=roof?1.05:4;
        const skin=bio && z<-17?0x111a1d:walls;
        box(skin,x,h/2,z,o.w,h,o.d);
        box(roof?steel:psy?0x405e56:dark,x,roof?1.1:.47,z,o.w+.06,roof?.12:.94,o.d+.06);
        box(roof?ice:psy?brass:bio && z<-17?dark:0xb4ce42,x,roof?.84:1,z,o.w+.08,.055,o.d+.08);
      }
    }
  }
  if(section===CORE){
    const heat=lit(0xff652d), ember=lit(0xffce6e);
    // Vasija central con blindaje segmentado, conductos y anillos de refrigeración.
    cyl(dark,0,2,-10,2.25,4);
    for(const y of [.24,.65,1.95,3.25,3.76]){
      cyl(steel,0,y,-10,2.55,.32);
      cyl(heat,0,y,-10,2.56,.055);
    }
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12, x=Math.sin(a),z=Math.cos(a);
      box(i%2?heat:brass,2.27*x,2,-10+2.27*z,.23,3,.13).rotation.y=a;
      if(i%2===0)cyl(steel,x*2.47,2,z*2.47-10,.095,3.98);
      box(amber,x*3.65,.014,z*3.65-10,.51,.025,.14).rotation.y=a;
    }
    for(const side of [-1,1]){
      for(const z of [-16,-6,3]){
        const x=side*8;
        box(0x2b2725,x,2,z,1.78,4,1.98);
        for(const k of [-1,0,1])cyl(k?steel:brass,x+k*.51,2,z+.85,.18,4);
        for(const y of [.4,2.8,3.3])box(y===2.8?heat:dark,x,y,z,1.9,.11,2.16);
        box(steel,x*.5,3.73,z,8,.34,.6);
        box(ember,x*.5,3.54,z,3.5,.035,.16);
      }
      for(let i=0;i<15;i++){
        const z=6-i*2;
        box(0x342c29,side*11.73,2,z,.34,3.95,.16);
        box(i%3?brass:heat,side*11.52,2,z,.09,2.85,.07);
        box(i%2?steel:amber,side*2.1,.015,z,.082,.012,1.9);
      }
    }
    sign("04    /    NÚCLEO",0,2.88,-7.41,3.54,0,"#ffae74");
    sign("PRESIÓN   CRÍTICA",0,2,-23.81,5,0,"#ff855c");
    for(let i=0;i<10;i++)box(heat,10.9-i,.02,0,.52,.024,.085);
    for(let i=0;i<10;i++)box(steel,0,.008,5-i,3,.014,.048);
  }
  if(psy){
    for(const s of [-1,1]){
      box(0x314c45,s*2.49,.009,-8,.14,.018,32);
      for(const [i,z] of [2,-7,-16].entries()){
        for(const a of [-1,1])box(0x44574d,s*3,1.39,z+a*1.19,.38,2.78,.12);
        box(0x43564b,s*3,3.36,z,.34,1.3,2.5);
        const name=s>0 && i===2?"ARCHIVO  Ψ":(s<0?"AISL. ":"SALA ")+"20"+(i*2+(s>0?2:1));
        sign(name,s*2.807,3.09,z,2.12,-s*Math.PI/2,"#ffe1ae");
        for(let n=-2;n<=2;n++)cyl(steel,s*3,3.65,z+n*.38,.034,.62);
        if(s===1 && i===2){
          for(const a of [-1,1]){
            box(0x46372b,7.65,1.48,z+a*3.93,7.69,2.96,.58);
            for(let j=0;j<5;j++){
              box(0x816049,7.65,.32+j*.55,z+a*3.55,7.8,.07,.79);
              for(let k=0;k<21;k++)box([0xb39763,0x655948,0x69776a][(k+j)%3],4.2+k*.34,.56+j*.55,z+a*3.6,.29,.42,.61);
            }
          }
        }else if(!(s>0 && i===0)){
          box(0x353c39,s*11.76,2.04,z,.12,1.48,2.54);
          for(let i=-3;i<=3;i++)box(steel,s*11.65,2.04,z+i*.32,.1,1.52,.04);
        }
      }
    }
    for(let z=4;z>=-21;z-=5){
      box(dark,0,3.88,z,2.3,.21,.46);
      for(const d of [-.12,.12])box(amber,0,3.751,z+d,2.11,.05,.056);
      box(0x45392d,0,3.45,z-2.3,6,.24,.32);
    }
    sign("PSIQUIATRÍA   /   02",0,3.05,1.69,3.26,0,"#ffdfa3");
    sign("ARCHIVO   →",0,3.05,-13.32,2.68,0,"#ffdfa3");
  }
  if(roof){
    const sky=new T.MeshBasicMaterial({color:0x101e37,side:T.BackSide,fog:false});
    mesh(sphere,sky,0,0,-6,69,69,69);
    oval(lit(0xffefd1),-16,19,-50,3.35,3.35,3.35);
    for(let n=0;n<45;n++){
      const a=n*2.4,r=32+10*Math.sin(n*7.3),x=Math.cos(a)*r,z=-7+Math.sin(a)*r,h=9+8*Math.cos(n*2.71);
      if(x< -15 && z>-26 && z<10)continue;
      box(0x10172a,x,h/2-7,z,4,h+8,4);
      for(let j=0;j<7;j++)box(j%3===0?amber:ice,x,h-3.95-j*1.7,z,4.03,.14,4.03);
      if(n%3===0)oval(red,x,h-2.9,z,.1,.1,.1);
    }
    const circle=mesh(new T.RingGeometry(5.48,5.78,64),lit(0xf0c362),0,.025,-14,1,1,1);
    circle.rotation.x=-Math.PI/2;
    for(const s of [-1,1]){
      box(cream,s*1.3,.03,-14,.63,.05,5);
      box(steel,s*7,.86,1,3.2,1.72,3.4);
      for(let n=0;n<12;n++)box(dark,s*7,.23+n*.115,2.73,2.8,.063,.11);
      cyl(dark,s*7,1.75,1,1.17,.06);
      for(const z of [-4,-10,-16,-22])box(ice,s*11.5,1.2,z,.16,.18,.16);
      for(let z=5;z>=-7;z-=2)box(0xefbb4f,s*1.88,.015,z,.1,.022,1.22);
    }
    box(cream,0,.03,-14,2.61,.05,.62);
    for(let n=0;n<16;n++)cyl(mint,6.17*Math.sin(n*Math.PI/8),.08,-14+6.17*Math.cos(n*Math.PI/8),.12,.15);
    for(let i=0;i<11;i++){
      cyl(i%2?cream:0xa73629,-9,i+.5,-18.6,.136,1);
      for(const s of [-1,1])box(steel,-9+s*(.65-i*.04),i+.5,-18.6,.069,1.085,.069).rotation.z=s*.042;
      box(steel,-9,i+.04,-18.6,1.36-i*.08,.07,.095);
    }
    for(const h of [5,8])oval(cream,-9,h,-18.25,.75,.7,.2);
    oval(red,-9,11.1,-18.6,.21,.21,.21);
    box(0x4b5e6e,10,1.48,-8,3,2.96,2);
    sign("BALIZAS   /   H",10,2.21,-6.93,2.72,0,"#ffaf81");
    moving.add(flight!.craft);
    flight!.craft.position.set(0,0,-14);
  }
  if(bio){
    sign("CONTENCIÓN    /    −3",0,3,1,4.2,0,"#b7ff6e").material.side=T.FrontSide;
    const acid=lit(0xb2fd57);
    const glass=new T.MeshBasicMaterial({color:0x7eff93,opacity:.19,transparent:true,depthWrite:false});
    for(const s of [-1,1]){
      for(const z of [-2,-10]){
        const x=s*4;
        cyl(glass,x,1.92,z,1.06,3.4);
        for(const y of [.32,3.61]){
          cyl(dark,x,y,z,1.15,.63);
          cyl(acid,x,y,z,1.16,.067);
        }
        for(const dir of [-1,1])cyl(steel,x+dir*.95,2,z,.074,3.54);
        oval(0x464d32,x,1.77,z,.47,.82,.41);
        oval(0x949c67,x-.18,2.57,z+.22,.33,.41,.35);
        for(const a of [-1,1]){
          box(0x535c3e,x+a*.49,1.77,z,.14,1.26,.21).rotation.z=.28*a;
          box(0x535c3e,x+a*.21,.98,z,.19,.83,.22).rotation.z=.2*a;
        }
        sign("S–"+(s<0?"1":"2")+(z===-2?"7":"9"),x,.47,z+1.16,.84);
      }
      for(let i=0;i<3;i++)cyl(i===1?brass:steel,s*(1.86+i*.32),3.69, -5,.11,25).rotation.x=Math.PI/2;
      for(let z=5;z>-16;z-=4)box(mint,s*1.6,3.914,z,.24,.08,1.9);
      cyl(steel,-8+s*.97,1.64,-12,.94,3.28);
      cyl(amber,-8+s*.97,2.29,-12,.96,.12);
      box(0x27404a,8+s*.8,.75,-5.04,1.2,1.5,1.1);
      cyl(0x696c60,8+s*.8,2.4,-5.04,.23,2.5);
    }
    // Túnel de servicio a la izquierda del desagüe, con dos codos sin línea de visión.
    box(steel,-9,3.53,-18,6,1,.45);
    sign("SERVICIO   /   03",-9,3.47,-17.75,3.65,0,"#ffca7a");
    box(dark,-9,3.1,-25.5,6,.24,15);
    for(const x of [-11.6,-11.24,-6.35]){
      cyl(x===-11.24?brass:steel,x,2.69,-25.5,.115,15).rotation.x=Math.PI/2;
    }
    for(const z of [-19,-24,-29,-32]){
      box(steel,-9,2.87,z,6,.25,.18);
      box(amber,-9,2.73,z,1,.04,.13);
    }
    for(const [x,z] of [[-10,-21.79],[-7.8,-26.79]]){
      for(const y of [.54,1.68])box(brass,x,y,z,3.5,.09,.04);
      for(let i=-2;i<=2;i++)box(amber,x+.54*i,1.1,z,.12,.59,.04).rotation.z=x===-10?-.5:.5;
    }

    // La mesa se mira desde el norte. Cada puesto se corresponde con una interacción.
    const front=centralZ-dz;
    box(0x24353b,0,.47,front+.65,12,.94,1.3);
    box(steel,0,.99,front+.63,12.14,.1,1.42);
    box(dark,0,2.13,front+1.15,12,2.12,.25);
    sign("CENTRAL   /   RESCATE",0,3.41,front+.64,4.62,Math.PI,"#ffca7a");
    for(const part of airParts){
      const x=part.offset;
      box(dark,x,1.08,front+.4,1.48,.08,.75);
      box(steel,x,.53,front-.015,2.78,.81,.065);
      const label=part.id==="fuel"?"DEPÓSITO":part.name.toUpperCase();
      sign(label,x,.54,front-.06,2.22,Math.PI);
      for(const s of [-1,1]){
        box(steel,x+s*1.36,2.05,front+.99,.12,2.08,.12);
        for(let i=0;i<5;i++)box(steel,x+s*.95,1.56+.14*i,front+1,.46,.052,.11);
      }
      box(0x101d22,x,2.95,front+.97,1.95,.19,.13);
      indicators.set(part.mount,parts.box(red,x,2.95,front+.885,1.74,.074,.049));
      if(part.id==="fuel"){
        cyl(steel,x,1.77,front+.47,.5,1.29);
        for(const h of [1.28,2.25])cyl(brass,x,h,front+.47,.515,.1);
        box(dark,x,1.77,front-.046,.24,.79,.07);
      }
    }
    box(steel,0,3.5,-18,4,1,.54);
    sign("DRENAJE   ↓",0,3.45,-17.7,2.78,0,"#fcab39");
    for(let z=-19;z>-36;z-=2.5){
      mesh(new T.TorusGeometry(1.94,.115,6,18),0x192124,0,1.17,z,1,1,1);
      for(const s of [-1,1])box(dark,1.92*s,1,z,.23,2,.18);
    }
    water=parts.box(new T.MeshPhongMaterial({color:0x194b50,transparent:true,opacity:.79}),0,.79,-27,4,.1,18);
    galleries(draw(group));
    signals.set("sluice",parts.box(red,0,2.97,-54.58,3.94,.09,.09));
  }
  if(!section){
    for(const o of stairWalls){
      if(o.id.endsWith("north") || o.id.endsWith("south")){
        box(o.x<0?0x829999:0xd6d6ce,o.x,floorY(o.x)+2,o.z,o.w,4.2,o.d);
      }
    }
    const slope=Math.atan2(RISE,RUN),length=Math.hypot(RUN,RISE);
    for(const f of flights){
      const {x,z,dir}=f,y=floorY(x),cx=x+dir*RUN/2,cy=y+dir*RISE/2;
      const strip=f.id==="deep"?mint:f.id==="sky"?ice:amber;
      const steps=24,w=RUN/steps;
      for(let i=0;i<steps;i++){
        const sx=x+dir*(i+.5)*w,top=floorY(sx);
        box(steel,sx,top-.13,z,w+.01,.26,2*HALF_STAIR);
        box(i%4?brass:strip,sx-w/2+.023,top+.003,z,.045,.013,2.64);
      }
      box(dark,cx,cy+3.7,z,length,.19,3).rotation.z=slope;
      for(const side of [-1,1]){
        box(f.id==="deep"?0x2c454b:0x6c756f,cx,cy+1.72,z+side*1.45,RUN,8.6,.2);
        const rz=z+side*1.22;
        box(dark,cx,cy+1,rz,length,.09,.09).rotation.z=slope;
        box(strip,cx,cy+.86,rz,length,.028,.037).rotation.z=slope;
        for(let i=1;i<steps;i+=4){
          const px=x+dir*(i+.5)*w;
          box(steel,px,floorY(px)+.5,rz,.065,1,.065);
        }
        for(const t of [.22,.75]){
          box(strip,x+dir*RUN*t,y+dir*RISE*t+2.82,z+side*1.33,1.28,.095,.07).rotation.z=slope;
        }
      }
      for(const end of [0,1]){
        const px=x+end*dir*RUN,base=floorY(px),face=end?dir:-dir;
        box(dark,px,base+3.35,z,.4,1.6,2.74);
        sign((end?f.from:f.to).toUpperCase(),px+face*.21,base+2.98,z,2.42,face*Math.PI/2);
        for(const side of [-1,1])box(dark,px,base+1.3,z+side*1.33,.34,2.61,.1);
      }
      signals.set(f.id,parts.box(mint,x,y+2.58,z,.45,.07,2.44));
      const gate=new T.Group(),b=draw(gate);
      gate.position.set(x,0,z);
      for(let i=-7;i<=7;i++)b.box(steel,0,y+1.33,i*.17,.09,2.7,.064);
      for(const h of [.15,1.27,2.45])b.box(dark,0,y+h,0,.14,.17,2.68);
      if(f.key)gate.userData.label=b.sign(f.id==="seal"?"ACCESO 04   /   LAB −2":f.key==="red"?"TARJETA ROJA":"TARJETA BLANCA",-dir*.09,y+1.47,0,1.75,-dir*Math.PI/2,f.key==="red"?"#ff7566":"#ffffff");
      shutters.set(f.id,gate);moving.add(gate);
    }
    for(const d of DOORS){
      const key=doorKey(d.id,true);
      if(!key)continue;
      const stripe=key==="red"?red:key==="yellow"?amber:lit(0x63acff);
      box(stripe,d.x,floorY(d.x)+2.53,d.z,.58,.07,1.6);
    }
  }
  for(const g of gates.filter(g=>zone(g.x)===section)){
    const door=new T.Group(),b=draw(door),chain=g.id==="chains";
    door.position.set(g.x-section,0,g.z-dz);
    if(g.w<g.d)door.rotation.y=Math.PI/2;
    const w=Math.max(g.w,g.d);
    b.box(chain?0x342e26:steel,0,1.5,0,w,3,.2);
    for(let i=0;i<11;i++)b.box(dark,0,.18+i*.26,0,w,.055,.26);
    if(chain)for(const side of [-1,1])for(let i=-8;i<=8;i++){
      b.mesh(new T.TorusGeometry(.115,.03,5,9),brass,i*.205,1.45+side*i*.12,.19,1.3,.78,1).rotation.z=side*.53;
    }
    if(g.id==="sluice")b.sign("BLOQUEADA",0,1.57,.23,2.2,0,"#ff8f60");
    else b.sign(chain?"CANDADO":section?"ACCESO VIOLETA":"MANTENIMIENTO",0,1.98,.23,w*.86,0,section&&!chain?"#e79cff":"#ffda64");
    if(!section)b.sign("MANTENIMIENTO",0,1.98,-.23,w*.86,Math.PI,"#ffda64");
    shutters.set(g.id,door);moving.add(door);
  }
  for(const s of stations.filter(s=>(movable.has(s.id)?section===0:zone(s.x)===section) && !["chains","vault"].includes(s.id))){
    const obj=new T.Group(),b=draw(obj);
    obj.position.set(s.x-section,floorY(s.x)-(section?floorY(section):0),s.z-dz);
    const mount=airParts.find(p=>s.id===p.mount);
    if(mount){
      obj.position.y=1.12;
      obj.position.z+=.4;
      if(mount.id==="fuel")b.box(mint,0,.64,-.5,.12,.66,.06);
      else radioEquipment(mount.id,b);
      installed.set(s.id,obj);
      moving.add(obj);
      continue;
    }
    const wheel=sluiceWheels.findIndex(w=>w.id===s.id);
    const pump=pumpParts.find(p=>p.mount===s.id);
    if(wheel>=0 || pump){
      const {x,z}=obj.position;
      const label=pump?pump.name.toUpperCase():wheel?"GIRAR   /   B":"GIRAR   /   A";
      box(steel,x,1.27,z-.21,1.21,1.28,.23);
      box(dark,x,1.27,z-.08,1.06,1.11,.06);
      for(const k of [-1,1]){
        cyl(steel,x,1.26+k*.86,z-.2,.135,.71);
        cyl(brass,x,1.26+k*.76,z-.2,.165,.1);
        for(const l of [-1,1])box(cream,x+k*.54,1.27+l*.55,z-.08,.06,.06,.07);
      }
      sign(label,x,2.22,z,1.56,0,"#ffd092");
      if(pump){
        installed.set(s.id,obj);
        indicators.set(s.id,parts.box(red,x,1.88,z-.036,.85,.06,.04));
      }else{
        wheels.set(wheel,obj);
        box(amber,x,1.88,z-.036,.85,.06,.04);
      }
      obj.position.y=1.25;
      obj.position.z+=.08;
      handwheel(b,0xe84d24);
      moving.add(obj);
      continue;
    }
    if(s.id==="pump"){
      const {x,z}=obj.position;
      box(dark,x,.92,z-.35,1.34,1.84,.7);
      box(steel,x,1.28,z,1.27,.96,.08);
      box(dark,x,1.45,z+.051,1,.35,.05);
      indicators.set(s.id,parts.box(red,x,1.45,z+.09,.85,.15,.03));
      for(const k of [-1,0,1])cyl(k===0?red:brass,x+k*.33,1.04,z+.08,.097,.1).rotation.x=Math.PI/2;
      sign("BOMBAS",x,2.22,z,1.47);
      continue;
    }
    const valve=pumpParts.find(p=>p.id===s.id);
    const clue=safeClues.findIndex(c=>c.id===s.id);
    const item=airParts.find(p=>s.id===p.id);
    if(item){
      radioEquipment(item.id,b);
      if(item.id==="transceiver"){
        b.box(0x39433d,0,-.17,0,1,.34,.54);
        obj.position.y+=.34;
      }
    }else if(valve){
      b.cyl(steel,0,.39,0,.105,.78);
      b.cyl(dark,0,.05,0,.42,.1);
      b.box(brass,0,.8,0,.88,.07,.32);
      const ring=new T.Group();
      ring.position.y=1.26;
      obj.add(ring);
      handwheel(draw(ring),0xe84d24);
    }else if(clue>=0){
      if(s.id==="safe-b")obj.rotation.y=Math.PI/2;
      b.box(steel,0,.55,0,.48,1.1,.44);
      b.box(dark,0,1.32,0,.64,.77,.12);
      for(const k of [-1,1]){
        b.box(cream,0,1.32,k*.07,.55,.68,.02);
        b.box(amber,0,1.61,k*.09,.36,.085,.02);
        for(let n=0;n<4;n++)b.box(steel,0,1.46-n*.093,k*.09,.38-n*.045,.023,.02);
        b.box(brass,0,1.09,k*.09,.3,.06,.02);
      }
    }else if(s.id==="cutters"){
      const {x,z}=obj.position;
      box(steel,x,.96,z-.52,1.58,1.92,1.04);
      box(dark,x,1.2,z,1.31,1.2,.04);
      box(steel,x,.96,z+.027,1.27,.055,.04);
      sign("CAJA   /   CIZALLA",x,2.2,z,1.84,0,"#ffce71");
      b.box(0x536265,0,1.2,.08,1.24,1.14,.12);
      b.box(dark,.27,1.24,.16,.48,.74,.062);
      b.box(amber,.27,1.49,.2,.34,.07,.03);
      for(let k=-1;k<2;k++)for(let j=0;j<4;j++)b.box(cream,.27+.12*k,1.36-.117*j,.2,.08,.073,.025);
      b.cyl(brass,-.29,1.21,.16,.21,.09).rotation.x=Math.PI/2;
      b.box(steel,-.29,1.21,.24,.53,.087,.11);
      devices.set(s.id,obj);
      moving.add(obj);
      continue;
    }else{
      b.box(dark,0,.65,0,.66,1.3,.46);
      b.box(steel,0,1.36,0,.92,.66,.52);
      for(const d of [-1,1]){
        b.box(0x0a2020,0,1.41,d*.269,.76,.41,.04);
        for(let i=0;i<3;i++)b.box(mint,-.063*i,1.52-.09*i,d*.298,.56-i*.11,.033,.02);
      }
    }
    // El bidón solo se reconoce de cerca, tras el segundo recodo.
    if(s.id!=="fuel")for(const side of [-1,1]){
      b.sign((item?.name??valve?.name??(clue>=0?"CAJA   /   "+(clue?"B":"A"):s.name)).toUpperCase(),0,item?.id==="transceiver"?1.5:1.94,side*.08,1.92,side>0?0:Math.PI);
    }
    devices.set(s.id,obj);moving.add(obj);
  }
  batchHospital(group,0);
  group.add(moving);
  group.position.set(section,floorY(section),dz);
  group.updateMatrixWorld(true);
  for(const child of group.children){
    if(child!==moving)child.traverse(o=>{o.matrixAutoUpdate=false;});
  }
  return {group,devices,signals,shutters,drawers,water,flight,indicators,installed,wheels};
}

export class ExtendedWing{
  powered=false;
  private floors=new Map<number,ReturnType<typeof build>>();
  private extra?:ExpansionView;
  private closed:string[]=[];
  private reports=0;
  private warming=false;
  private intro=false;
  private prepare(key:number){
    let floor=this.floors.get(key);
    if(!floor){
      floor=build(key);
      floor.group.visible=false;
      this.floors.set(key,floor);
    }
    return floor;
  }
  // Preparar una planta por turno libre mientras se reproduce la introducción.
  warmup(intro:boolean){
    this.intro=intro;
    if(!intro || this.warming || !this.extra || this.floors.size===sections.length)return;
    this.warming=true;
    const prepareNext=()=>{
      this.warming=false;
      if(!this.intro || !this.extra || document.hidden)return;
      const key=sections.find(k=>!this.floors.has(k));
      if(key!==undefined)this.prepare(key);
      this.warmup(this.intro);
    };
    if(typeof requestIdleCallback==="function")requestIdleCallback(prepareNext,{timeout:800});
    else window.setTimeout(prepareNext,120);
  }
  constructor(private scene:T.Scene){}
  sync(extra?:ExpansionView,closed:string[]=[],reports=0){
    this.extra=extra;
    this.closed=closed;
    this.reports=reports;
  }
  update(x:number,t:number,dt:number,searched?:readonly string[]){
    const ex=this.extra;
    for(const key of sections){
      if(ex && (!key || Math.abs(x-key)<32))this.updateFloor(key,ex,t,dt,searched);
      else this.floors.get(key)?.group.removeFromParent();
    }
  }
  private updateFloor(key:number,ex:ExpansionView,t:number,dt:number,searched?:readonly string[]){
    const v=this.prepare(key);
    if(!v.group.parent)this.scene.add(v.group);
    v.group.visible=true;
    for(const [id,{tray,handle,z}] of v.drawers){
      const open=searched?.includes(id);
      tray.position.z=T.MathUtils.damp(tray.position.z,z+(open?.34:0),12,dt);
      handle.material=open?paint(brass):amber;
    }
    for(const [id,door] of v.shutters){
      const target=this.closed.includes(id)?0:3.86;
      if(door.userData.label)door.userData.label.visible=ex.disabled!==id && !(id==="seal" && ex.core?.operator);
      door.position.y=door.userData.ready?T.MathUtils.damp(door.position.y,target,10,dt):target;
      door.userData.ready=true;
      door.visible=door.position.y<3.8;
    }
    for(const [id,device] of v.devices){
      const station=stationIndex.get(id)!;
      if(movable.has(id)){
        const site=stationAt(station,ex);
        device.position.set(site.x,floorY(site.x)+(id==="transceiver"?.34:0),site.z);
      }
      const slot=station.slot;
      if(id==="clearance" && (!ex.core?.digits.length || ex.core.unlocked)){device.visible=false;continue;}
      device.visible=!ex.done.includes(id) && (slot===undefined || slot<this.reports);
    }
    for(const [id,obj] of v.installed){
      obj.visible=ex.done.includes(id);
      v.indicators.get(id)!.material=!obj.visible?red:this.powered?mint:amber;
    }
    const pump=v.indicators.get("pump");
    if(pump)pump.material=ex.done.includes("pump")?mint:this.powered?amber:red;
    for(const [id,light] of v.signals)light.material=this.closed.includes(id)?red:mint;
    for(const [i,wheel] of v.wheels)if(ex.turning & (1<<i))wheel.rotation.z-=dt*2.8;
    if(v.water)v.water.position.y=ex.drainIn<0?.79:.89*(ex.drainIn/DRAIN_MS)-.1;
    if(v.flight){
      const {craft,tail,rotor}=v.flight;
      craft.visible=ex.heliIn>=0 && ex.heliIn<=23000;
      const approach=T.MathUtils.smoothstep(ex.heliIn,0,23000);
      craft.position.set(0,.01+approach*17,-14-approach*22);
      craft.rotation.x=approach*.11;
      rotor.rotation.y=t*16;tail.rotation.x=t*27;
    }
  }
}
