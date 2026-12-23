import * as T from "three";
import { LAB, DRAWERS, GLASS, SERVICE_STAIRS, TIPPABLE, RISE, floorY, type ShiftView } from "../../shared/map";

type Vec=[number,number,number];
type Box=(parent:T.Object3D,size:Vec,pos:Vec,mat:T.Material)=>T.Mesh;
type Sign=(text:string,x:number,y:number,z:number,yaw:number,width:number,color?:string)=>void;
export function serviceWing(scene:T.Scene,box:Box,sign:Sign,m:Record<string,T.Material>){
  const {char,silver,wall,blue,east,teal,ivory,screen,woodDark,ceiling,ember}=m;
  const amber=new T.MeshBasicMaterial({color:0xe7a34b});
  const cyan=new T.MeshBasicMaterial({color:0x81e7de});
  const b=(size:Vec,pos:Vec,mat:T.Material)=>box(scene,size,pos,mat);
  const y=-RISE;
  // Una sola pendiente rige los escalones, los ojos y las colisiones.
  b([10,.2,57],[-27.5,y-.12,-18],char);
  b([10,.16,57],[-27.5,y+4.13,-18],ceiling);
  for(const z of [-46.61,10.61]) b([10,4.25,.22],[-27.5,y+2,z],wall);
  for(const z of SERVICE_STAIRS){
    for(let i=0;i<24;i++){
      const x=-14.5-(i+.5)/3;
      b([.334,.24,3],[x,floorY(x)-.12,z],char);
      b([.055,.024,3],[x-.13,floorY(x),z],i%4? silver:amber);
    }
    b([.08,4.2,3],[-22.54,2,z],wall);
    for(const side of [-1,1]){
      b([9.06,.075,.075],[-18.5,-1,z+1.37*side],silver).rotation.z=Math.atan(RISE/8);
    }
    b([9.1,.2,3],[-18.5,2.07,z],ceiling).rotation.z=Math.atan(RISE/8);
    sign("−1    /    GENERADOR",-14.22,2.9,z,Math.PI/2,2.45,"#904713");
    sign(z===-5?"01    /    TALLER":"01    /    MORGUE",-22.6,y+3.24,z,-Math.PI/2,2.4,"#305750");
  }
  // Escalera del sótano a la cámara de aislamiento.
  const run=LAB.top-LAB.landing,mid=(LAB.top+LAB.landing)/2;
  const slope=Math.atan2(RISE,run),span=Math.hypot(run,RISE);
  for(let i=0;i<24;i++){
    const x=LAB.top-run*(i+.5)/24;
    b([run/24+.006,.25,3],[x,floorY(x)-.125,LAB.z],char);
    b([.06,.018,2.94],[x-.125,floorY(x)+.006,LAB.z],i%4?silver:cyan);
  }
  b([span+.1,.2,3],[mid,y*1.5+4.1,LAB.z],ceiling).rotation.z=slope;
  for(const side of [-1,1]){
    const z=LAB.z+side*1.38;
    b([span,.07,.07],[mid,y*1.5+1,z],silver).rotation.z=slope;
    for(let j=0;j<5;j++){
      const x=LAB.top-.25-j*1.86;
      b([.06,1,.06],[x,floorY(x)+.5,z],silver);
      b([.34,.08,.05],[x,floorY(x)+.4,LAB.z+side*1.46],cyan);
    }
  }
  b([.18,1.08,3],[LAB.top,y+3.55,LAB.z],char);
  sign("−2   ↓   LABORATORIO",LAB.top+.11,y+3.46,LAB.z,Math.PI/2,2.9,"#176566");
  sign("←    LAB 02",-28.5,y+2.25,-20.98,0,2.45,"#176566");
  // Tuberías de alta presión, rejillas del motor y línea de evacuación.
  for(let k=0;k<3;k++){
    for(const [a,end] of [[-46.5,LAB.z-1.55],[LAB.z+1.55,10.5]]){
      const pipe=new T.Mesh(new T.CylinderGeometry(.09,.09,end-a,8),[east,teal,silver][k]);
      pipe.position.set(-31.97,y+2.35+k*.3,(a+end)/2);pipe.rotation.x=Math.PI/2;scene.add(pipe);
      for(let z=a+.25;z<end;z+=4.5)b([.38,.23,.09],[-32.04,y+2.35+k*.3,z],char);
    }
  }
  for(const z of [-43,-32,-23,-16,-5]){
    b([2.3,.1,.3],[-24.6,y+3.9,z],char);
    b([2,.05,.24],[-24.6,y+3.83,z],amber);
  }
  for(const x of [-24.05,-23.84]) b([.07,.012,38],[x,y-.011,-24],east);
  for(let j=0;j<14;j++) b([.08,.055,4.8],[-27.09,y+.65+j*.145,-24],char);
  b([.12,.13,5.95],[-27.07,y+2.8,-24],amber);
  sign("TURBINA    /    03",-27.01,y+3.27,-24,Math.PI/2,3.5,"#813c20");
  for(const z of [-21,-27]) sign("⚡    MOTOR",-22.56,y+2.55,z,-Math.PI/2,1.9,"#8a4613");
  sign("−1   ↓   MANTENIMIENTO", -1.92,3.45,-7.5,Math.PI/2,2.5,"#854816");
  sign("−1   ↓   GENERADOR", -1.92,3.45,-42,Math.PI/2,2.5,"#854816");

  // Casilleros frigoríficos y bolsas de traslado.
  for(let j=0;j<4;j++) for(let i=0;i<3;i++){
    const x=-10+j*1.32,h=.66+i*.89;
    b([1.3,.87,.18],[x,h,-46.35],char);
    b([1.23,.8,.05],[x,h,-46.23],silver);
    b([.37,.055,.06],[x,h-.16,-46.17],screen);
    b([.19,.083,.012],[x+.39,h+.25,-46.19],ivory);
  }
  for(const [x,z] of [[-8.7,-40.5],[-8,-42]]){
    const bag=new T.Mesh(new T.SphereGeometry(1,10,6),screen);
    bag.scale.set(1,.28,.39);bag.position.set(x,1.07,z);scene.add(bag);
    b([1.7,.018,.025],[x,1.35,z],silver);
  }
  // Mural y bloques de la planta infantil.
  for(let i=0;i<8;i++){
    const x=-12+i*1.08;
    b([.76,1.03,.015],[x,1.68,-17.63],ivory).rotation.z=Math.sin(i)*.11;
    b([.41,.41,.015],[x,1.58,-17.59],[teal,east,blue][i%3]);
    b([.34,.34,.013],[x,1.82,-17.61],woodDark).rotation.z=.78;
    b([.12,.22,.016],[x,1.49,-17.56],char);
    b([.22,.22,.22],[x,.12,-17.44],[blue,east,teal][i%3]).rotation.y=i;
  }
  sign("PEDIATRÍA     ✦     06",-8,2.78,-17.61,0,3,"#9b5a37");
  for(let i=0;i<6;i++){
    const x=6.5+i*.5;
    b([.45,.67,.037],[x,1.63,-18.45],screen);
    for(let k=0;k<6;k++) b([.33-k*.013,.018,.022],[x,1.8-k*.065,-18.41],silver);
  }
  for(let i=0;i<8;i++) b([.16,3.4,.16],[-14.28,1.7,-8+i*.32],i%2?char:east);
  for(let j=0;j<3;j++){
    b([4,.07,.28],[-8,.8+j*.78,-29.27],woodDark);
    for(let i=0;i<18;i++) b([.15,.49,.24],[-9.8+i*.21,1.08+j*.78,-29.26],[ivory,blue,teal,char][(i+j)%4]);
  }
  sign("ARCHIVO    /    A",-8,3,-29.31,0,2.8);
  sign("LABORATORIO    /    B",30,2.8+RISE,-26.79,0,3);
  for(const {x,z} of GLASS) for(let i=0;i<14;i++){
    b([.06+i%3*.044,.013,.037],[x+.61*Math.sin(i*2.3),floorY(x)+.003+i*.0005,z+.49*Math.cos(i*2)],i%4?silver:cyan).rotation.y=i;
  }
  for(const [i,d] of DRAWERS.entries()){
    const {x,z}=d,h=floorY(x),side=[0,3,5].includes(i)?-1:1;
    b([1.42,1.01,.62],[x,h+.505,z],char);
    b([1.48,.077,.67],[x,h+1.05,z],ivory);
    for(let j=0;j<3;j++){
      b([1.37,.285,.055],[x,h+.18+j*.319,z+.325*side],j===2?teal:silver);
      b([.39,.046,.08],[x,h+.19+j*.319,z+.375*side],char);
    }
    if(i===4){
      b([.36,.11,.25],[x,h+1.15,z],screen);
      b([.42,.08,.08],[x,h+1.24,z-.05],char);
      for(let j=0;j<3;j++){
        b([.09,.28,.085],[x+.33+j*.106,h+1.22,z],screen);
        b([.02,.13,.02],[x+.31+j*.106,h+1.42,z],char);
      }
    }else if(i===2 || i===3 || i===6){
      for(let j=0;j<6;j++){
        const u=x-.53+j*.2;
        b([.102,.18,.105],[u,h+1.18,z],[teal,blue,ember][j%3]);
        b([.055,.07,.055],[u,h+1.3,z],ivory);
      }
    }else b([.42,.06,.33],[x,h+1.12,z],woodDark).rotation.y=.19;
  }
}

export class WingMotion {
  view?:ShiftView;
  private drawers:T.Group[]=[];
  private stands:T.Group[]=[];
  private glow=new T.MeshBasicMaterial({color:0xffc470});
  private mist:T.Points;
  private tv=new T.MeshBasicMaterial({color:0x192727});
  private noise:T.DataTexture;
  staticUntil=0;
  constructor(scene:T.Scene,box:Box,metal:T.Material,black:T.Material){
    for(const [i,d] of DRAWERS.entries()){
      const g=new T.Group(),side=[0,3,5].includes(i)?-1:1;
      g.position.set(d.x,floorY(d.x)+.82,d.z);g.rotation.y=side===1?0:Math.PI;
      box(g,[1.375,.29,.07],[0,0,.357],metal);
      box(g,[.39,.064,.07],[0,0,.42],this.glow);
      box(g,[1.35,.07,.42],[0,-.11,.126],black);
      this.drawers.push(g);scene.add(g);
    }
    for(const d of TIPPABLE){
      const g=new T.Group();
      g.position.set(d.x,floorY(d.x)+.08,d.z);
      box(g,[.048,1.68,.048],[0,.82,0],metal);
      box(g,[.38,.04,.04],[0,1.65,0],metal);
      box(g,[.14,.27,.09],[.12,1.48,0],this.glow);
      for(const k of [0,1])box(g,[.56,.06,.06],[0,0,0],black).rotation.y=k*1.57;
      this.stands.push(g);scene.add(g);
    }
    const data=new Uint8Array(96*54*4);
    this.noise=new T.DataTexture(data,96,54);
    for(let i=0;i<data.length;i+=4){
      const gray=45+Math.floor(Math.random()*210);
      data[i]=data[i+1]=data[i+2]=gray;
      data[i+3]=255;
    }
    this.noise.wrapS=this.noise.wrapT=T.RepeatWrapping;
    this.noise.needsUpdate=true;this.tv.map=this.noise;
    box(scene,[1.46,.86,.22],[5.5,2.45,1.06],black);
    box(scene,[1.32,.75,.025],[5.5,2.45,1.18],this.tv);
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(Array.from({length:60},(_,i)=>i%3===1?(i/60)*1.52:Math.sin(i*318)*.29),3));
    this.mist=new T.Points(geo,new T.PointsMaterial({color:0xadd1c5,transparent:true,opacity:.17,size:.18,depthWrite:false}));
    this.mist.position.set(-31.61,-2.1,-24);scene.add(this.mist);
  }
  register(track:(group:T.Object3D,bounds:T.Box3)=>void){
    for(const g of this.drawers)track(g,new T.Box3().setFromObject(g).expandByScalar(.37));
    for(const g of this.stands)track(g,new T.Box3().setFromObject(g).expandByVector(new T.Vector3(.08,.28,1.65)));
  }
  advance(dt:number,t:number,flicker:boolean){
    const s=this.view;if(!s) return;
    this.mist.position.y=-2.02+Math.sin(t*2)*.21;this.mist.rotation.y=t*.81;
    if(flicker && performance.now()<this.staticUntil)this.noise.offset.set(t*7.37%1,t*4.61%1);
    this.tv.color.setHex(performance.now()<this.staticUntil?(flicker && Math.sin(t*43)<0?0x67888c:0xcadcd9):0x192727);
    this.drawers.forEach((g,i)=>{
      const d=DRAWERS[i],open=s.searched.includes(d.id);
      g.position.z=T.MathUtils.damp(g.position.z,d.z+(open?(g.rotation.y?-.34:.34):0),12,dt);
      g.children[1].visible=!open;
    });
    this.stands.forEach((g,i)=>g.rotation.x=T.MathUtils.damp(g.rotation.x,s.tipped.includes(i)?1.54:0,8,dt));
  }
}
