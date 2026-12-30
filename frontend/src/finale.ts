import type {GameEndEvent} from "./network";
import {endingAudio} from "./endingAudio";
import {shell} from "./dom";
import {state} from "./state";
import {createStage,type Ending} from "./endingStage";

const titles:Record<Ending,string>={
  main:"Urgencias",air:"Evacuación aérea",drain:"Al otro lado del desagüe",
  core:"El último turno",failed:"Protocolo fallido",lost:"Silencio en el hospital",abandoned:"Pasillos vacíos"
};

let close:undefined|(()=>void);
export const finaleActive=()=>!!close;

export type EndingData=Pick<GameEndEvent,"phase"|"route"|"evacuees"|"message"|"finale">;
export function showFinale(event:EndingData,preview=false){
  close?.();
  const f=event.finale;
  const kind:Ending=f?.result==="failed"?"failed":event.route??(event.phase==="lost"?"lost":"abandoned");
  const people=event.evacuees??[];
  const stage=createStage(kind,kind==="failed"?[]:people);
  const sound=endingAudio(kind,stage.duration);
  const root=preview?document.createElement("dialog"):document.createElement("div");
  root.id="last-turn";
  root.innerHTML='<canvas width="880" height="440"></canvas><article></article><button>Omitir ›</button>';
  shell.append(root);
  const sheet=root.querySelector("canvas")!;
  const ctx=sheet.getContext("2d")!;
  const card=root.querySelector("article")!;
  const btn=root.querySelector("button")!;
  const title=document.createElement("strong");
  if(f && (f.result==="overload" || f.result==="evacuated")){
    title.textContent=f.result==="overload"?"DETONACIÓN ANTICIPADA":"EVACUACIÓN COMPLETA";
    card.append("HOSPITAL SAN TELMO",title,event.message);
  }else if(f && kind==="core"){
    const operator=f.winners?.includes(state.me?.id??"")??(f.operator===state.me?.id);
    const saved=f.saved.includes(state.me?.id??"");
    const victory=f.result==="success";
    title.textContent=f.name;
    const text=f.solo?"No sé quién eres… pero gracias a ti, nadie más tendrá que pasar por esto.":
      victory && (f.winners?.length??0)>1?"Se quedaron juntos para que los demás pudieran escapar.":victory?"Entró buscando una salida.\nSe quedó para que los demás pudieran encontrarla.":"El hospital cayó. Nadie llegó a la salida.";
    card.append(victory?"EN MEMORIA DE":"SACRIFICIO EN VANO",title,text);
    if(victory && (operator || saved)){
      const reward=document.createElement("p");
      reward.textContent=operator?"Victoria por sacrificio · Bata desbloqueada":"Nunca te olvidaré · Evacuación completada";
      reward.style.color="#ffa778";card.append(reward);
    }
  }else{
    title.textContent=titles[kind];
    card.append("HOSPITAL SAN TELMO",title,event.message);
  }
  if(people.length && kind!=="failed"){
    const names=document.createElement("p");
    names.textContent=(people.length===1?"Escapó · ":"Escaparon · ")+people.map(p=>p.name).join(" · ");
    card.append(names);
  }
  const room=state.room?.code;
  let previous=performance.now(),time=0,frame=0;
  function stop(){
    if(close!==stop)return;
    sound?.stop();
    cancelAnimationFrame(frame);
    if(root instanceof HTMLDialogElement){root.onclose=null;root.close();}
    root.remove();stage.dispose();close=undefined;
  }
  close=stop;
  if(root instanceof HTMLDialogElement){
    const back=document.createElement("button");
    back.textContent="Volver a finales";
    back.onclick=stop;
    root.append(back);
    root.onclose=stop;
    root.showModal();
  }
  btn.onclick=()=>{sound?.stop();if(time>=stage.duration)stop();else time=stage.duration+.7;};
  btn.focus({preventScroll:true});
  function draw(now:number){
    if(time>stage.duration+6 || (!preview && (!state.room || state.room.code!==room || state.room.phase==="lobby")))return stop();
    frame=requestAnimationFrame(draw);
    const dt=(now-previous)/1000;
    if(dt<.016)return;
    previous=now;
    time+=Math.min(dt,.1);
    const end=time-stage.duration;
    if(end<0){
      sound?.update(time);
      stage.draw(time,Math.min(.05,dt),ctx);
    }else if(btn.textContent!=="Continuar"){
      sound?.stop();
      btn.textContent="Continuar";
    }
    sheet.style.opacity=String(Math.max(0,Math.min(1,time*4,-end*2)));
    card.style.opacity=String(Math.max(0,Math.min(1,end*1.6)));
  }
  frame=requestAnimationFrame(draw);
  return stop;
}
