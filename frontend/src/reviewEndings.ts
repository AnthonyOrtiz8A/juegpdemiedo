import { unlockAudio } from "./audio";
import { showFinale, type EndingData } from "./finale";
import { resetInput } from "./input";
import { options } from "./preferences";

const choices=[
  ["main","Urgencias","La salida cedió. El grupo escapó del hospital."],
  ["air","Helicóptero","El helicóptero evacuó al grupo desde la azotea."],
  ["drain","Desagüe","El grupo escapó por los túneles de contención."],
  ["core","Sacrificio · rescate del grupo",""],
  ["solo","Sacrificio · en solitario",""],
  ["vain","Sacrificio en vano",""],
  ["overload","Sacrificio · segundo fallo","Dos rondas fallidas. El núcleo explotó antes de tiempo."],
  ["evacuated","Sacrificio · evacuación completa","Todos los supervivientes llegaron a Urgencias."],
  ["failed","Protocolo fallido anterior","Protocolo fallido. El celador sigue libre."],
  ["lost","Derrota · el celador","El hospital se quedó sin supervivientes con vida."],
  ["abandoned","Victoria · abandono del monstruo","El monstruo abandonó la partida. Los supervivientes ganan."]
] as const;

export function initEndingReview(root:HTMLElement,open:HTMLButtonElement){
  const dialog=document.createElement("dialog");
  dialog.id="review-cinema";
  dialog.setAttribute("aria-labelledby","cinema-title");
  dialog.innerHTML=`
    <h2 id="cinema-title">Finales</h2>
    <label>Escena<select id="cinema-scene"></select></label>
    <div class="cinema-cast">
      <label>Supervivientes<select id="cinema-count"></select></label>
      <label>Primer uniforme<select id="cinema-look"></select></label>
    </div>
    <p>Vista previa local con personajes de prueba. No afecta al diario ni a los logros.</p>
    <div class="cinema-actions"><button id="cinema-play">Reproducir</button><button id="cinema-close">Volver al mapa</button></div>`;
  root.append(dialog);
  const [scene,count,look]=dialog.querySelectorAll("select");
  for(const [id,title] of choices)scene.add(new Option(title,id));
  for(let n=1;n<=12;n++)count.add(new Option(String(n),String(n)));
  count.value="3";
  const uniforms=document.querySelectorAll(".uniforms button");
  uniforms.forEach((button,i)=>look.add(new Option(button.textContent!.trim(),String(i))));
  look.value=String(options.look);
  const cast=dialog.querySelector<HTMLElement>(".cinema-cast")!;
  scene.onchange=()=>{cast.hidden=!["main","air","drain","core","overload","evacuated"].includes(scene.value);};
  let stopPreview:(()=>void)|undefined;
  open.onclick=()=>{
    resetInput();
    dialog.showModal();
    scene.focus();
  };
  dialog.querySelector<HTMLButtonElement>("#cinema-close")!.onclick=()=>dialog.close();
  dialog.querySelector<HTMLButtonElement>("#cinema-play")!.onclick=()=>{
    unlockAudio();
    const [id,,message]=choices[scene.selectedIndex];
    const name=document.querySelector<HTMLInputElement>("#player-name")!.value.trim() || "Alex";
    const evacuees=Array.from({length:cast.hidden?0:Number(count.value)},(_,i)=>({
      id:"demo-"+i,name:i===0 && id!=="core"?name:"Jugador "+(i+1),
      look:(Number(look.value)+i)%uniforms.length
    }));
    const data:EndingData={message,evacuees,phase:"won"};
    if(id==="main" || id==="air" || id==="drain")data.route=id;
    else if(id==="lost")data.phase="lost";
    else if(id!=="abandoned"){
      data.route="core";
      const result=id==="failed" || id==="vain" || id==="overload" || id==="evacuated"?id:"success";
      if(result==="failed" || result==="vain")data.phase="lost";
      data.finale={name,operator:"demo-operator",solo:id==="solo",result,saved:evacuees.map(p=>p.id)};
    }
    stopPreview=showFinale(data,true);
  };
  return {dialog,stop(){stopPreview?.();dialog.close();}};
}
