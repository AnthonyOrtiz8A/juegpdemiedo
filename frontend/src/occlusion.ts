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
function covered(eye:Vector3, bounds:Box3, planes:readonly Screen[]):boolean {
  const {min,max}=bounds;
  for (const plane of planes) {
    const {axis,at,start,end,bottom,top}=plane;
    const delta=at-eye[axis];
    if (Math.abs(delta)<.25) continue;
    if (delta>0 ? min[axis]<=at+.04 : max[axis]>=at-.04) continue;
    const cross=axis==="x" ? "z" : "x";
    const near=delta/((delta>0 ? min : max)[axis]-eye[axis]);
    const far=delta/((delta>0 ? max : min)[axis]-eye[axis]);
    const origin=eye[cross], low=min[cross]-origin, high=max[cross]-origin;
    if (origin+low*(low<0 ? near : far)<start+.04 ||
        origin+high*(high>0 ? near : far)>end-.04) continue;
    const base=min.y-eye.y, head=max.y-eye.y;
    if (eye.y+base*(base<0 ? near : far)>=bottom &&
        eye.y+head*(head>0 ? near : far)<=top) return true;
  }
  return false;
}

export class HospitalOcclusion {
  private readonly items = new Map<Object3D,Box3>();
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
    this.items.set(object,bounds);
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
      this.planes=wallPlanes(this.closed,this.extended);
      this.dirty=false;
    }
    this.previous.copy(eye);
    for (const [object,box] of this.items) object.visible=!covered(eye,box,this.planes);
  }
}
