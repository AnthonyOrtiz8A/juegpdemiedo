import { floorOf, floorNumber, type Level, type Marker, type makeReview } from "./reviewMap";
import { resolveMove, type Obstacle, type Point } from "../../shared/map";
import { isTouch } from "./dom";

const colors:Record<Marker["type"],string>={
  Objeto:"#ffab6c",Destino:"#ace4a6",Cámara:"#96d8f2",Sala:"#e0e4de",
  Escondite:"#c5b2ed",Cajón:"#dfc486",Escalera:"#a8d5bf"
};
const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
type Model=ReturnType<typeof makeReview>;

export function createPlan(
  dialog:HTMLDialogElement, model:Model, layout:Obstacle[], pos:Point, yaw:number,
  jump:(p:Point,marker?:Marker)=>void, shuffle:()=>void
){
  dialog.innerHTML=`
    <header>
      <h2>Plano</h2>
      <select aria-label="Piso del plano"></select>
      <button id="review-shuffle">Redistribuir objetos</button>
      <button id="review-close" autofocus>Volver al 3D</button>
    </header>
    <div class="review-sheet">
      <div class="review-drawing">
        <svg aria-label="Plano interactivo de la planta"></svg>
        <p>Toca el plano para ir a ese punto</p>
      </div>
      <div class="review-index">
        <input type="search" aria-label="Buscar en todos los pisos" placeholder="Buscar en todos los pisos" autocomplete="off">
        <div class="review-key"></div>
        <div class="review-results"></div>
      </div>
    </div>`;
  const floors=dialog.querySelector("select")!;
  const input=dialog.querySelector("input")!;
  const svg=dialog.querySelector("svg")!;
  const results=dialog.querySelector<HTMLElement>(".review-results")!;
  const key=dialog.querySelector<HTMLElement>(".review-key")!;
  const here=floorOf(pos.x);
  for(const l of model.floors)floors.add(new Option(floorNumber(l.n)+"  "+l.name,String(l.n)));
  floors.value=String(here);
  let filter="";
  const floor=()=>model.floors.find(l=>l.n===Number(floors.value))!;
  const buttons=["Todo",...Object.keys(colors)];
  for(const label of buttons){
    const button=document.createElement("button");
    button.textContent=label;
    button.style.setProperty("--point",colors[label as Marker["type"]]??"#fff");
    button.onclick=()=>{filter=label==="Todo"?"":label;refresh();};
    key.append(button);
  }
  function refresh(){
    const l=floor(),q=plain(input.value);
    const visible=model.markers.filter(p=>(!filter || p.type===filter) && (q
      ? plain([p.name,p.type,p.id,model.floors.find(f=>f.n===floorOf(p.x))?.name].join(" ")).includes(q)
      : floorOf(p.x)===l.n));
    for(const b of key.querySelectorAll("button"))b.setAttribute("aria-pressed",String((filter||"Todo")===b.textContent));
    results.replaceChildren();
    results.scrollTop=0;
    if(!visible.length)results.textContent="Sin resultados. Prueba otra categoría o búsqueda.";
    draw(l,visible);
    visible.forEach((p,i)=>{
      const btn=document.createElement("button");
      btn.style.setProperty("--point",colors[p.type]);
      btn.innerHTML=`<span>${p.name}<small>${p.type} · ${p.id??(p.x+", "+p.z)}</small></span><b>${floorNumber(floorOf(p.x))}</b>`;
      btn.onclick=()=>jump(p,p);
      const mark=svg.querySelector('[data-index="'+i+'"]');
      if(mark){
        btn.onmouseenter=btn.onfocus=()=>mark.classList.add("focused");
        btn.onmouseleave=btn.onblur=()=>mark.classList.remove("focused");
      }
      results.append(btn);
    });
  }
  function draw(l:Level,visible:Marker[]){
    const w=l.right-l.left,h=l.bottom-l.top;
    const r=Math.max(w,h)*.012;
    svg.setAttribute("viewBox",[l.left-1,l.top-1,w+2,h+2].join(" "));
    const ink=[
      `<defs><pattern id="review-grid" width="2" height="2" patternUnits="userSpaceOnUse"><path d="M0 2V0H2" stroke="#35443e" stroke-width=".07" fill="none"/></pattern></defs>`,
      `<rect x="${l.left}" y="${l.top}" width="${w}" height="${h}" fill="url(#review-grid)" stroke="#85958a" stroke-width=".17"/>`
    ];
    for(const o of layout){
      const x=Math.max(o.x-o.w/2,l.left),z=Math.max(o.z-o.d/2,l.top);
      const width=Math.min(l.right,o.x+o.w/2)-x, depth=Math.min(l.bottom,o.z+o.d/2)-z;
      if(width<=0 || depth<=0)continue;
      const color=model.closed.includes(o.id)?"#d08165":o.kind==="wall"?"#97a59c":"#495c54";
      ink.push(`<rect x="${x}" y="${z}" width="${width}" height="${depth}" fill="${color}" stroke="${color}" stroke-width=".10"/>`);
    }
    visible.forEach((p,i)=>{
      if(floorOf(p.x)!==l.n)return;
      ink.push(`<circle data-index="${i}" cx="${p.x}" cy="${p.z}" r="${r}" fill="${colors[p.type]}" stroke="#111b17" stroke-width="${r*.27}"><title>${p.name}</title></circle>`);
    });
    if(l.n===here){
      const x=Math.min(l.right,Math.max(l.left,pos.x)),z=Math.min(l.bottom,Math.max(l.top,pos.z));
      ink.push(`<path transform="translate(${x} ${z}) rotate(${-yaw*180/Math.PI}) scale(${r})" d="M0 -2.1 L1.5 1.6 L0 1 L-1.5 1.6Z" fill="#fff" stroke="#0f1713" stroke-width=".35" pointer-events="none"/>`);
    }
    svg.innerHTML=ink.join("");
    svg.onclick=e=>{
      const ctm=svg.getScreenCTM();
      if(!ctm)return;
      const {x,y:z}=new DOMPoint(e.clientX,e.clientY).matrixTransform(ctm.inverse());
      const nearby=visible.filter(p=>floorOf(p.x)===l.n);
      const distance=(p:Point)=>Math.hypot(p.x-x,p.z-z);
      const p=nearby.sort((a,b)=>distance(a)-distance(b))[0];
      if(p && distance(p)<Math.max(r, (isTouch?8:5)/ctm.a))return jump(p,p);
      if(x<l.left || x>l.right || z<l.top || z>l.bottom)return;
      const free=resolveMove(x,z,false,layout);
      if(floorOf(free.x)===l.n)jump(free);
    };
  }
  input.oninput=refresh;
  input.onkeydown=e=>{if(e.key==="Enter")results.querySelector("button")?.click();};
  floors.onchange=()=>{input.value="";refresh();};
  dialog.querySelector<HTMLButtonElement>("#review-close")!.onclick=()=>dialog.close();
  dialog.querySelector<HTMLButtonElement>("#review-shuffle")!.onclick=shuffle;
  refresh();
}
