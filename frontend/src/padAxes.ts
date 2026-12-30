export const pad={x:0,y:0,sprint:false,crouch:false,active:false,playStation:false};
export function stick(x=0,y=0,out:{x:number;y:number}){
  const r=Math.hypot(x,y);
  const scale=r>.16?(Math.min(1,r)-.16)/(.84*r):0;
  out.x=x*scale;out.y=y*scale;
}
export function buttons(list:readonly GamepadButton[]){
  let mask=0;
  for(let i=0;i<Math.min(16,list.length);i++){
    if(list[i].pressed || list[i].value>.55)mask|=1<<i;
  }
  return mask;
}
