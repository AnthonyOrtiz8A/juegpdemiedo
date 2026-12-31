import { collisionLayout, floorY, hasLineOfSight } from "../../shared/map";
import {Foley} from "./foley";
import { clips, type Clip } from "./audioClips";
import { state } from "./state";
import type { RoomView } from "./types";

type Listener = { x:number; z:number; yaw:number; room?:RoomView | null };
type Position = { x:number; z:number; listener:Listener };
type Layer = [sound:Clip | Clip[], gain:number, rate?:number, delay?:number];

// Cada fila mezcla una o varias tomas. Las listas anidadas alternan sin repetir.
const effects = {
  rage:[["growl",.43,.8],["roar",.95,.9,.14],["snarl",.32,.68,.23]],
  syringe:[["off",.32,1.25],["fabric",.16,1.18,.06],["on",.16,1.38,.64]],
  batteryFault:[["relay",.15,1.65],["off",.14,1.54,.085]],
  drop:[["land",.38,1.48],["clink",.42,1.21],["clink",.2,1.37,.113]],
  glassHit:[["slam",.66,.76],["clink",.48,1.36,.025],["metal",.19,1.58,.09]],
  gateHit:[["slam",.76,.79,.11],["metal",.61,.71,.13],["latch",.26,.84,.23]],
  gateBreak:[["slam",.83,.7,.1],["crash",.78,.82,.14],["metal",.6,.58,.22],["latch",.28,.72,.46]],
  glass:[["clink",.67,1.28],["crash",.32,1.61,.08],["clink",.28,1.5,.26]],
  drag:[["drag",.78],["metal",.52,.79,.54]],
  knock:[["slam",.58,.79],["shut",.5,.8,.29],["slam",.47,.73,.68]],
  whisper:[["exhale",.61,1.23],["rustle",.4,.62,.2],["gasp",.29,.87,.67]],
  blackout:[["relay",.82],["electric",.32,.68,.13]],
  tv:[["flicker",.64],["electric",.43,1.33,.15],["electric",.27,.9,.77]],
  lift:[["metal",.54,.73],["drag",.61,.62,.25],["crash",.42,.8,1.52]],
  slam:[["slam",.9],["hinges",.35,.76,.15]],
  shove:[["fabric",.46,1.16],["land",.43,1.07,.065]],
  phone:[["clink",.62,1.38],["clink",.62,1.4,.11],["clink",.57,1.4,.22],["clink",.53,1.38,1.02],["clink",.53,1.39,1.13]],
  alarm:[["relay",.46],["electric",.42,.75,.1],["metal",.38,1.36,.44]],
  evacuate:[["relay",.76],["roar",.64,.8,.2],["metal",.52,.64,.38]],
  on: [["on",.48]],
  off: [["off",.46]],
  start: [["relay",.45],["electric",.24,.91,.1]],
  tablet: [["rustle",.32],["on",.24,1.14,.12]],
  pickup: [[["bag","fabric"],.36],["clink",.24,1.1,.16]],
  supply: [[["bag","rustle","fabric"],.43]],
  help: [["relay",.44],["relay",.38,.89,.22]],
  signal: [["relay",.36,1.1]],
  discharge:[["relay",.53],["electric",.64,1.22,.035]],
  rub:[["scrape",.16,1.85]],
  panel: [["latch",.55],["relay",.58,1,.18],["electric",.46,1,.28]],
  injury: [["land",.74,.77],["gasp",.56,1.05,.04]],
  hide: [["scrape",.31],["rustle",.33,.86,.36]],
  search: [["latch",.62],["hinges",.46,.9,.09]],
  vault: [["rustle",.43],["metal",.24,.83,.09]],
  carry: [["bag",.44,.9],["fabric",.34,.93,.26]],
  heal: [["off",.29],["scrape",.42,1.19,.12]],
  jam: [["relay",.58],["flicker",.49,.93,.1]],
  dash: [["growl",.52,1.18],["scrape",.28,.82]],
  scare: [["crash",.58,.77],[["roar","snarl","growl"],.93,1.05,.03]],
  distantScare: [[["roar","snarl","growl"],.33,.86]],
  creak: [[["walk1","walk2"],.65,.72],[["walk3","walk4"],.56,.74,.36]],
  steps: [[["run1","run2","run3","run4"],.66],[["walk1","walk2"],.5,1.06,.25]],
  limp: [["land",.59,.8],["rustle",.46,.78,.24]],
  rustle: [["fabric",.62]],
  door: [["latch",.52],["slide",.34,.93,.055],["shut",.21,.88,.33]],
  shut: [["shut",.77],["latch",.31,.92,.1]],
  push: [["drag",.63,1.4]],
  pull: [["drag",.63,1.4]],
  pulled: [["slide",.57]],
  pushed: [["slide",.57],["shut",.36,1,.08]],
  breach: [["slam",.82,.86]],
  breached: [["crash",.82,.74],["slam",.6,.9,.08]],
  camera: [["clink",.55],["metal",.28,1.2,.15]],
  broken: [["crash",.62],["flicker",.33,1.3,.05]],
  fixed: [["relay",.61],["electric",.29,1.24,.1]],
  flare: [["clink",.58],["scrape",.45,1.3,.07],["electric",.54,1.23,.11]],
} satisfies Record<string,Layer[]>;
type Effect = keyof typeof effects;

const recordings={
  grapple:new URL("./forcejeo.mp3",import.meta.url).href,
  slam:new URL("./elevacion.mp3",import.meta.url).href,
  sweep:new URL("./barrido.mp3",import.meta.url).href,
  water:new URL("./corriente.mp3",import.meta.url).href,
  blast:new URL("./derrumbe.mp3",import.meta.url).href,
};
type Recording=keyof typeof recordings;
const decoded=new Map<Recording,Promise<AudioBuffer|undefined>>();
function recording(context:AudioContext,name:Recording){
  let result=decoded.get(name);
  if(!result){
    result=fetch(recordings[name]).then(response=>{
      if(!response.ok)throw Error("HTTP "+response.status);
      return response.arrayBuffer();
    }).then(bytes=>context.decodeAudioData(bytes)).catch(()=>{
      decoded.delete(name);
      return undefined;
    });
    decoded.set(name,result);
  }
  return result;
}
const url = new URL("./hospital.mp3",import.meta.url).href;
let ctx:AudioContext | undefined, mix:GainNode, master:GainNode;
let bank:AudioBuffer | undefined, loading=false, retryAfter=0;
let volume=.75;
const active = new Set<AudioBufferSourceNode>();
const previous = new Map<Clip[],Clip>();
const pending: Array<{sound:Effect;time:number;position?:Position}> = [];

export function setVolume(value:number){
  volume = Math.max(0,Math.min(1,value));
  if(ctx) master.gain.setTargetAtTime(document.hidden ? 0 : volume,ctx.currentTime,.012);
}
document.addEventListener("visibilitychange",()=>setVolume(volume));

function setup(context:AudioContext){
  mix=context.createGain();
  master=context.createGain();
  master.gain.value=document.hidden ? 0 : volume;
  const limiter=context.createDynamicsCompressor();
  limiter.threshold.value=-10;
  limiter.knee.value=7;
  limiter.ratio.value=8;
  limiter.attack.value=.003;
  limiter.release.value=.16;
  mix.connect(limiter).connect(master).connect(context.destination);
  // Dos reflexiones cortas, compartidas por todas las voces del pasillo.
  const wall=context.createBiquadFilter();
  wall.frequency.value=3100;
  mix.connect(wall);
  for(const [time,pan,level] of [[.037,-.56,.12],[.079,.62,.079]]){
    const delay=context.createDelay(.1), stereo=context.createStereoPanner(), gain=context.createGain();
    delay.delayTime.value=time;
    stereo.pan.value=pan;
    gain.gain.value=level;
    wall.connect(delay).connect(stereo).connect(gain).connect(limiter);
  }
}

async function loadBank(context:AudioContext){
  loading=true;
  try{
    const response=await fetch(url);
    if(!response.ok) throw Error("HTTP "+response.status);
    bank=await context.decodeAudioData(await response.arrayBuffer());
    for(const item of pending.splice(0)){
      if(performance.now()-item.time<700) playEffect(item.sound,item.position);
    }
  }catch(error){
    pending.length=0;
    retryAfter=performance.now()+5000;
    console.warn("No se pudo cargar el audio del hospital.",error);
  }finally{
    loading=false;
  }
}

export function unlockAudio(){
  try {
    if(!ctx){
      const context=new AudioContext();
      setup(context);
      for(const name of Object.keys(recordings) as Recording[])void recording(context,name);
      ctx=context;
      void loadRadio(context).catch(()=>{radio=undefined});
    }
    if(ctx.state!=="running") void ctx.resume().catch(()=>{});
    if(!bank && !loading && performance.now()>=retryAfter) void loadBank(ctx);
  }catch{
    // El juego puede continuar sin un dispositivo de audio disponible.
  }
}

function take(pool:Clip[]){
  const last=previous.get(pool);
  let i=Math.floor(Math.random()*pool.length);
  if(pool[i]===last) i=(i+1)%pool.length;
  previous.set(pool,pool[i]);
  return pool[i];
}

function sample(id:Clip,level:number,rate=1,delay=0,output:AudioNode=mix){
  if(!ctx || !bank || ctx.state!=="running" || !volume || document.hidden) return;
  // Limitar la polifonía incluso si llegan muchos eventos de red juntos.
  if(active.size>=24) {
    const first=active.values().next().value!;
    first.stop();
    active.delete(first);
  }
  const source=ctx.createBufferSource(), gain=ctx.createGain();
  const [offset,duration]=clips[id];
  source.buffer=bank;
  source.playbackRate.value=rate;
  const start=ctx.currentTime+delay;
  gain.gain.value=level;
  source.connect(gain).connect(output);
  source.onended=()=>{
    active.delete(source);
    source.disconnect();
    gain.disconnect();
  };
  active.add(source);
  source.start(start,offset);
  source.stop(start+duration/rate);
  return source;
}

function spatial(context:AudioContext,{x,z,listener:l}:Position,sound?:Effect){
  const dx=x-l.x,dz=z-l.z;
  const dy=floorY(x)-floorY(l.x);
  const dash=sound==="dash";
  const dashRadius=10;
  if(dash ? Math.hypot(dx,dy,dz)>=dashRadius : Math.hypot(dx,dz)>40) return;
  const clear=!l.room || hasLineOfSight(l.x,l.z,x,z,undefined,collisionLayout(l.room.closed,l.room.blocked,!!l.room.extra));
  const p=context.createPanner(), filter=context.createBiquadFilter();
  const cos=Math.cos(l.yaw),sin=Math.sin(l.yaw);
  p.panningModel="HRTF";
  p.refDistance=3;
  if(dash){
    p.distanceModel="linear";
    p.maxDistance=dashRadius;
    p.rolloffFactor=1;
  }else p.rolloffFactor=.72;
  p.positionX.value=dx*cos-dz*sin;
  p.positionZ.value=dx*sin+dz*cos;
  p.positionY.value=dy;
  filter.frequency.value=clear?13500:900;
  filter.Q.value=.4;
  filter.connect(p).connect(mix);
  return filter;
}

type FightCue={key:string;source?:AudioBufferSourceNode};
let fight:FightCue|undefined;
export function syncFightAudio(room?:RoomView){
  const target=room?.grapple;
  const finish=room?.finishing;
  const cue=finish?.kind??"grapple";
  const key=target && room?.phase==="playing" && !room.paused && !room.duel?.escaped
    ? target+":"+cue : "";
  if((fight?.key??"")===key)return;
  fight?.source?.stop();
  fight=undefined;
  if(!key || !ctx || !room)return;
  const current:FightCue={key};
  fight=current;
  const context=ctx;
  const player=room.players.find(p=>p.id===target);
  if(!player || player.x===null || player.z===null)return;
  const out=room.duel?mix:spatial(context,{x:player.x,z:player.z,listener:{...state.pos,yaw:state.yaw,room}});
  if(!out)return;
  // Los golpes están dentro de las tomas, a 0,43 y 0,3 s del inicio.
  const offset=finish?finish.elapsed-450:room.grappleElapsed??room.duel?.elapsed??0;
  const at=context.currentTime-offset/1000;
  void recording(context,cue).then(buffer=>{
    if(!buffer || fight!==current)return;
    const skip=Math.max(0,context.currentTime-at);
    if(skip>=buffer.duration)return;
    const source=context.createBufferSource();
    source.buffer=buffer;
    source.connect(out);
    source.start(Math.max(at,context.currentTime),skip);
    current.source=source;
  });
}

export function playEffect(sound:Effect,position?:Position){
  if(!ctx || !volume || document.hidden) return;
  if(!bank){
    if(loading && pending.length<6) pending.push({sound,time:performance.now(),position});
    return;
  }
  const output=position ? spatial(ctx,position,sound) : mix;
  if(!output) return;
  if(sound==="syringe")new Foley(ctx,output).syringe();
  if(sound==="batteryFault")new Foley(ctx,output).noise(3200,610,.16,.16,.02,.006,.32);
  const layers:Layer[]=effects[sound];
  for(const [id,level,rate=1,delay] of layers){
    sample(typeof id==="string"?id:take(id),level,rate*(.96+.08*Math.random()),delay,output);
  }
}

export function spatialSound(x:number,z:number,kind:string,
  listener:Listener={...state.pos,yaw:state.yaw,room:state.room}){
  if(Object.hasOwn(effects,kind)) playEffect(kind as Effect,{x,z,listener});
}

const walks:Clip[]=["walk1","walk2","walk3","walk4"];
const runs:Clip[]=["run1","run2","run3","run4"];
const pants:Clip[]=["pant1","pant2","pant3","pant4"];
let nextBreath=0,nextStep=0,foot=1;

export function soundStep(now:number,sprint:boolean,crouch:boolean,monster:boolean,injured=false){
  if(!ctx || !bank || !volume || now<nextStep) return;
  foot=-foot;
  const limp=injured && foot===1;
  nextStep=now+(crouch?605:injured?(limp?620:370):sprint?265:410);
  const p=ctx.createStereoPanner();
  p.pan.value=.13*foot;
  p.connect(mix);
  const level=monster ? .45:crouch ? .083:limp ? .18:sprint ? .36:.265;
  const rate=monster ? .69:limp ? .86:sprint?1.09:1;
  sample(take(sprint?runs:walks),level,rate*(.946+.108*Math.random()),0,p);
  if(limp || monster) sample(limp?"rustle":"land",crouch ? .04:.13,limp ? .82:.65,.056,p);
}

let groan:AudioBufferSourceNode|undefined,voice:OscillatorNode|undefined,nextGroan=0;
export function injurySound(now:number,enabled:boolean){
  if(!enabled){
    if(groan && active.has(groan))groan.stop();
    voice?.stop();
    voice=undefined;groan=undefined;nextGroan=0;
    return;
  }
  if(!ctx || !bank || !volume || document.hidden)return;
  if(!nextGroan)nextGroan=now+3200+Math.random()*3500;
  if(now<nextGroan)return;
  nextGroan=now+9500+Math.random()*11000;
  const throat=ctx.createBiquadFilter();
  throat.type="bandpass";throat.Q.value=.86;
  throat.frequency.setValueAtTime(740,ctx.currentTime);
  throat.frequency.exponentialRampToValueAtTime(335,ctx.currentTime+.72);
  throat.connect(mix);
  // Mezcla el jadeo con una vocal breve que pierde tono al exhalar.
  const pitch=115+Math.random()*45;
  voice=new Foley(ctx,throat).tone(pitch,pitch*.65,.81,.13,.044,.16,.35,"sawtooth");
  voice.frequency.setValueAtTime(pitch,ctx.currentTime+.044);
  voice.frequency.linearRampToValueAtTime(pitch*1.24,ctx.currentTime+.21);
  voice.frequency.exponentialRampToValueAtTime(pitch*.65,ctx.currentTime+.85);
  groan=sample("gasp",.77,.69+Math.random()*.18,0,throat);
}

let pant: AudioBufferSourceNode | undefined;
export function breathe(now:number,stamina:number,silent:boolean){
  if(silent){
    if(pant && active.has(pant)) pant.stop();
    pant=undefined;
    return;
  }
  if(!ctx || !bank || !volume || stamina>53 || now<nextBreath) return;
  nextBreath=now+900+stamina*9;
  pant=sample(take(pants),.43*(1-stamina/67),1.1-stamina*.003);
}

// Cada final tiene su propia salida para detener también las colas y las tomas programadas.
export function cinematicBus(){
  if(!ctx)return;
  const context=ctx,bus=context.createGain();
  let stopped=false;
  bus.connect(mix);
  const voices=new Set<AudioScheduledSourceNode>();
  function track(source:AudioScheduledSourceNode){
    voices.add(source);
    source.addEventListener("ended",()=>voices.delete(source),{once:true});
  }
  return {
    fx:new Foley(context,bus,track),
    async playRecording(name:Recording,level:number,rate=1,loop=false){
      const start=context.currentTime;
      const buffer=await recording(context,name);
      if(stopped || !buffer)return;
      const offset=(context.currentTime-start)*rate;
      if(!loop && offset>=buffer.duration)return;
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=buffer;source.loop=loop;
      source.playbackRate.value=rate;
      gain.gain.value=level;
      source.connect(gain).connect(bus);
      track(source);
      source.start(context.currentTime,offset%buffer.duration);
    },
    play(id:Clip,level:number,rate=1,delay=0){
      const src=sample(id,level,rate,delay,bus);
      if(src)track(src);
    },
    stop(){
      stopped=true;
      const now=context.currentTime;
      bus.gain.setTargetAtTime(0,now,.006);
      for(const source of voices)source.stop(now+.035);
      voices.clear();
      setTimeout(()=>bus.disconnect(),60);
    }
  };
}

export function heartbeat(distance:number){
  sample("beat",.12+.37*(1-distance/14),1.07-distance*.009);
}


// Pulsos de las palas. El motor se acerca durante el descenso.
let rotorAt=0;
export function rotorSound(now:number,remaining:number,distance:number){
  if(!ctx || !volume || document.hidden || remaining<0 || remaining>23000 || now<rotorAt)return;
  rotorAt=now+320;
  const level=.18*(1-remaining/24000)*Math.min(1,8/Math.max(distance,1));
  for(let i=0;i<4;i++){
    const t=ctx.currentTime+i*.08,blade=ctx.createOscillator(),gain=ctx.createGain();
    blade.type="triangle";
    blade.frequency.setValueAtTime(112+i*2,t);
    blade.frequency.exponentialRampToValueAtTime(41,t+.079);
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(level*(i%2?.68:1),t+.009);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.08);
    blade.connect(gain).connect(mix);blade.start(t);blade.stop(t+.081);
  }
}
let intensity=0,pulseAt=0,alarmAt=0,cycle=0;
export function tension(now:number,dt:number,chase:boolean,evacuating:boolean){
  intensity+=((chase?1:0)-intensity)*(1-Math.exp(-dt*(chase?3:.6)));
  if(intensity>.04 && now>=pulseAt){
    pulseAt=now+510-intensity*154;
    sample("beat",intensity*.44,.86);
    sample("metal",intensity*.076,cycle%4===0?.46:.62,.13);
    if(cycle++%4===0)sample("drag",intensity*.12,.51);
  }
  if(evacuating && ctx && now>alarmAt) {
    alarmAt=now+2860;
    const horn=ctx.createOscillator(),envelope=ctx.createGain(),time=ctx.currentTime;
    horn.type="triangle";
    horn.frequency.setValueAtTime(360,time);
    horn.frequency.exponentialRampToValueAtTime(640,time+.51);
    horn.frequency.exponentialRampToValueAtTime(360,time+1.33);
    envelope.gain.setValueAtTime(0,time);
    envelope.gain.linearRampToValueAtTime(.065,time+.22);
    envelope.gain.linearRampToValueAtTime(0,time+1.49);
    horn.connect(envelope).connect(mix);horn.start();horn.stop(time+1.5);
  }
}

const nextPacket=new Map<string,number>();
export function speech(pcm:ArrayBuffer,info:{id:string;gain:number;yaw:number;weak:boolean;radio:boolean;muffled:boolean}){
  if(!ctx || ctx.state!=="running" || !volume || document.hidden || pcm.byteLength!==1600) return;
  const time=ctx.currentTime;
  let start=nextPacket.get(info.id)??0;
  if(start<time) start=time+.045;
  if(start>time+.24)return;
  if(nextPacket.size>12)nextPacket.clear();
  nextPacket.set(info.id,start+.05);
  const samples=new Int16Array(pcm),buf=ctx.createBuffer(1,800,16000),out=buf.getChannelData(0);
  for(let i=0;i<800;i++) out[i]=samples[i]/32768+(info.weak?(Math.random()-.5)*.08:0);
  const src=ctx.createBufferSource(),eq=ctx.createBiquadFilter(),pan=ctx.createStereoPanner(),volumeNode=ctx.createGain();
  eq.type=info.radio?"bandpass":"lowpass";eq.frequency.value=info.radio?1700:info.muffled?750:6500;
  pan.pan.value=info.radio?0:Math.sin(state.yaw-info.yaw);
  volumeNode.gain.value=info.gain;
  src.buffer=buf;src.connect(eq).connect(pan).connect(volumeNode).connect(mix);src.start(start);
}

let radio: Promise<AudioBuffer> | undefined;
let broadcast: AudioBufferSourceNode | undefined;
let radioVersion=0;
let broadcastGain: GainNode|undefined;
let broadcastLevel=1;
export function setBroadcastLevel(value:number){
  broadcastLevel=value;
  if(ctx && broadcastGain)broadcastGain.gain.setTargetAtTime(value,ctx.currentTime,.14);
}
function loadRadio(context:AudioContext){
  return radio ??= fetch(new URL("./radio.mp3",import.meta.url))
    .then(response=>response.arrayBuffer())
    .then(bytes=>context.decodeAudioData(bytes));
}
export function stopBroadcast(){
  radioVersion++;
  broadcast?.stop();
  broadcast=undefined;
  broadcastGain?.disconnect();
  broadcastGain=undefined;broadcastLevel=1;
}
export async function startBroadcast(start:number){
  stopBroadcast();
  if(!ctx)return;
  const version=radioVersion;
  const source=ctx.createBufferSource();
  try {
    const buffer=await loadRadio(ctx);
    if(version!==radioVersion)return;
    const offset=Math.max(0,(performance.now()-start)/1000);
    if(offset>=buffer.duration)return;
    source.buffer=buffer;
    broadcastGain=ctx.createGain();
    broadcastGain.gain.value=broadcastLevel;
    source.connect(broadcastGain).connect(mix);
    source.start(0,offset);
    broadcast=source;
  } catch { radio=undefined; }
}
export function radioSamples(){
  return broadcast?.buffer?.getChannelData(0);
}
