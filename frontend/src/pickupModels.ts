import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PickupKind } from "../../shared/map";

const graphite=0x26363c, steel=0x98aab1, white=0xeff8ec, rubber=0x101c23;
export const accents:Record<PickupKind,number>={
  black:0xff6060,fuse:0xffbd52,
  "report-a":0xffc34f, "report-b":0x61cfff, radio:0x84ffbe,
  adrenaline:0x45ffda, medkit:0xff554e, battery:0xaaf567, flashbang:0xa2dcff, flare:0xff883e, tablet:0x85ffdf,
  yellow:0xffdf28,red:0xfa3737,purple:0xc583ff,white:0xfaffff,
  blue:0x51b3ff, amber:0xffb638, cable:0xf89339, lever:0xff6040, switch:0xffd14a
};
const models=new Map<PickupKind,T.BufferGeometry>();
const finish=new T.MeshBasicMaterial({vertexColors:true});

// Un solo dibujo por objeto. La luz de los biseles se calcula una vez para
// que los detalles se distingan incluso durante un apagón.
function build(kind:PickupKind) {
  const pieces:T.BufferGeometry[]=[];
  const key=new T.Vector3(-.35,.83,.45).normalize();
  const accent=accents[kind];
  function add(geometry:T.BufferGeometry,color:number,x:number,y:number,z:number,angle=0) {
    const g=geometry.index ? geometry.toNonIndexed() : geometry;
    if(g!==geometry)geometry.dispose();
    g.rotateZ(angle).translate(x,y,z);
    const normal=g.getAttribute("normal"), n=new T.Vector3(), rgb=new T.Color(color);
    const colors=new Float32Array(normal.count*3);
    for(let i=0;i<normal.count;i++){
      n.fromBufferAttribute(normal,i);
      const light=.55+.52*Math.max(0,key.dot(n))+.11*Math.abs(n.z);
      colors.set([rgb.r*light,rgb.g*light,rgb.b*light],i*3);
    }
    g.setAttribute("color",new T.BufferAttribute(colors,3));
    g.deleteAttribute("normal");
    g.deleteAttribute("uv");
    pieces.push(g);
  }
  function box(c:number,w:number,h:number,d:number,x=0,y=0,z=0,r=0,angle=0){
    add(r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d),c,x,y,z,angle);
  }
  function tube(c:number,r:number,h:number,y=0,x=0,z=0,top=r){
    add(new T.CylinderGeometry(top,r,h,12),c,x,y,z);
  }
  let tilt=0;
  if(kind==="black"){
    box(rubber,.55,.35,.036,0,0,0,.018);
    for(const s of [-1,1]){
      box(steel,.5,.036,.005,0,.117,s*.02);
      box(accent,.08,.08,.005,-.15,-.04,s*.02,0,Math.PI/4);
      for(let j=0;j<5;j++)box(white,.012,.066,.003,.045+j*.031,-.04,s*.02);
    }
  }else if(kind==="fuse"){
    tube(white,.098,.33);
    for(const s of [-1,1]){
      tube(0xd49950,.112,.09,s*.18);
      box(steel,.087,.098,.024,0,s*.26);
    }
    tube(accent,.103,.075);
    tilt=-.43;
  }else if(kind==="report-a" || kind==="report-b"){
    // Carpeta con pestaña, páginas y una etiqueta de color para cada informe.
    box(0xb78c54,.42,.51,.033,0,0,0,.012);
    box(accent,.18,.074,.024,-.106,.258,0,.008);
    box(white,.374,.46,.019,0,-.003,.024,.006);
    box(steel,.144,.05,.027,0,.218,.042,.008);
    box(accent,.31,.053,.007,0,.132,.038);
    for(let i=0;i<6;i++)box(i===4?0xb5483e:graphite,i%3===2?.19:.3,.013,.006,i%3===2?-.055:0,.062-i*.043,.038);
    box(accent,.40,.074,.007,0,.14,-.019);
  }else if(kind==="radio"){
    box(rubber,.225,.38,.139,0,-.04,0,.028);
    box(graphite,.191,.33,.024,0,-.04,.072,.01);
    box(accent,.156,.074,.01,0,.043,.09,.006);
    for(let i=0;i<5;i++)box(rubber,.155,.014,.014,0,-.058-i*.025,.089);
    tube(rubber,.017,.216,.244,-.068);
    tube(steel,.027,.045,.168,.057);
    box(accent,.026,.084,.048,-.108,0,0,.009);
  }else if(kind==="adrenaline"){
    // Autoinyector con émbolo, escala graduada y protector de la aguja.
    tube(white,.074,.36);
    tube(accent,.077,.21,-.025);
    tube(graphite,.08,.055,.15);
    tube(graphite,.078,.047,-.175);
    tube(steel,.034,.107,.237);
    tube(accent,.088,.036,.302);
    tube(white,.038,.061,-.23,0,0,.066);
    tube(accent,.029,.102,-.31);
    box(white,.245,.026,.09,0,.184,0,.012);
    for(const side of [-1,1]){
      for(let i=0;i<5;i++)box(graphite,i%2?.035:.065,.011,.009,-.013,.052-i*.039,side*.077);
      box(accent,.024,.046,.012,0,.15,side*.08);
      box(accent,.046,.018,.012,0,.15,side*.08);
    }
    tilt=-.61;
  }else if(kind==="medkit"){
    box(0xb52430,.55,.345,.27,0,0,0,.048);
    box(graphite,.554,.348,.038,0,0,0,.012);
    box(graphite,.224,.092,.065,0,.21,0,.022);
    box(rubber,.15,.045,.07,0,.196);
    for(const side of [-1,1]){
      box(0xf84b46,.438,.276,.025,0,0,side*.137,.012);
      box(white,.061,.196,.012,0,0,side*.155);
      box(white,.196,.061,.014,0,0,side*.155);
      box(steel,.061,.025,.103,side*.179,.175,0,.008);
      for(const y of [-.115,.115])box(graphite,.061,.087,.28,side*.242,y,0,.018);
    }
  }else if(kind==="battery"){
    tube(graphite,.119,.43);
    tube(accent,.122,.25);
    tube(0xee9745,.123,.078,.182);
    tube(steel,.06,.04,.241);
    for(const side of [-1,1]){
      tube(rubber,.126,.021,side*.132);
      box(white,.025,.064,.01,0,.183,side*.123);
      box(white,.064,.02,.012,0,.183,side*.123);
      box(white,.067,.018,.012,0,-.178,side*.119);
      for(const i of [-1,1])box(graphite,.045,.108,.013,0,i*.041,side*.122,0,-.45);
      box(graphite,.094,.024,.012,0,0,side*.122);
    }
    tilt=.48;
  }else if(kind==="flashbang"){
    tube(graphite,.118,.32);
    for(const side of [-1,1]){
      tube(steel,.126,.038,side*.146);
      tube(0x65ccef,.12,.028,side*.094);
      for(let i=-1;i<=1;i++)box(rubber,.032,.094,.024,i*.065,0,side*(.115-.019*Math.abs(i)));
    }
    tube(rubber,.065,.07,.19);
    box(steel,.186,.029,.069,.043,.24,0,.006);
    box(steel,.026,.22,.064,.149,.14,0,.006,.14);
    add(new T.TorusGeometry(.049,.009,5,14),steel,-.089,.217,0);
    tilt=.23;
  }else if(kind==="flare"){
    tube(0xe33925,.064,.48);
    tube(graphite,.07,.18,-.173);
    for(let i=0;i<5;i++)tube(steel,.072,.009,-.23+i*.029);
    for(const y of [.01,.12])tube(white,.066,.029,y);
    tube(steel,.077,.044,.206);
    tube(accent,.08,.094,.27);
    tube(white,.049,.01,.32);
    tilt=-.34;
  }else if(kind==="blue" || kind==="amber" || kind==="red" || kind==="yellow" || kind==="white" || kind==="purple"){
    box(kind==="white"?steel:white,.508,.326,.026,0,0,0,.012);
    box(accent,.51,.082,.029,0,.109);
    box(graphite,.101,.023,.035,0,.119);
    box(steel,.15,.18,.032,-.148,-.041);
    tube(graphite,.038,.068,-.012,-.148);
    box(graphite,.098,.04,.039,-.148,-.099,0,.012);
    for(let i=0;i<3;i++)box(graphite,.22-i*.035,.015,.034,.068,.025-.038*i);
    for(let i=0;i<14;i++)box(rubber,i%3?.006:.012,.046,.035,-.035+i*.018,-.111);
    tilt=-.13;
  }else if(kind==="tablet"){
    box(rubber,.59,.39,.068,0,0,0,.032);
    box(0x124b4b,.512,.304,.012,0,0,.035);
    for(const x of [-.123,.123])for(const y of [-.07,.07]){
      box(0x0a262c,.231,.125,.009,x,y,.044);
      box(0x47978a,.098,.068,.006,x-.025,y-.017,.05);
      box(0x174549,.04,.048,.008,x-.018,y-.025,.053);
      box(accent,.046,.01,.008,x-.08,y+.045,.05);
      box(0xff5743,.014,.014,.008,x+.09,y+.043,.05);
    }
    box(steel,.015,.068,.006,.273,0,.036);
    box(graphite,.091,.01,.01,0,.171,.035);
  }else if(kind==="lever"){
    box(graphite,.256,.139,.173,0,-.216,0,.02);
    tube(steel,.036,.4,-.008);
    tube(graphite,.059,.077,-.12);
    box(accent,.385,.106,.107,0,.22,0,.032);
    for(const side of [-1,1])box(rubber,.031,.116,.116,.165*side,.22,0,.012);
    tilt=-.45;
  }else if(kind==="cable"){
    for(const z of [-.072,0,.072])add(new T.TorusGeometry(.207,.035,6,24),accent,0,0,z);
    for(const y of [-.205,.205])box(graphite,.08,.085,.227,0,y,0,.012);
    box(accent,.059,.215,.059,.207,-.117,.08);
    box(rubber,.098,.102,.09,.207,-.224,.08,.015);
    for(const x of [.185,.229])box(steel,.014,.069,.021,x,-.302,.08);
    tilt=.18;
  }else{
    box(white,.31,.44,.19,0,0,0,.026);
    box(graphite,.268,.241,.218,0,0,0,.012);
    for(const s of [-1,1]){
      box(accent,.197,.083,.06,0,.029,s*.131,.01);
      for(const x of [-.081,.081]){
        box(steel,.057,.052,.21,x,s*.169);
        box(rubber,.036,.011,.216,x,s*.169);
      }
      box(0x65f696,.047,.016,.015,0,-.071,s*.11);
    }
    tilt=-.12;
  }
  const merged=mergeGeometries(pieces)!;
  pieces.forEach(g=>g.dispose());
  return merged.rotateZ(tilt).rotateX(-.13);
}

export function pickupModel(kind:PickupKind){
  let geometry=models.get(kind);
  if(!geometry){
    geometry=build(kind);
    models.set(kind,geometry);
  }
  return new T.Mesh(geometry,finish);
}
