import { socket } from "./network";
import { speech, unlockAudio } from "./audio";
import { state, playing } from "./state";
import { $ } from "./dom";

let stream:MediaStream|undefined,capture:AudioContext|undefined,worklet:AudioWorkletNode|undefined;
let active=false,version=0;
export function talk(on:boolean){
  active=!!(on && worklet && playing() && !state.me?.caught && !state.room?.shift.holding);
  stream?.getAudioTracks().forEach(t=>t.enabled=active);
  worklet?.port.postMessage(active);
  $("#tool-V").classList.toggle("live",active);
}
export function micReady(){return !!worklet}
export function disconnectVoice(){
  version++;
  talk(false);
  stream?.getTracks().forEach(t=>t.stop());
  worklet?.disconnect();
  void capture?.close();
  stream=capture=worklet=undefined;
  $("#enable-voice").textContent="Activar micrófono";
}
export function initVoice(){
  const button=$<HTMLButtonElement>("#enable-voice");
  button.onclick=async()=>{
    if(stream)return disconnectVoice();
    if(!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode){
      button.textContent="La voz requiere HTTPS o localhost y un navegador compatible";
      return;
    }
    const ticket=++version;
    unlockAudio();button.disabled=true;
    try{
      const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
      if(ticket!==version){mic.getTracks().forEach(t=>t.stop());return}
      stream=mic;
      talk(false);
      const context=capture=new AudioContext({sampleRate:16000});
      await context.audioWorklet.addModule("/voice.js");
      if(ticket!==version)return;
      worklet=new AudioWorkletNode(context,"voice");
      worklet.port.onmessage=e=>{
        if(active && playing() && !document.hidden && !state.me?.caught)socket.volatile.emit("voice:packet",e.data);
      };
      context.createMediaStreamSource(mic).connect(worklet).connect(context.destination);
      await context.resume();
      if(ticket===version) button.textContent="Desactivar micrófono";
    }catch{
      if(ticket===version){disconnectVoice();button.textContent="No se pudo acceder al micrófono · Reintentar";}
    }finally{button.disabled=false;}
  };
  socket.on("voice:data",(buffer,meta)=>{if(playing() && !state.me?.caught)speech(buffer,meta)});
  socket.on("disconnect",disconnectVoice);
  window.addEventListener("pagehide",disconnectVoice);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)talk(false)});
}
