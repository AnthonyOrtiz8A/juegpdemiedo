import { Box3, Vector3, type Object3D } from "three";
import { DOORS, OBSTACLES, RISE, floorY, type Obstacle } from "../../shared/map";

type Screen = {
  axis: "x" | "z";
  at: number;
  start: number;
  end: number;
  bottom: number;
  top: number;
};

// Planos interiores de los muros opacos. Solo se unen tramos de la misma altura.
// Al cerrar una puerta, sus dos hojas y el dintel completan la pared.
function wallPlanes(closed: ReadonlySet<string>,extended:boolean) {
  const planes: Screen[] = [];
  function insert(o:Obstacle, axis:Screen["axis"], bottom:number, top:number) {
    const center = axis==="x" ? o.z : o.x;
    const half = (axis==="x" ? o.d : o.w)/2;
    planes.push({axis, at:o[axis], start:center-half, end:center+half, bottom, top});
  }
  for (const o of OBSTACLES) {
    if(extended && (o.id==="lab-back" || o.id==="upper-east"))continue;
    if (o.kind!=="wall") continue;
    if(o.id.startsWith("lab-bank-") || o.id.startsWith("lab-stair-")){
      insert(o,"x",-2*RISE,4-RISE);
      insert(o,"z",-2*RISE,4-RISE);
    }else if(o.id.startsWith("basement-")){
      insert(o,"x",-RISE,4);insert(o,"z",-RISE,4);
    }else if (o.id.startsWith("shaft-")) {
      insert(o,"x",0,RISE+4);
      insert(o,"z",0,RISE+4);
    } else {
      const y=floorY(o.x);
      insert(o,o.d>o.w ? "x" : "z",y,y+4);
    }
  }
  for (const d of DOORS) {
    if (closed.has(d.id)) insert(d,"x",floorY(d.x),floorY(d.x)+4);
  }
  planes.sort((a,b)=>a.axis===b.axis ? a.at-b.at || a.bottom-b.bottom || a.start-b.start : a.axis==="x" ? -1 : 1);
  const merged:Screen[]=[];
  for (const plane of planes) {
    const prev=merged.at(-1);
    if (prev && prev.axis===plane.axis && prev.at===plane.at && prev.bottom===plane.bottom &&
        prev.top===plane.top && plane.start<=prev.end+1e-6) {
      prev.end=Math.max(prev.end,plane.end);
    } else merged.push(plane);
  }
  return merged;
}

// Proyectar los extremos de la caja sobre el muro. Si una sola esquina
// sobresale, conservar el objeto completo. El margen evita saltos en el umbral.
function covers(eye:Vector3, bounds:Box3, plane:Screen):boolean {
  const {min,max}=bounds;
  const {at,start,end,bottom,top}=plane;
  const xAxis=plane.axis==="x";
  const along=xAxis?eye.x:eye.z, delta=at-along;
  const lo=xAxis?min.x:min.z, hi=xAxis?max.x:max.z;
  if(Math.abs(delta)<.25 || (delta>0 ? lo<=at+.04 : hi>=at-.04))return false;
  const near=delta/((delta>0?lo:hi)-along);
  const far=delta/((delta>0?hi:lo)-along);
  const origin=xAxis?eye.z:eye.x;
  const low=(xAxis?min.z:min.x)-origin, high=(xAxis?max.z:max.x)-origin;
  if(origin+low*(low<0?near:far)<start+.04 || origin+high*(high>0?near:far)>end-.04)return false;
  const base=min.y-eye.y, head=max.y-eye.y;
  return eye.y+base*(base<0?near:far)>=bottom && eye.y+head*(head>0?near:far)<=top;
}

export class HospitalOcclusion {
  private readonly items = new Map<Object3D,{bounds:Box3; blocker?:Screen}>();
  private readonly closed = new Set<string>();
  private planes:Screen[]=[];
  private dirty=true;
  private extended=false;
  setExtended(active:boolean){
    if(this.extended!==active){this.extended=active;this.dirty=true;}
  }
  private readonly previous=new Vector3(Infinity,Infinity,Infinity);

  track(object:Object3D,bounds=new Box3().setFromObject(object)) {
    if (bounds.isEmpty()) return;
    this.items.set(object,{bounds});
    this.previous.x=Infinity;
  }

  remove(object:Object3D) {
    this.items.delete(object);
  }

  setClosed(id:string,closed:boolean) {
    if (this.closed.has(id)===closed) return;
    if (closed) this.closed.add(id);
    else this.closed.delete(id);
    this.dirty=true;
  }

  update(eye:Vector3) {
    // La rotación y el zoom se resuelven aparte en el frustum de Three.js.
    if (!this.dirty && this.previous.equals(eye)) return;
    if (this.dirty) {
      for(const item of this.items.values())item.blocker=undefined;
      this.planes=wallPlanes(this.closed,this.extended);
      this.dirty=false;
    }
    this.previous.copy(eye);
    // Si el mismo muro sigue tapando la caja, no hace falta recorrer los demás.
    for(const [object,item] of this.items){
      if(item.blocker && covers(eye,item.bounds,item.blocker)){
        object.visible=false;
        continue;
      }
      item.blocker=undefined;
      for(const plane of this.planes){
        if(covers(eye,item.bounds,plane)){item.blocker=plane;break;}
      }
      object.visible=!item.blocker;
    }
  }
}
