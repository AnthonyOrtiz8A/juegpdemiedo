import {achievements,objects,routes,useHint,discoveryHint,validEntries} from "../../shared/book";
import {socket} from "./network";
import {profile} from "./profile";
import { $ } from "./dom";
import "./book.css";

const key="pasillo.book."+profile;
const entries=new Set<string>();
const sections={item:"Objetos",badge:"Logros",exit:"Escapes"};
type Section=keyof typeof sections;
let tab:Section="item",inRound=false,storage="Guardado local";
const dialog=()=>$<HTMLDialogElement>("#archive");
const exitHints={main:"Reúne los informes y activa el generador.",air:"Pide rescate desde Contención y llega a la azotea.",drain:"Drena el túnel y abre la compuerta final.",core:"Completa la autodestrucción en el núcleo."};

function render(){
  const data=tab==="item"?objects:tab==="badge"?achievements:routes;
  const keys=Object.keys(data).filter(id=>entries.has("secret:core") || !["core","black","fuse","sacrifice","memory","alone","stable","vain","failed"].includes(id));
  const count=keys.filter(id=>entries.has(tab+":"+id)).length;
  $("#archive-tabs").hidden=inRound;
  for(const button of document.querySelectorAll<HTMLButtonElement>("#archive-tabs button")){
    button.setAttribute("aria-pressed",String(button.dataset.tab===tab));
  }
  $("#archive-title").textContent=sections[tab];
  $("#archive-count").textContent=count+" / "+keys.length;
  $("#archive-storage").textContent=storage;
  $("#archive-progress").style.width=100*count/keys.length+"%";
  $("#archive-guide").textContent=tab==="item"?"Recoge y usa cada objeto. Las tarjetas y baterías se activan al recogerlas.":
    tab==="badge"?"Sigue las pistas de ambos bandos para completar el diario.":"Escapa con vida por cada ruta descubierta.";
  // Solo se muestran nombres y pistas del catálogo local.
  $("#archive-list").innerHTML=keys.map((id,i)=>{
    const open=entries.has(tab+":"+id);
    const found=tab==="item" && entries.has("found:"+id);
    const [title,hint]=tab==="badge"?achievements[id]:tab==="exit"?
      [routes[id as keyof typeof routes],exitHints[id as keyof typeof routes]]:
      [open || found?objects[id]:"Objeto bloqueado",open || found?useHint(id):discoveryHint(id)];
    const tag=open?"✓ "+(tab==="exit"?"Escapaste":"Desbloqueado"):found?"Por usar":"Bloqueado";
    const role=tab==="badge"?(["hunt","trace","blind","dark","failed","win"].includes(id)?"Celador":"Humano"):String(i+1).padStart(2,"0");
    return '<article class="'+(open?"unlocked":found?"found":"")+'"><small>'+role+" · "+tag+'</small><h3>'+title+'</h3><p>'+hint+'</p></article>';
  }).join("");
}
function add(list:string[]){
  for(const id of list)if(validEntries.has(id))entries.add(id);
  try{localStorage.setItem(key,JSON.stringify([...entries]));}catch{storage="Solo en esta sesión";}
  const coat=document.querySelector<HTMLButtonElement>(".uniforms button:nth-child(6)");
  if(coat)coat.hidden=!entries.has("look:coat");
  if(dialog().open)render();
}
function open(round:boolean){
  inRound=round;tab="item";render();
  dialog().showModal();dialog().scrollTop=0;
}
export function initBook(){
  $("#app").insertAdjacentHTML("beforeend",`<dialog id="archive" aria-labelledby="archive-title">
    <header><div><small>HOSPITAL SAN TELMO / DIARIO</small><h2 id="archive-title"></h2></div>
    <b id="archive-count"></b><form method="dialog"><button autofocus aria-label="Cerrar diario">×</button></form></header>
    <div class="archive-meter"><i id="archive-progress"></i></div>
    <nav id="archive-tabs">${Object.entries(sections).map(([id,text])=>'<button data-tab="'+id+'">'+text+'</button>').join("")}</nav>
    <p id="archive-guide"></p><section id="archive-list"></section><footer id="archive-storage"></footer>
  </dialog>`);
  $("#open-archive").onclick=()=>open(false);
  $("#round-items").onclick=()=>open(true);
  dialog().onkeydown=e=>e.stopPropagation();
  for(const button of document.querySelectorAll<HTMLButtonElement>("#archive-tabs button")){
    button.onclick=()=>{tab=button.dataset.tab as Section;render();};
  }
  try{add(JSON.parse(localStorage.getItem(key)??"[]"));}catch{}
  socket.on("book:sync",(list:string[])=>{storage="Neon conectado · Perfil de este navegador";add(list);});
  socket.on("book:add",add);
  socket.on("disconnect",()=>{storage="Guardado local · Servidor sin conexión";if(dialog().open)render();});
  socket.on("book:status",status=>{
    storage=status==="offline"?"Guardado local · Neon sin conexión":"Guardado en este navegador";
    if(dialog().open)render();
  });
}
