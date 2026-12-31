import { $,shell } from "./dom";
import { state,playing } from "./state";
import { options } from "./preferences";
import { rubPaddles } from "./aed";
import { ownedItems } from "./inventory";
import { selectCamera,setCameraZoom,showToast } from "./hud";
import { SECURITY_CAMERAS } from "../../shared/map";
import { pressTool,releaseTool } from "./shift";
import { pressBeat } from "./duel";
import { net } from "./network";
import { unlockAudio } from "./audio";
import type { InputActions } from "./input";
import { pad,stick,buttons } from "./padAxes";

// Máscara estándar W3C: A/B/X/Y, LB/RB, LT/RT, View/Menu, L3/R3 y cruceta.
const enum Btn {
  A=1<<0, B=1<<1, X=1<<2, Y=1<<3, LB=1<<4, RB=1<<5, LT=1<<6, RT=1<<7, View=1<<8, Menu=1<<9, L3=1<<10, R3=1<<11, Up=1<<12, Down=1<<13, Left=1<<14, Right=1<<15
}
let index=-1,previous=0,held="",nextMove=0,dir=0,blocked=false;
let actions:InputActions,up:()=>void;
const movement={x:0,y:0},look={x:0,y:0};
function release(){
  pad.x=pad.y=0;
  pad.sprint=pad.crouch=false;
  if(held){for(const k of held)releaseTool(k);held="";}
  up?.();
}
function disconnect(){
  release();previous=0;index=-1;
  pad.active=false;
  shell.classList.remove("pad-active");
}
export function initPad(input:InputActions,releaseInteract:()=>void){
  window.addEventListener("gamepadconnected",({gamepad})=>{
    if(gamepad.mapping!=="standard")showToast("El navegador no reconoce el esquema de este mando",4000);
  });
  actions=input;up=releaseInteract;
  window.addEventListener("gamepaddisconnected",e=>{if(e.gamepad.index===index)disconnect();});
  window.addEventListener("blur",()=>{release();blocked=true;});
  document.addEventListener("visibilitychange",()=>{if(document.hidden){release();blocked=true;}});
  const switchInput=()=>{pad.active=false;shell.classList.remove("pad-active");};
  window.addEventListener("pointerdown",switchInput,true);
  window.addEventListener("keydown",switchInput,true);
  window.addEventListener("mousemove",()=>{if(document.pointerLockElement && pad.active)switchInput();});
}

function keyboard(input:HTMLInputElement){
  const dialog=document.createElement("dialog");
  dialog.id="pad-keys";
  const display=document.createElement("output"),grid=document.createElement("div");
  const numeric=input.inputMode==="numeric";
  const chars=numeric?"1234567890":"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789Ñ ";
  grid.style.gridTemplateColumns="repeat("+(numeric?4:8)+", min(9vw,44px))";
  display.textContent=input.value;
  for(const char of [...chars,"⌫","OK"]){
    const button=document.createElement("button");
    button.textContent=char===" "?"␣":char;
    button.onclick=()=>{
      if(char==="OK"){dialog.close();return;}
      if(char==="⌫")input.value=input.value.slice(0,-1);
      else if(input.value.length<input.maxLength)input.value+=char;
      input.dispatchEvent(new Event("input",{bubbles:true}));
      display.textContent=input.value;
    };
    grid.append(button);
  }
  dialog.append(display,grid);
  $("#app").append(dialog);
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.onclose=()=>{dialog.remove();input.focus();};
  dialog.showModal();
}

function menu(root:HTMLElement,mask:number,down:number,now:number){
  const v=(mask&Btn.Up || movement.y<-.6)?-1:(mask&Btn.Down || movement.y>.6)?1:0;
  const h=(mask&Btn.Left || movement.x<-.6)?-1:(mask&Btn.Right || movement.x>.6)?1:0;
  const direction=v || 2*h;
  const step=direction && (dir!==direction || now>=nextMove);
  if(step)nextMove=now+(dir===direction?145:350);
  dir=direction;
  if(!down && !step)return;
  if(down&Btn.B || (state.paused && down&Btn.Menu)){
    if(root instanceof HTMLDialogElement)root.close();
    else if(state.paused)actions.setPaused(false);
    return;
  }
  const items=Array.from(root.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled),summary"))
    .filter(el=>el.getClientRects().length && !el.closest("[hidden]") && getComputedStyle(el).visibility!=="hidden");
  if(!items.length)return;
  const i=items.indexOf(document.activeElement as HTMLElement);
  const current=items[i];
  if(step && !v && current instanceof HTMLSelectElement){
    let j=current.selectedIndex+h;
    while(current.options[j]?.hidden || current.options[j]?.disabled)j+=h;
    if(current.options[j]){
      current.selectedIndex=j;
      current.dispatchEvent(new Event("input",{bubbles:true}));
      current.dispatchEvent(new Event("change",{bubbles:true}));
    }
    return;
  }
  if(step && !v && current instanceof HTMLInputElement && current.type==="range"){
    if(h>0)current.stepUp();else current.stepDown();
    current.dispatchEvent(new Event("input",{bubbles:true}));return;
  }
  if(step || !current){
    const columns=root.id==="pad-keys"?(items.length===12?4:8):1;
    const target=items[i<0?0:(i+(v*columns||h)+items.length)%items.length];
    target.focus({preventScroll:true});target.scrollIntoView({block:"nearest"});return;
  }
  if(down&Btn.A){
    if(current instanceof HTMLInputElement && current.type==="text")keyboard(current);
    else current.click();
  }
}

function tools(mask:number,beast:boolean){
  let keys="";
  if(beast){
    if(mask&Btn.LB)keys+="Z";
    if(mask&Btn.RB)keys+="U";
  }else{
    if(mask&Btn.Left)keys+="V";
    if(state.me?.hidden && mask&Btn.Right)keys+="N";
  }
  for(const k of held)if(!keys.includes(k))releaseTool(k);
  for(const k of keys)if(!held.includes(k))pressTool(k);
  held=keys;
}

export function pollPad(now:number,dt:number,review:boolean){
  if(!actions || !navigator.getGamepads || document.hidden || !document.hasFocus())return;
  let pads;
  try{pads=navigator.getGamepads();}catch{disconnect();return;}
  let p=pads[index];
  if(!p?.connected || p.mapping!=="standard"){
    if(index!==-1)disconnect();
    p=null;
    for(const device of pads)if(device?.connected && device.mapping==="standard"){p=device;break;}
    if(!p?.connected)return;
    index=p.index;
    pad.playStation=/sony|054c|dualsense|dualshock|wireless controller/i.test(p.id);
    showToast((pad.playStation?"Mando PlayStation":"Mando")+" conectado · Controles en Ajustes",3200);
  }
  const mask=buttons(p.buttons),down=mask&~previous;
  if(previous&Btn.X && !(mask&Btn.X))up();
  previous=mask;
  stick(p.axes[0],p.axes[1],movement);
  stick(p.axes[2],p.axes[3],look);
  if(blocked){blocked=false;return;}
  if(down || movement.x || movement.y || look.x || look.y){
    if(!pad.active){pad.active=true;shell.classList.add("pad-active");}
    if(down)unlockAudio();
  }
  const room=state.room,me=state.me;
  const modal=document.activeElement?.closest<HTMLDialogElement>("dialog[open]")??document.querySelector<HTMLDialogElement>("dialog[open]");
  if(modal || state.paused || (!review && room?.phase!=="playing")){
    release();
    const root=modal??document.getElementById("last-turn")??(state.paused?$("#pause-overlay"):room?.phase==="won" || room?.phase==="lost"?$("#end-screen"):$("#app"));
    menu(root,mask,down,now);
    return;
  }
  if(room?.introMs){release();if(down&Btn.A)document.getElementById("skip-intro")?.click();return;}
  if(!review && down&Btn.Menu){release();actions.setPaused(true);return;}
  if(room?.duel){release();if(down&Btn.A)pressBeat();return;}
  if(!review && !playing()){release();return;}
  if(!review && rubPaddles(look.x*dt*580)){release();return;}
  const dx=look.x*dt*options.sensitivity,dy=look.y*dt*options.sensitivity;
  if(state.tabletOpen){
    release();
    const pitch=SECURITY_CAMERAS[state.tabletCam].pitch;
    state.pan=Math.max(-1.15,Math.min(1.15,state.pan-dx*1.7));
    state.tilt=Math.max(-1.26-pitch,Math.min(.04-pitch,state.tilt-dy*1.4));
    if(down&(Btn.B|Btn.R3))actions.closeTablet();
    else if(down&(Btn.LB|Btn.RB))selectCamera(state.tabletCam+(down&Btn.LB?-1:1));
    else if(down&Btn.A)setCameraZoom(!state.zoom);
    return;
  }
  if(me?.caught && !review){
    release();
    if(down&(Btn.LB|Btn.RB))$(down&Btn.LB?"#watch-prev":"#watch-next").click();
    if(down&Btn.R3)actions.toggleTablet();
    return;
  }
  pad.x=movement.x;pad.y=movement.y;
  pad.sprint=!!(mask&Btn.LT);
  state.yaw-=dx*3;
  state.pitch=Math.min(1.2,Math.max(-1.2,state.pitch-dy*2.1));
  if(review){
    if(down&Btn.A)document.getElementById("review-test")?.click();
    if(down&Btn.Menu)document.getElementById("review-leave")?.click();
    if(down&Btn.Y)document.getElementById("review-light")?.click();
    if(down&Btn.View)document.getElementById("review-map")?.click();
    if(down&Btn.X)document.getElementById("review-endings")?.click();
    return;
  }
  const beast=me?.role==="monster";
  pad.crouch=!beast && !!(mask&Btn.B) && !pad.sprint;
  tools(mask,beast);
  if(!down || !me)return;
  if(down&Btn.View)return pressTool("J");
  if(down&Btn.A){
    const balance=$<HTMLButtonElement>("#balance");
    if(!balance.hidden)balance.click();
    else actions.vault();
  }
  if(down&Btn.X)actions.interact();
  if(beast){
    if(down&Btn.RT)actions.scare();
    if(down&Btn.LT)actions.monsterDash();
    if(down&Btn.B)actions.monsterJam();
    if(down&Btn.Y)pressTool("Y");
    if(down&Btn.Up)net.rage();
    if(down&Btn.Down)pressTool("B");
    if(down&Btn.Left)pressTool("X");
    if(down&Btn.Right)pressTool("K");
  }else{
    if(down&(Btn.LB|Btn.RB)){
      const items=ownedItems(me);
      actions.selectItem(items[(items.indexOf(state.selectedItem)+(down&Btn.LB?-1:1)+items.length)%items.length]);
    }
    if(down&Btn.RT)actions.useItem();
    if(down&Btn.Y)actions.useItem("flashlight");
    if(down&Btn.L3)actions.signal();
    if(down&Btn.R3)actions.useItem("tablet");
    if(down&Btn.Up)$("#backpack").click();
    if(down&Btn.Down)actions.giveMedkit();
    if(down&Btn.Right && !me.hidden)pressTool("L");
  }
}
