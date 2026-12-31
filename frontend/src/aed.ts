import { AED_STROKES, AED_MAX_FAILURES } from "../../shared/map";
import { $, isTouch } from "./dom";
import { pad } from "./padAxes";
import { socket } from "./network";
import { state, playing } from "./state";
import { playEffect } from "./audio";
import "./aed.css";

let travel=0,previous=-1;
export function rubbing(){
  const a=state.room?.aed;
  return playing() && !state.tabletOpen && !!a?.mine && a.strokes<AED_STROKES;
}

// El recorrido cuenta una sola vez por sentido, incluso con el stick sostenido.
export function rubPaddles(dx:number){
  if(!rubbing())return false;
  const a=state.room!.aed!;
  const threshold=Math.min(78,innerWidth*.095);
  if(Math.sign(dx)===a.direction)travel=0;
  else travel=Math.max(-threshold,Math.min(threshold,travel+dx));
  $("#aed-motion").style.setProperty("--rub",String(travel/threshold));
  if(Math.abs(travel)>=threshold){
    socket.emit("aed:rub",Math.sign(travel));
    travel=0;
  }
  return true;
}

export function syncAed(){
  const a=state.room?.aed;
  const el=$("#aed");
  el.hidden=!a?.mine || !playing() || state.tabletOpen;
  if(!a?.mine){previous=-1;travel=0;return;}
  const charging=a.strokes<AED_STROKES;
  if(previous!==a.strokes){
    if(previous>=0 && a.strokes>previous)playEffect(charging?"rub":"signal");
    previous=a.strokes;
    travel=0;
    $("#aed-motion").style.setProperty("--rub","0");
    $("#aed-motion").hidden=!charging;
    el.classList.toggle("charging",charging);
    $("#aed-level").style.width=(100*a.strokes/AED_STROKES)+"%";
    $("#aed-label").textContent=charging?"FROTA LAS PALAS · "+a.strokes+"/"+AED_STROKES:
      "PALAS CARGADAS · APUNTA AL CUERPO";
  }
  const direction=a.direction===1?"←":a.direction===-1?"→":"↔";
  const hint=charging?direction+" "+(pad.active?"Mueve el stick derecho":isTouch?"Desliza de lado a lado":"Arrastra el ratón de lado a lado")+
    " · Fallos "+a.failures+"/"+AED_MAX_FAILURES:
    pad.active?(pad.playStation?"Pulsa □":"Pulsa X"):isTouch?"Toca al compañero para reanimarlo":"Haz clic en el compañero para reanimarlo";
  if($("#aed-hint").textContent!==hint)$("#aed-hint").textContent=hint;
}
