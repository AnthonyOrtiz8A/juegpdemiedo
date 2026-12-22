// Recortes en segundos [inicio, fin] para las grabaciones de audio-sources.json.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ffmpeg from "@ffmpeg-installer/ffmpeg";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const sources = JSON.parse(readFileSync("scripts/audio-sources.json", "utf8"));
const cuts = {
  step: { walk1:[1.06,1.48], walk2:[3.23,3.67], walk3:[4.38,4.83], walk4:[6.26,6.73], land:[6.83,7.29] },
  quick: { run1:[2.19,2.52], run2:[2.66,3.01], run3:[3.65,3.98], run4:[4.61,4.96] },
  pant: { pant1:[.14,1.10], pant2:[1.10,1.99], pant3:[2,2.86], pant4:[2.87,3.68] },
  breath: { gasp:[.99,2.27], exhale:[4.81,6.85] },
  heart: { beat:[0,.66] },
  creak: { creak:[0,1.34] },
  open: { hinges:[0,2.94] },
  hinge: { squeak:[.41,2.08], drag:[2.86,5.16] },
  close: { shut:[.48,1.38] },
  locker: { latch:[.64,1.43] },
  slam: { slam:[.94,2.08] },
  slide: { slide:[1.54,3.05] },
  click: { on:[0,.28] },
  off: { off:[.06,.29] },
  buzz: { electric:[1.77,4.58], flicker:[7.78,9.6], relay:[12.53,13] },
  cloth: { rustle:[.09,.58] },
  bag: { bag:[3.01,3.86], fabric:[4.08,4.98], scrape:[5.48,6.72] },
  metal: { metal:[0,1.57] },
  clink: { clink:[0,.35] },
  crash: { crash:[0,1.04] },
  snarl: { snarl:[.16,2.77] },
  roar: { roar:[0,3.03] },
  growl: { growl:[.07,2.62] }
};
const cache = "node_modules/.cache/pasillo-sounds/";
mkdirSync(cache,{recursive:true});
mkdirSync("frontend/public/audio",{recursive:true});
const rate = 32000;
const run = (args,input) => execFileSync(ffmpeg.path,["-v","error",...args], {
  input, maxBuffer:16*1024*1024, windowsHide:true
});
const chunks = [], index = {};
let cursor = 0;
let credits = "# Pasillo Ciego · Audio\n\nGrabaciones de Freesound con licencia [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), localizadas mediante Openverse. Se usaron las previsualizaciones de alta calidad, recortadas, filtradas, niveladas y mezcladas en el juego.\n\n";
for (const [key,segments] of Object.entries(cuts)) {
  const source = sources[key];
  const url = new URL(source.url);
  if(source.license!=="cc0" || source.license_version!=="1.0" || url.origin!=="https://cdn.freesound.org") throw Error(key);
  const file = cache + url.pathname.split("/").pop();
  if(!existsSync(file)){
    const response = await fetch(url,{signal:AbortSignal.timeout(30000)});
    if(!response.ok) throw Error(key+" HTTP "+response.status);
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length<1000 || data[0]===60) throw Error("Descarga inválida "+key);
    writeFileSync(file,data);
  }
  const pcm = run(["-i",file,"-af","highpass=f=38","-ac","1","-ar",String(rate),"-f","f32le","pipe:1"]);
  const samples = new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4);
  credits += "- ["+source.title+"]("+source.foreign_landing_url+"/) de "+source.creator+" · "+Object.keys(segments).join(", ")+"\n";
  for(const [id,[from,to]] of Object.entries(segments)){
    const clip = samples.slice(Math.round(from*rate),Math.round(to*rate));
    const peak = clip.reduce((m,x)=>Math.max(m,Math.abs(x)),0);
    const rms = Math.sqrt(clip.reduce((s,x)=>s+x*x,0)/clip.length);
    if(!Number.isFinite(rms) || rms<.0001 || clip.length<(to-from-.08)*rate || id in index) throw Error("Revisa "+id);
    const gain = Math.min(.82/peak,.135/rms);
    // Evitar clics al recortar y separar las pistas para que el códec no mezcle ataques.
    const fade = Math.min(.065*rate,clip.length*.18);
    for(let i=0;i<clip.length;i++) clip[i]*=gain*Math.min(1,i/(.002*rate),(clip.length-i-1)/fade);
    const gap = Math.round(.12*rate);
    chunks.push(Buffer.alloc(gap*4), Buffer.from(clip.buffer));
    cursor+=gap;
    index[id]=[cursor/rate,clip.length/rate];
    cursor+=clip.length;
  }
}
chunks.push(Buffer.alloc(rate*4/5));
run(["-y","-f","f32le","-ar",String(rate),"-ac","1","-i","pipe:0","-codec:a","libmp3lame","-b:a","112k","frontend/src/hospital.mp3"],Buffer.concat(chunks));
const rows = Object.entries(index).map(([id,values])=>"  "+id+": "+JSON.stringify(values)+",");
writeFileSync("frontend/src/audioClips.ts","// Generado por npm run audio:build. Inicio y duración en segundos.\nexport const clips = {\n"+rows.join("\n")+"\n} as const;\nexport type Clip = keyof typeof clips;\n");
writeFileSync("frontend/public/audio/credits.md",credits);
console.log(rows.length+" efectos preparados con FFmpeg en "+(cursor/rate).toFixed(1)+" segundos de audio.");

