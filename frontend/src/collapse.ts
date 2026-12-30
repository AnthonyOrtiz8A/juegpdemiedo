import {options} from "./preferences";

// Las tres alas se hunden por separado. Cada escombro conserva su propia trayectoria.
export function collapse(ctx:CanvasRenderingContext2D){
  const particles=Array.from({length:250},(_,i)=>({
    x:[265,620,436][i%3]+Math.random()*80-40,y:285-Math.random()*100,
    launch:1.5+i%3*.62+Math.random()*.85,dx:Math.random()*290-145,dy:-70-Math.random()*220,size:1+Math.random()*5
  }));
  return (t:number)=>{
    const sky=ctx.createLinearGradient(0,0,0,440);
    sky.addColorStop(0,"#050b11");sky.addColorStop(.72,"#405055");sky.addColorStop(1,"#101615");
    ctx.fillStyle=sky;ctx.fillRect(0,0,880,440);
    ctx.save();
    if(t>1.5 && t<4.8 && options.flicker)ctx.translate(2*Math.sin(75*t),3*Math.cos(83*t));
    for(let i=0;i<48;i++){
      ctx.fillStyle="#142228";ctx.fillRect(i*20,205+45*Math.cos(i*7),24,160);
    }
    const towers=[[143,211,181,1.5],[526,211,174,2.12],[347,186,257,2.74]];
    for(const [x,w,h,delay] of towers){
      const age=Math.max(0,t-delay);
      ctx.save();
      ctx.translate(x,356+Math.min(h+30,76*age*age));ctx.rotate(.026*Math.sin(x)*age*age);
      ctx.fillStyle="#202e31";ctx.fillRect(0,-h,w,h);
      ctx.fillStyle="#11191c";ctx.fillRect(-6,-h-8,w+12,12);
      for(let j=1;j<h/31;j++){
        ctx.fillStyle="#101b1d";ctx.fillRect(0,-j*31+18,w,5);
        for(let k=10;k<w-14;k+=23){
          ctx.fillStyle=age>.15 || Math.sin(k*j+x)<.45?"#060e11":"#bd9261";
          ctx.fillRect(k,-j*31,13,16);
        }
      }
      if(x===347){
        ctx.fillStyle="#e64e34";ctx.fillRect(86,-h-46,12,36);ctx.fillRect(74,-h-34,36,12);
        ctx.fillStyle="#bad4cb";ctx.font="bold 15px monospace";ctx.fillText("HOSPITAL SAN TELMO",12,-h+22);
      }
      ctx.restore();
    }
    for(const [i,p] of particles.entries()){
      const d=t-p.launch;
      if(d<0 || d>3)continue;
      if(i<3 || i%8===0){
        const r=8+85*Math.sqrt(d),x=p.x+p.dx*d*.25,y=p.y-23*d;
        const haze=ctx.createRadialGradient(x,y,0,x,y,r);
        haze.addColorStop(0,d<.5?"#ffe8a8":d<1?"#fa6829":"#191c1ef2");
        haze.addColorStop(.58,d<.66?"#ff5516aa":"#27201ccc");haze.addColorStop(1,"#2b1c1300");
        ctx.fillStyle=haze;ctx.fillRect(x-r,y-r,2*r,2*r);
      }else{
        ctx.fillStyle=i%3===0?"#ff9d4e":"#100d0d";
        ctx.fillRect(p.x+p.dx*d,p.y+p.dy*d+147*d*d,p.size,p.size*.68);
      }
    }
    ctx.fillStyle="#05090a";ctx.fillRect(-5,354,900,96);
    for(let i=0;i<65;i++)ctx.fillRect(40+i*13,336+17*Math.sin(i*9),16,52);
    ctx.restore();
  };
}
