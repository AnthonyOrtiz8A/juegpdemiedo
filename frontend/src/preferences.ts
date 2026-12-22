import { $, shell } from "./dom";
import { setVolume } from "./audio";
import { state } from "./state";
import { getScene } from "./runtime";
import { socket } from "./network";

const key = "pasillo.options.v1";
const defaults = { scale:0, sensitivity:1, volume:.75, look:0, flicker:true, metrics:true };
function load(){
  try { return {...defaults,...JSON.parse(localStorage.getItem(key) || "{}")} as typeof defaults; }
  catch { return {...defaults}; }
}
export const options=load();
setVolume(options.volume);
export function initOptions(){
  const dialog=$<HTMLDialogElement>("#options");
  const volume=$<HTMLInputElement>("#volume");
  const speed=$<HTMLInputElement>("#sensitivity");
  const scale=$<HTMLSelectElement>("#graphics");
  const metrics=$<HTMLInputElement>("#show-metrics");
  const lights=$<HTMLInputElement>("#flashes");
  const styles=Array.from(dialog.querySelectorAll<HTMLButtonElement>(".uniforms button"));
  volume.value=String(options.volume*100);
  speed.value=String(options.sensitivity*100);
  scale.value=String(options.scale);
  lights.checked=options.flicker;
  metrics.checked=options.metrics;
  function refresh(){
    styles.forEach((btn,i)=>btn.setAttribute("aria-pressed",String(i===options.look)));
    $("#vol-value").textContent=volume.value+"%";
    $("#sens-value").textContent=speed.value+"%";
    getScene().setRenderScale(options.scale || 1);
  }
  function save(){
    options.volume=+volume.value/100;
    setVolume(options.volume);
    options.sensitivity=+speed.value/100;
    options.scale=+scale.value;
    options.flicker=lights.checked;
    options.metrics=metrics.checked;
    try{localStorage.setItem(key,JSON.stringify(options));}catch{}
    refresh();
  }
  refresh();
  dialog.addEventListener("input",save);
  styles.forEach((btn,i)=>btn.onclick=()=>{
    options.look=i;
    if(state.connected && state.room) socket.emit("profile:set",i);
    save();
  });
  for(const id of ["#customize","#pause-settings"]){
    $(id).onclick=()=>dialog.showModal();
  }
  dialog.addEventListener("close",()=>shell.focus());
}
