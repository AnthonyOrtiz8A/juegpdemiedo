import { cargoParts, colors } from "../../shared/expansion";
import { objects } from "../../shared/book";
import { PARTS } from "../../shared/map";
import type { OpenRoom } from "../../shared/room";
import { $, canvas, isTouch } from "./dom";
import { ownedItems, type Item } from "./inventory";
import { state,playing } from "./state";
import { bindAction, releasePointerLock, resetInput } from "./input";
import { socket } from "./network";
import "./pack.css";

const shapes:Record<string,string>={
  fuse:'<path fill="#e9ede4" d="M22 13h20v38H22z"/><path stroke="#eea84e" stroke-width="8" d="M20 16h24M20 48h24M23 32h18"/><path d="M32 4v8M32 52v8"/>',
  flashlight:'<path fill="#556b6d" d="M18 25h34v13H18z"/><path fill="#9babab" d="M12 21h10l8 5v11l-8 5H12z"/><path stroke="#a3ffde" stroke-width="5" d="M12 22v19"/><path stroke="#fa5" d="M34 30h6"/>',
  medkit:'<rect fill="#c24131" x="8" y="18" width="48" height="34" rx="6"/><path d="M23 18v-7h18v7"/><path stroke="white" stroke-width="6" d="M32 25v19M23 35h18"/>',
  tablet:'<rect fill="#16272b" x="6" y="14" width="52" height="37" rx="4"/><path fill="#487374" d="M11 19h42v26H11z"/><path d="M12 32h40M32 19v26"/><circle fill="#ec6747" cx="46" cy="25" r="3"/>',
  flashbang:'<rect x="20" y="19" width="24" height="36" rx="5" fill="#33454d"/><path d="M22 28h20M22 46h20" stroke="#86e3ff" stroke-width="4"/><path d="M27 19v-7h18l4 24M28 32v9m8-9v9"/><circle cx="21" cy="13" r="6"/>',
  flare:'<path fill="#df5335" d="M27 21h10v33H27z"/><path stroke="#f6c285" stroke-width="6" d="M32 12v8"/><path d="M27 42h10M27 48h10M17 13l4 4M43 17l4-4"/>',
  adrenaline:'<path fill="#36bba1" d="M25 19h14v25H25z"/><path d="M32 44v13M32 9v10M25 9h14M20 19h24M25 26h6M25 33h6"/>',
  cable:'<g stroke="#e2a46b" stroke-width="4"><circle cx="31" cy="31" r="20"/><circle cx="31" cy="31" r="13"/><path d="M32 44l19 10"/></g>',
  lever:'<path fill="#617372" d="M12 43h40v10H12z"/><path stroke-width="6" d="M32 44V19"/><circle fill="#f26647" cx="32" cy="15" r="8"/>',
  switch:'<rect x="17" y="10" width="30" height="44" rx="4" fill="#778589"/><path fill="#262b2d" d="M24 17h16v30H24z"/><path fill="#fca352" d="M23 17h18v14H23z"/>',
  fuel:'<path fill="#bb432d" d="M12 20h9l6-10h19v10h6v34H12z"/><path d="M14 13h8M24 30l16 16M24 46l16-16M31 16h9"/>',
  cutters:'<path stroke="#ff8752" stroke-width="5" d="M15 53l17-26 17 26"/><path d="M20 10l12 17 12-17"/>',
  radio:'<rect fill="#40535a" x="14" y="21" width="36" height="33" rx="4"/><path d="M19 21V7M24 30h16M24 36h16"/><circle fill="#fab173" cx="39" cy="45" r="4"/>',
  valve:'<circle stroke="#e4512a" stroke-width="6" cx="32" cy="32" r="21"/><path d="M32 11v42M14 21l36 22M14 43l36-22"/><circle fill="#f6b661" cx="32" cy="32" r="6"/>',
  antenna:'<path d="M32 8v44M20 52h24M16 15h32M12 24h40M17 33h30"/><circle fill="#ffa166" cx="32" cy="10" r="4"/>'
};
const cards:Record<string,string>={black:"#17171f",blue:"#4d9deb",amber:"#db9238",red:"#d95743",white:"#e0e9df",purple:"#9668cf",yellow:"#e8ca49"};
function picture(id:string){
  const art=cards[id]?'<rect x="6" y="14" width="52" height="36" rx="5" fill="'+cards[id]+'"/><path stroke="#141c20" stroke-width="7" d="M7 26h50"/><path d="M14 40h17"/>':
    shapes[id]??shapes[id.split("-")[0]]??shapes.radio;
  return '<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="#d7e9e6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">'+art+'</svg>';
}
const pack=()=>$<HTMLDialogElement>("#pack");
let last="";
export function syncPack(){
  const {me,room}=state;
  const active=playing() && me?.role==="survivor" && !me.caught && !state.tabletOpen;
  $("#backpack").hidden=!isTouch || !active;
  if(!active || !room || !me){pack().close();return;}
  if(!pack().open)return;
  const usable=ownedItems(me);
  const personal:string[]=[...usable,...PARTS.filter(k=>me.parts[k]),...cargoParts.filter(p=>room.extra?.carriers?.[p.id]===me.id).map(p=>p.id)];
  const shared=[...room.cards.filter(k=>colors[k]),...room.shift.radio?["radio"]:[],...room.extra?.done.includes("cutters")?["cutters"]:[]];
  const core=room.extra?.core;
  if(core?.digits.length)shared.push("black");
  if(core?.fuses)shared.push("fuse");
  const count:Record<string,number>={black:core?.digits.length??0,fuse:core?.fuses??0,medkit:me.medkits,adrenaline:me.doses,flare:me.flares,flashbang:me.flashbangs,...me.parts};
  const key=JSON.stringify([personal,shared,count,Math.ceil(me.battery),state.selectedItem]);
  if(last===key)return;
  last=key;
  const tiles=(ids:string[])=>ids.map(id=>{
    const n=count[id],icon=picture(id);
    const name=objects[id]+(n?" ×"+n:id==="flashlight"?" · "+Math.ceil(me.battery)+"%":"");
    const selectable=usable.includes(id as Item);
    return '<button '+(selectable?'data-item="'+id+'" aria-pressed="'+(state.selectedItem===id)+'"':'disabled')+'>'+icon+name+'</button>';
  }).join("");
  $("#pack-content").innerHTML='<section>'+tiles(personal)+'</section>'+(shared.length?'<h3>Equipo compartido</h3><section>'+tiles(shared)+'</section>':'');
}
export function showPack(){
  if(!playing() || state.me?.role!=="survivor" || state.me.caught || state.tabletOpen)return;
  resetInput();
  releasePointerLock();
  pack().showModal();
  syncPack();
}
export function initPack(select:(item:Item)=>void,join:()=>void){
  $("#app").insertAdjacentHTML("beforeend",'<dialog id="pack" aria-label="Mochila"><form method="dialog"><button aria-label="Cerrar mochila">×</button></form><h2>Mochila</h2><p>Selecciona un objeto para equiparlo.</p><div id="pack-content"></div></dialog>');
  bindAction($("#backpack"),showPack);
  pack().onkeydown=e=>{
    e.stopPropagation();
    if(e.code==="KeyI" && !e.repeat)pack().close();
  };
  pack().onclose=()=>{
    if(playing() && !isTouch && !state.me?.caught && !state.tabletOpen)void canvas.requestPointerLock?.()?.catch(()=>{});
  };
  $("#pack-content").onclick=e=>{
    const item=(e.target as Element).closest<HTMLButtonElement>("[data-item]")?.dataset.item;
    if(item){pack().close();select(item as Item);}
  };
  socket.on("rooms:list",(list:OpenRoom[])=>{
    $("#room-browser").hidden=!list.length;
    $("#open-rooms").replaceChildren(...list.map(room=>{
      const btn=document.createElement("button"),name=document.createElement("b"),meta=document.createElement("span");
      name.textContent=room.host;
      meta.textContent=(room.mode==="extended"?"Con extensiones":"Original")+" · "+room.count+" en sala";
      btn.append(name,meta);
      btn.onclick=()=>{$<HTMLInputElement>("#room-code").value=room.code;join();};
      return btn;
    }));
  });
  socket.on("disconnect",()=>{$("#room-browser").hidden=true;});
}
