import { floorY, hasLineOfSight, resolveMove, yawTo, type Obstacle, type Point } from "../../shared/map";

// La cámara busca primero un lateral libre. En una esquina se eleva sobre la pareja.
export function duelView(human:Point,monster:Point,yaw:number,layout:Obstacle[]){
  const x=(human.x+monster.x)/2,z=(human.z+monster.z)/2;
  const dx=monster.x-human.x,dz=monster.z-human.z;
  const distance=Math.hypot(dx,dz);
  const ux=distance>.01?dx/distance:Math.sin(yaw);
  const uz=distance>.01?dz/distance:Math.cos(yaw);
  const y=(floorY(human.x)+floorY(monster.x))/2;
  const angle=Math.atan2(ux,-uz);
  const clear=(a:number,b:number)=>{
    const p=resolveMove(a,b,false,layout);
    return Math.hypot(p.x-a,p.z-b)<.01;
  };
  // Ajuste de alcance de los brazos sin cambiar las posiciones de red.
  const stance=(p:Point,side:number)=>{
    const a=x+side*ux*.55,b=z+side*uz*.55;
    return clear(a,b) && hasLineOfSight(p.x,p.z,a,b,undefined,layout)?{x:a,z:b}:p;
  };
  const pair={human:stance(human,-1),monster:stance(monster,1),yaw:yawTo(ux,uz),x,y,z};
  for(const r of [3.15,2.55,2,1.45,1,.6]){
    for(const offset of [0,.38,-.38,.8,-.8])for(const side of [1,-1]){
      const a=x+r*side*Math.cos(angle+offset),b=z+r*side*Math.sin(angle+offset);
      if(!clear(a,b) || Math.abs(floorY(a)-y)>1.35)continue;
      if(![pair.human,pair.monster].every(p=>hasLineOfSight(p.x,p.z,a,b,undefined,layout)))continue;
      const height=Math.min(floorY(a)+3.58,Math.max(floorY(a)+1.6,y+1.63+Math.max(0,3.15-r)*.83));
      return {...pair,cx:a,cy:height,cz:b};
    }
  }
  return {...pair,cx:x-.06*uz,cy:y+3.48,cz:z+.06*ux};
}
