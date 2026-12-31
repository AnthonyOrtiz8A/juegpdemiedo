import { PICKUP_LABELS } from "./map.js";
import { cargoParts } from "./expansion.js";

export const routes={main:"Urgencias",air:"Helipuerto",drain:"Desagüe",core:"El último turno"};
export interface Evacuee { id:string; name:string; look:number }
export type EscapeRoute=keyof typeof routes;
export const objects:Record<string,string>={
  ...PICKUP_LABELS, flashlight:"Linterna",cutters:"Cizalla",
  ...Object.fromEntries(cargoParts.map(p=>[p.id,p.name]))
};
const uses:Record<string,string>={
  black:"Cada tarjeta revela dos cifras en el diario.", fuse:"Lleva dos al control del Laboratorio −2.",
  flashlight:"Enciéndela para detener al celador con el haz.",
  battery:"Recarga la linterna y la tableta al recogerla.",
  medkit:"Cura una lesión o entrega el botiquín a un compañero.",
  tablet:"Consulta las cámaras, incluso desde un escondite.",
  flashbang:"Lánzala cerca del celador para cegarlo durante tres segundos.",
  flare:"Lánzala para iluminar el pasillo y frenar al celador.",
  adrenaline:"Úsala para correr sin gastar resistencia y rescatar aliados.",
  cutters:"Abre la caja fuerte y corta las cadenas del desagüe.",
  "report-a":"Recógelo para guardar el primer par de cifras en el diario.",
  "report-b":"Recógelo para guardar el segundo par de cifras en el diario.",
  radio:"Conecta la voz del equipo a larga distancia desde Recepción."
};
export function useHint(id:string){
  if(uses[id])return uses[id];
  if(id==="switch" || id==="lever" || id==="cable")return "Instala esta pieza en el generador del sótano.";
  if(id.startsWith("valve-"))return "Instálala junto a las bombas de Contención.";
  if(cargoParts.some(p=>p.id===id))return "Llévala a la central de rescate de Contención e instálala.";
  return "Recoge la tarjeta para habilitar el acceso de tu equipo.";
}

export function discoveryHint(id:string){
  const part=cargoParts.find(p=>p.id===id);
  if(part)return id==="fuel"?"Explora el túnel oeste de Contención.":"Consulta su ubicación en el diario de la partida.";
  if(id==="cutters")return "Descifra la combinación en Contención.";
  if(id==="tablet")return "Busca el dispositivo que conecta las cámaras.";
  if(id==="report-a")return "Revisa los cajones de Archivo.";
  if(id==="report-b")return "Revisa los cajones de Laboratorio.";
  if(id==="radio")return "Revisa los cajones de Recepción.";
  if(id==="flashlight")return "Empiezas con ella en la mano.";
  if(id==="switch" || id==="lever" || id==="cable")return "Una pieza del generador del sótano.";
  return objects[id].startsWith("Tarjeta")?"Permite entrar a una zona restringida.":"Explora las habitaciones del hospital.";
}

export const achievements:Record<string,[string,string]>={
  share:["Mano amiga","Entrega un botiquín a otro superviviente."],
  ankle:["Mal aterrizaje","Lesiónate el tobillo al saltar un obstáculo."],
  medic:["De guardia","Cura la lesión de un compañero."],
  power:["Vuelve la luz","Instala la última pieza del generador."],
  rescue:["A tiempo","Usa adrenalina para salvar a alguien de un forcejeo."],
  struggle:["Último aliento","Libérate del celador en tu última vida."],
  escape:["Fuera de peligro","Escapa con vida por cualquier salida."],
  hunt:["Primer susto","Haz que un superviviente pierda una vida."],
  trace:["Tras la pista","Usa el rastreo para localizar a un humano."],
  blind:["Punto ciego","Rompe una cámara de seguridad."],
  dark:["A oscuras","Apaga las luces como celador."],
  sacrifice:["Último turno","Mantén el núcleo hasta que alguien consiga salir."],
  memory:["Nunca te olvidaré","Escapa gracias a quien se quedó atrás."],
  alone:["Héroe solitario","Completa el protocolo como último superviviente."],
  stable:["Hasta el último segundo","Estabiliza el núcleo hasta la detonación."],
  vain:["Sacrificio en vano","Completa la cuenta atrás sin que nadie llegue a salir."],
  failed:["Protocolo fallido","Como celador, provoca dos fallos de estabilización."],
  win:["Turno cumplido","Gana como celador eliminando a todos los supervivientes."]
};
export const validEntries=new Set([
  "secret:core","look:coat",
  ...Object.keys(objects).flatMap(k=>["found:"+k,"item:"+k]),
  ...Object.keys(achievements).map(k=>"badge:"+k),
  ...Object.keys(routes).map(k=>"exit:"+k)
]);
