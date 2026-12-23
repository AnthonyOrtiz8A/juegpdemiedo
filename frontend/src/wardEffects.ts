import { Slide } from "./animation";
import { ActionMotion, impact } from "./actionMotion";
import * as T from "three";
import { CARTS, cartAt, DOORS, floorY, LOCKS } from "../../shared/map";
import type { RoomView } from "./types";

const steel=new T.MeshStandardMaterial({color:0x898f87,metalness:.54,roughness:.45});
const rubber=new T.MeshLambertMaterial({color:0x171b1c});
const paint=new T.MeshLambertMaterial({color:0x567875});
const stripe=new T.MeshBasicMaterial({color:0xd19751});
const unit=new T.BoxGeometry();
const caster=new T.CylinderGeometry(.082,.082,.055,10);
function box(parent:T.Object3D,mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number){
  const mesh=new T.Mesh(unit,mat);
  mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);
  return mesh;
}
function wheel(parent:T.Object3D,x:number,z:number){
  const mesh=new T.Mesh(caster,rubber);
  mesh.position.set(x,.082,z);mesh.rotation.z=Math.PI/2;parent.add(mesh);
}
// Agrupar solo piezas rígidas que giran y se desplazan juntas.
function instanceParts(parent:T.Group) {
  const sets=new Map<string,T.Mesh[]>();
  for(const part of parent.children) {
    if(!(part instanceof T.Mesh)) continue;
    const key=part.geometry.uuid+part.material.uuid;
    const set=sets.get(key)??[];
    set.push(part); sets.set(key,set);
  }
  for(const parts of sets.values()){
    if(parts.length<2) continue;
    const mesh=new T.InstancedMesh(parts[0].geometry,parts[0].material,parts.length);
    parts.forEach((piece,i)=>{
      piece.updateMatrix();
      mesh.setMatrixAt(i,piece.matrix);
      piece.removeFromParent();
    });
    parent.add(mesh);
  }
}

export class WardEffects {
  readonly carts=new Map<string,T.Group>();
  readonly motion=new ActionMotion();
  private readonly slides=new Map<string,Slide>();
  private room?:RoomView;

  constructor(scene:T.Scene){
    for(const d of CARTS){
      const cart=new T.Group(),p=cartAt(d,false);
      cart.position.set(p.x,floorY(p.x),p.z);
      box(cart,paint,0,.6,0,.66,.86,1.2);
      box(cart,steel,0,1.05,0,.69,.06,1.26);
      for(const x of [-.33,.33]){
        for(const z of [-.5,.5]) wheel(cart,x*.72,z);
        for(const y of [.4,.65,.9])box(cart,steel,x,y,0,.039,.034,.48);
        box(cart,stripe,x,.245,0,.025,.06,1.17);
      }
      instanceParts(cart);
      this.slides.set(d.id,new Slide(p.z));
      this.carts.set(d.id,cart);scene.add(cart);
    }
    for(const door of DOORS){
      const key=LOCKS[door.id];
      if(!key)continue;
      const mat=new T.MeshBasicMaterial({color:key==="blue"?0x52c4ff:0xffac37});
      for(const sign of [-1,1]){
        const x=door.x+sign*.31,y=floorY(door.x)+1.55;
        box(scene,rubber,x,y,door.z+1.1,.15,.34,.24);
        box(scene,mat,x+sign*.081,y,door.z+1.1,.012,.15,.16);
      }
    }
  }

  sync(room:RoomView){
    this.room=room;
    this.motion.sync(room.players,room.paused);
  }

  update(dt:number){
    const room=this.room;
    if(!room || room.phase!=="playing") return;
    for(const d of CARTS){
      const cart=this.carts.get(d.id)!;
      const slide=this.slides.get(d.id)!;
      const actor=room.players.find(p=>p.activity?.target===d.id);
      const work=actor ? this.motion.get(actor.id) : null;
      const moving=work?.kind==="push" || work?.kind==="pull";
      if (moving) {
        const amount=T.MathUtils.smoothstep(work.progress,0,1);
        cart.position.z=slide.value=d.z+1.85*(work.kind==="pull"?amount:1-amount);
        slide.velocity=0;
      } else {
        const rest=d.z+(room.blocked.includes(d.id) ? 0 : 1.85);
        cart.position.z=slide.advance(rest,dt,19);
      }
      const sway=moving ? -.014*Math.sin(work.progress*Math.PI*2) : 0;
      cart.rotation.x=T.MathUtils.damp(cart.rotation.x,.068*impact(work)+sway,22,dt);
      cart.position.y=floorY(cart.position.x)+.5*Math.abs(Math.sin(cart.rotation.x));
    }
  }
}
