import type {GameEndEvent} from "./network";
import {playEffect} from "./audio";
import {options} from "./preferences";
import {shell} from "./dom";
import {state} from "./state";

type Finale=NonNullable<GameEndEvent["finale"]>;

// Las tres alas se hunden por separado. Cada escombro conserva su propia trayectoria.
export function showFinale(f:Finale){
  if(f.result==="failed")return;
  const root=document.createElement("div");
  root.id="last-turn";
  root.innerHTML='<canvas width="880" height="440"></canvas><article></article><button>Omitir ›</button>';
  shell.append(root);
  const sheet=root.querySelector("canvas")!;
  const ctx=sheet.getContext("2d")!;
  const card=root.querySelector("article")!;
  const btn=root.querySelector("button")!;
  const operator=f.operator===state.me?.id;
  const saved=f.saved.includes(state.me?.id??"");
  const title=document.createElement("strong");
  title.textContent=f.name;
  const victory=f.result==="success";
  const text=f.solo?"No sé quién eres… pero gracias a ti, nadie más tendrá que pasar por esto.":
    victory?"Entró buscando una salida.\nSe quedó para que los demás pudieran encontrarla.":"El hospital cayó. Nadie llegó a la salida.";
  card.append(victory?"EN MEMORIA DE":"SACRIFICIO EN VANO",title,text);
  if(victory && (operator || saved)){
    const reward=document.createElement("p");
    reward.textContent=operator?"Victoria por sacrificio · Bata desbloqueada":"Nunca te olvidaré · Evacuación completada";
    reward.style.color="#ffa778";card.append(reward);
  }
  const start=performance.now();
  let frame=0,blasts=0,skip=0;
  function stop(){cancelAnimationFrame(frame);root.remove();}
  btn.onclick=()=>{if(card.style.opacity==="1")stop();else skip=7;};
  const particles=Array.from({length:250},(_,i)=>({
    x:[265,620,436][i%3]+Math.random()*80-40,y:285-Math.random()*100,
    launch:1.5+i%3*.62+Math.random()*.85,dx:Math.random()*290-145,dy:-70-Math.random()*220,size:1+Math.random()*5
  }));
  function draw(now:number){
    const t=(now-start)/1000+skip;
    if(t>13 || state.room?.phase==="lobby" || !state.room)return stop();
    card.style.opacity=String(Math.min(1,Math.max(0,(t-5.9)/1.1)));
    if(t>=7)btn.textContent="Continuar";
    sheet.style.opacity=String(Math.min(1,Math.max(0,6.4-t)));
    if(t<6.5){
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
      if(blasts<3 && t>=1.5+.62*blasts){playEffect(blasts===1?"glass":"gateBreak");blasts++;}
    }
    frame=requestAnimationFrame(draw);
  }
  frame=requestAnimationFrame(draw);
}
