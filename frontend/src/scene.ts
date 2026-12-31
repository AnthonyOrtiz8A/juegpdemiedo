import { accents, pickupModel } from "./pickupModels";
import { ExtendedWing } from "./extendedWing";
import { zone, CORE, BIO_Z, BIO, ROOF, PSY } from "../../shared/expansion";
import { duelView } from "./duelScene";
import { DECIDE_MS, FINISH_MS, type Finisher } from "../../shared/duel";
import {WardEffects} from "./wardEffects";
import {options} from "./preferences";
import { firstPersonArm, orderly, survivor } from "./characters";
import {playEffect,spatialSound} from "./audio";
import { ease, follow, pulse, Slide, type Gesture } from "./animation";
import { impact } from "./actionMotion";
import { HospitalOcclusion } from "./occlusion";
import { serviceWing, WingMotion } from "./wing";
import { addLaboratory } from "./labEscape";
import { batchHospital, makeDrape, monitor } from "./hospital";
import * as THREE from "three";
import { AED, FLASH, isBody, collisionLayout, powered, DRAWER_FLIGHT_MS, drawersFor, pickupHeight, SECURITY_CAMERAS, PANEL, SCARE_MS, PICKUP_LABELS, PASSAGES, PASSAGE_WIDTH, SECTORS, LAB_GATE, LAB, WEST_EDGE, roomName, type Parts, BASE_EDGE, LANDING, RISE, STAIRS, DOORS, floorY, BOUNDS, EXIT_POINT, LIGHT_ZONES, OBSTACLES, wrapAngle } from "../../shared/map";
import type { Obstacle } from "../../shared/map";
import type { PickupKind, PickupView, PlayerView, RoomView, Role } from "./types";

// Una sola textura compartida, sin pruebas de profundidad para que atraviese muros.
function injuryMarker() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const glow = ctx.createRadialGradient(64,64,4,64,64,64);
  glow.addColorStop(0,"#ff361208");
  glow.addColorStop(.48,"#ff551282");
  glow.addColorStop(1,"#ff270000");
  ctx.fillStyle = glow;
  ctx.fillRect(0,0,128,128);
  ctx.fillStyle = "#ff5c41";
  ctx.fillRect(53,21,22,5);
  ctx.fillRect(60,17,8,13);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({map,depthTest:false,depthWrite:false,fog:false});
}
const marker = injuryMarker();

interface Remote {
  aura: THREE.Sprite;
  hide: number;
  leap: number;
  model: ReturnType<typeof survivor>;
  x: number;
  z: number;
  yaw: number;
  player: PlayerView;
}

interface FlareLight {
  grenade:THREE.Mesh;
  flight: number;
  light: THREE.PointLight;
  glow: THREE.Mesh;
  born: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
}

interface HighlightTarget {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  y?: number;
  color?: number;
}

type Random = () => number;
type Quality = "low" | "medium" | "high";

interface QualitySettings {
  antialias: boolean;
  pixelRatioCap: number;
  textureSize: number;
  dustCount: number;
  tubeLightIndices: number[];
  flareLights: number;
  beamSegments: number;
  surface: "lambert" | "standard";
  shadowMapSize: number;
  softShadows: boolean;
  skylightLightIndices: number[];
}

function detectQuality(): Quality {
  let software = false;
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
    if (gl) {
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      const name = String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      software = /swiftshader|llvmpipe|software|basic render|mesa offscreen/i.test(name);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    software = false;
  }
  if (software) return "low";
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 720;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if ((coarse && small) || memory <= 2 || cores <= 2) return "medium";
  return "high";
}

const QUALITY_SETTINGS: Record<Quality, QualitySettings> = {
  // Low-fi indie look: chunky pixels, simple materials, but one shadow map for the beam.
  low: { antialias: false, pixelRatioCap: 0.55, textureSize: 128, dustCount: 24, tubeLightIndices: [0, 4, 6], flareLights: 1, beamSegments: 8, surface: "lambert", shadowMapSize: 512, softShadows: false, skylightLightIndices: [0, 1] },
  medium: { antialias: false, pixelRatioCap: 0.72, textureSize: 192, dustCount: 60, tubeLightIndices: [0, 2, 4, 6, 8, 9, 10], flareLights: 1, beamSegments: 10, surface: "lambert", shadowMapSize: 1024, softShadows: false, skylightLightIndices: [0, 1, 2, 3, 4] },
  high: { antialias: false, pixelRatioCap: 0.9, textureSize: 256, dustCount: 100, tubeLightIndices: [0, 2, 4, 6, 8, 9, 10], flareLights: 2, beamSegments: 12, surface: "lambert", shadowMapSize: 1024, softShadows: true, skylightLightIndices: [0, 1, 2, 3, 4, 5, 6, 7] },
};

// Claraboyas: luz de cielo que cae desde el techo y aligera las salas sin perder el tono de hospital abandonado.
const SKYLIGHTS: Array<{ x: number; z: number; w: number; d: number }> = [
  { x: -8.3, z: 4.6, w: 3.2, d: 1.6 },
  { x: 8.3, z: -1.0, w: 3.2, d: 1.6 },
  { x: -8.3, z: -13.0, w: 3.2, d: 1.6 },
  { x: 8.3, z: -22.8, w: 3.2, d: 1.6 },
  { x: -8.3, z: -34.0, w: 3.2, d: 1.6 },
  { x: 8.3, z: -40.0, w: 3.2, d: 1.2 },
  { x: 0, z: 0.0, w: 2.0, d: 1.2 },
  { x: 0, z: -33.0, w: 2.0, d: 1.2 },
];

function makeRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(size: number, repeatX: number, repeatY: number, paint: (ctx: CanvasRenderingContext2D, random: Random) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  paint(ctx, makeRandom(0x5eed17));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 2;
  return texture;
}

function paintStains(ctx: CanvasRenderingContext2D, random: Random, count: number, colors: string[], radius: number, bounds: number): void {
  for (let index = 0; index < count; index += 1) {
    const x = random() * bounds;
    const y = random() * bounds;
    const r = radius * (0.22 + random() * 0.78);
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, colors[Math.floor(random() * colors.length)]);
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintSpeckles(ctx: CanvasRenderingContext2D, random: Random, count: number, colors: string[], size: number, bounds: number): void {
  for (let index = 0; index < count; index += 1) {
    ctx.fillStyle = colors[Math.floor(random() * colors.length)];
    const dot = 0.4 + random() * size;
    ctx.fillRect(random() * bounds, random() * bounds, dot, dot);
  }
}

function beamMaterial(opacity: number, height: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: opacity }, uHeight: { value: height } },
    vertexShader: `
      uniform float uHeight;
      varying float vT;
      varying float vAngle;
      void main() {
        vT = (position.y + uHeight * 0.5) / uHeight;
        vAngle = atan(position.z, position.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vT;
      varying float vAngle;
      void main() {
        float origen = smoothstep(0.0, 0.55, vT);
        float final = 1.0 - smoothstep(0.82, 1.0, vT);
        float suave = 0.9 + 0.1 * sin(vAngle * 7.0);
        gl_FragColor = vec4(0.95, 0.89, 0.76, origen * final * suave * uOpacity);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255, 246, 225, .55)");
  gradient.addColorStop(0.35, "rgba(240, 225, 190, .16)");
  gradient.addColorStop(1, "rgba(240, 225, 190, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function skyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0, "#f4f9ff");
  gradient.addColorStop(0.52, "#d5e6f5");
  gradient.addColorStop(1, "#b9cee0");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const random = makeRandom(0xc10d);
  for (let cloud = 0; cloud < 14; cloud += 1) {
    const x = random() * 128;
    const y = random() * 96;
    const radius = 10 + random() * 28;
    const puff = ctx.createRadialGradient(x, y, 0, x, y, radius);
    puff.addColorStop(0, "rgba(255, 255, 255, .42)");
    puff.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = puff;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function skylightShaftMaterial(opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: opacity } },
    vertexShader: `
      varying float vT;
      void main() {
        vT = uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vT;
      void main() {
        float fade = smoothstep(0.0, 0.2, vT) * (1.0 - smoothstep(0.68, 1.0, vT));
        gl_FragColor = vec4(0.82, 0.9, 1.0, fade * uOpacity);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// One static occlusion map shared by all floor pixels, including low quality.
function floorOcclusion(width: number, depth: number, centerZ: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / width, canvas.height / depth);
  ctx.translate(width / 2, depth / 2 - centerZ);
  ctx.fillStyle = "rgba(0,0,0,0.13)";
  for (const o of OBSTACLES) {
    if (o.x > BASE_EDGE) continue;
    for (let i = 0; i < 9; i++) {
      const pad = i * 0.045;
      ctx.beginPath();
      ctx.roundRect(o.x - o.w / 2 - pad, o.z - o.d / 2 - pad, o.w + 2 * pad, o.d + 2 * pad, pad);
      ctx.fill();
    }
  }
  return new THREE.CanvasTexture(canvas);
}

function floorTexture(size: number): THREE.CanvasTexture {
  return canvasTexture(size, 5, 9, (ctx, random) => {
    ctx.scale(ctx.canvas.width / 512, ctx.canvas.height / 512);
    ctx.fillStyle = "#4d4e49";
    ctx.fillRect(0, 0, 512, 512);
    // Hormigón: manchas grandes, juntas y grietas finas.
    paintStains(ctx, random, 54, ["rgba(104, 104, 96, .18)", "rgba(30, 31, 28, .24)", "rgba(76, 72, 62, .16)"], 130, 512);
    ctx.strokeStyle = "rgba(28, 29, 26, .3)";
    ctx.lineWidth = 2;
    for (const position of [128, 384]) {
      ctx.beginPath();
      ctx.moveTo(position, 0);
      ctx.lineTo(position, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, position);
      ctx.lineTo(512, position);
      ctx.stroke();
    }
    for (let crack = 0; crack < 22; crack += 1) {
      let px = random() * 512;
      let py = random() * 512;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let step = 0; step < 5; step += 1) {
        px += random() * 54 - 27;
        py += random() * 54 - 27;
        ctx.lineTo(px, py);
      }
      ctx.strokeStyle = random() < 0.55 ? "rgba(24, 25, 22, .42)" : "rgba(112, 112, 104, .16)";
      ctx.lineWidth = 0.7 + random() * 1.4;
      ctx.stroke();
    }
    for (let scuff = 0; scuff < 30; scuff += 1) {
      const x = random() * 512;
      const y = random() * 512;
      ctx.strokeStyle = random() < 0.5 ? "rgba(128, 128, 120, .1)" : "rgba(24, 25, 22, .16)";
      ctx.lineWidth = 1 + random() * 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + random() * 70 - 35, y + random() * 12 - 6);
      ctx.stroke();
    }
    paintSpeckles(ctx, random, 1900, ["rgba(142, 142, 132, .07)", "rgba(24, 25, 22, .24)", "rgba(88, 84, 74, .1)"], 1.7, 512);
  });
}

function wallTexture(size: number): THREE.CanvasTexture {
  return canvasTexture(size, 5, 1, (ctx, random) => {
    ctx.scale(ctx.canvas.width / 512, ctx.canvas.height / 512);
    ctx.fillStyle = "#c8c8c4";
    ctx.fillRect(0, 0, 512, 512);
    // Yeso gastado: parches suaves y manchas de humedad.
    for (let patch = 0; patch < 34; patch += 1) {
      const cx = random() * 512;
      const cy = random() * 512;
      const radius = 18 + random() * 74;
      ctx.beginPath();
      for (let point = 0; point < 8; point += 1) {
        const angle = (point / 8) * Math.PI * 2;
        const distance = radius * (0.52 + random() * 0.62);
        const px = cx + Math.cos(angle) * distance;
        const py = cy + Math.sin(angle) * distance;
        if (point === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = random() < 0.5 ? "rgba(150, 150, 142, .16)" : "rgba(232, 232, 226, .18)";
      ctx.fill();
    }
    for (let streak = 0; streak < 28; streak += 1) {
      const x = random() * 512;
      const y = random() * 380;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + random() * 6 - 3, y + 30 + random() * 140);
      ctx.strokeStyle = "rgba(118, 112, 98, .14)";
      ctx.lineWidth = 1 + random() * 4;
      ctx.stroke();
    }
    for (let crack = 0; crack < 14; crack += 1) {
      let px = random() * 512;
      let py = random() * 512;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let step = 0; step < 4; step += 1) {
        px += random() * 30 - 15;
        py += random() * 30 - 15;
        ctx.lineTo(px, py);
      }
      ctx.strokeStyle = "rgba(92, 88, 78, .24)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    // Pasamanos blanco con línea azul, como en el hospital de referencia.
    ctx.fillStyle = "rgba(238, 238, 232, .9)";
    ctx.fillRect(0, 372, 512, 32);
    ctx.fillStyle = "rgba(50, 92, 126, .92)";
    ctx.fillRect(0, 384, 512, 10);
    ctx.fillStyle = "rgba(70, 70, 64, .22)";
    ctx.fillRect(0, 404, 512, 5);
    // Zócalo oscuro.
    ctx.fillStyle = "rgba(66, 66, 60, .82)";
    ctx.fillRect(0, 482, 512, 30);
    paintStains(ctx, random, 22, ["rgba(118, 112, 96, .16)", "rgba(84, 82, 72, .18)", "rgba(224, 224, 216, .12)"], 120, 512);
    paintSpeckles(ctx, random, 1200, ["rgba(96, 94, 86, .1)", "rgba(238, 238, 232, .1)"], 1.5, 512);
  });
}

function ceilingTexture(size: number): THREE.CanvasTexture {
  return canvasTexture(size, 12, 23, (ctx, random) => {
    ctx.scale(ctx.canvas.width / 512, ctx.canvas.height / 512);
    const cell = 128;
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        const tone = 174 + Math.floor(random() * 18);
        ctx.fillStyle = `rgb(${tone}, ${tone}, ${tone - 6})`;
        ctx.fillRect(column * cell + 2, row * cell + 2, cell - 4, cell - 4);
      }
    }
    ctx.strokeStyle = "rgba(112, 112, 104, .55)";
    ctx.lineWidth = 4;
    for (let position = 0; position <= 512; position += cell) {
      ctx.beginPath();
      ctx.moveTo(position, 0);
      ctx.lineTo(position, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, position);
      ctx.lineTo(512, position);
      ctx.stroke();
    }
    paintStains(ctx, random, 18, ["rgba(122, 112, 88, .18)", "rgba(90, 90, 82, .14)"], 110, 512);
    paintSpeckles(ctx, random, 700, ["rgba(110, 110, 102, .1)", "rgba(230, 230, 224, .1)"], 1.4, 512);
  });
}

function woodTexture(size: number): THREE.CanvasTexture {
  return canvasTexture(size, 1, 1, (ctx, random) => {
    ctx.scale(ctx.canvas.width / 256, ctx.canvas.height / 256);
    ctx.fillStyle = "#8a5a34";
    ctx.fillRect(0, 0, 256, 256);
    for (let grain = 0; grain < 44; grain += 1) {
      const x = random() * 256;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + random() * 10 - 5, 256);
      ctx.strokeStyle = random() < 0.5 ? "rgba(62, 38, 20, .28)" : "rgba(178, 132, 86, .16)";
      ctx.lineWidth = 0.6 + random() * 2.4;
      ctx.stroke();
    }
    paintStains(ctx, random, 14, ["rgba(52, 32, 18, .26)", "rgba(150, 108, 68, .14)"], 70, 256);
    paintSpeckles(ctx, random, 300, ["rgba(50, 32, 18, .16)", "rgba(186, 148, 104, .1)"], 1.2, 256);
  });
}

function metalTexture(size: number): THREE.CanvasTexture {
  return canvasTexture(size, 1, 1, (ctx, random) => {
    ctx.scale(ctx.canvas.width / 256, ctx.canvas.height / 256);
    ctx.fillStyle = "#4b5049";
    ctx.fillRect(0, 0, 256, 256);
    paintStains(ctx, random, 34, ["rgba(122, 76, 40, .58)", "rgba(82, 49, 27, .5)", "rgba(22, 25, 21, .42)"], 66, 256);
    for (let scratch = 0; scratch < 46; scratch += 1) {
      const x = random() * 256;
      const y = random() * 256;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + random() * 60 - 30, y + random() * 10 - 5);
      ctx.strokeStyle = random() < 0.5 ? "rgba(178, 184, 170, .14)" : "rgba(8, 10, 8, .3)";
      ctx.lineWidth = 0.6 + random();
      ctx.stroke();
    }
    paintSpeckles(ctx, random, 700, ["rgba(138, 92, 51, .22)", "rgba(9, 11, 9, .34)"], 1.8, 256);
  });
}

function linenTexture(size: number): THREE.CanvasTexture {
  return canvasTexture(size, 1, 1, (ctx, random) => {
    ctx.scale(ctx.canvas.width / 256, ctx.canvas.height / 256);
    ctx.fillStyle = "#5d635a";
    ctx.fillRect(0, 0, 256, 256);
    paintStains(ctx, random, 20, ["rgba(74, 63, 39, .46)", "rgba(28, 34, 26, .48)", "rgba(102, 100, 80, .26)"], 72, 256);
    for (let crease = 0; crease < 20; crease += 1) {
      const x = random() * 256;
      const y = random() * 256;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 40 + random() * 90, y + random() * 30 - 15);
      ctx.strokeStyle = "rgba(19, 23, 18, .22)";
      ctx.lineWidth = 1 + random() * 2;
      ctx.stroke();
    }
    paintSpeckles(ctx, random, 480, ["rgba(20, 24, 19, .24)", "rgba(150, 148, 126, .08)"], 1.4, 256);
  });
}

// Intensidad del entorno en partida, independiente de linternas, bengalas y visión del celador.
const ENVIRONMENT_LIGHT = 0.25;
const footLevel = -.026; // Floor plane is at -0.03.
const remoteBeam = beamMaterial(0.055, 5);

const PICKUP_MATS = {
  red: new THREE.MeshLambertMaterial({color:0xe54122,emissive:0x941810}),
  yellow: new THREE.MeshLambertMaterial({color:0xffb534,emissive:0x974607}),
  screen: new THREE.MeshBasicMaterial({color:0x7ea58a}),
  case: new THREE.MeshBasicMaterial({color:0x1b2626}),
};

const FLARE_GLOW_GEO = new THREE.SphereGeometry(.067,8,6);
const FLARE_BODY = new THREE.CylinderGeometry(.031,.034,.28,8);
const FLARE_GLOW_MAT = new THREE.MeshBasicMaterial({ color: 0xe89461 });

const labels = new Map<PickupKind,THREE.SpriteMaterial>();
function itemMaterial(kind: PickupKind) {
  const cached = labels.get(kind);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width=384;
  canvas.height=80;
  const ctx = canvas.getContext("2d")!;
  const color = "#"+accents[kind].toString(16).padStart(6,"0");
  ctx.fillStyle="#061014ec";
  ctx.beginPath();
  ctx.moveTo(10,0);ctx.lineTo(384,0);ctx.lineTo(384,56);ctx.lineTo(374,66);
  ctx.lineTo(0,66);ctx.lineTo(0,10);ctx.fill();
  ctx.fillStyle=color;
  ctx.fillRect(10,0,364,4);
  ctx.fillRect(11,15,6,37);
  ctx.beginPath();
  ctx.moveTo(177,65); ctx.lineTo(192,79); ctx.lineTo(207,65); ctx.fill();
  ctx.font="bold 36px Arial";
  ctx.fillStyle="#f1faf7";
  ctx.textAlign="center";
  ctx.fillText(PICKUP_LABELS[kind].toUpperCase(),198,47,336);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({map,depthWrite:false});
  labels.set(kind,material);
  return material;
}

export class HospitalScene {
  readonly scene = new THREE.Scene();
  private readonly originalWalls=new THREE.Group();
  private readonly extended=new ExtendedWing(this.scene);
  readonly camera = new THREE.PerspectiveCamera(76, 1, 0.1, 90);
  readonly renderer: THREE.WebGLRenderer;
  private nextFault=0;
  private lastFault=-10;
  readonly torch: THREE.SpotLight;
  readonly torchTarget = new THREE.Object3D();
  readonly monster: THREE.Group;
  private titleMode = false;
  private readonly hallLights: THREE.Light[] = [];
  private readonly emergency = new THREE.PointLight(0xc2d0c2,9,18,1.8);
  private readonly steady = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly quality: Quality = detectQuality();
  private readonly settings: QualitySettings = QUALITY_SETTINGS[this.quality];
  private readonly maxPixelRatio: number;
  private readonly flashlightBeam: THREE.Group;
  private readonly nightLight: THREE.PointLight;
  private readonly exitMaterial = new THREE.MeshStandardMaterial({ color: 0xb26a3c, emissive: 0x713015, emissiveIntensity: 1.35, roughness: 0.68 });
  private readonly flickerLights: THREE.PointLight[] = [];
  private readonly skylightLights: THREE.SpotLight[] = [];
  private readonly dust: THREE.Points;
  private readonly highlightFrame: THREE.LineSegments;
  private readonly highlightMaterial: THREE.LineBasicMaterial;
  private readonly avatars = new Map<string, Remote>();
  private laboratory!:ReturnType<typeof addLaboratory>;
  private readonly occlusion = new HospitalOcclusion();
  private readonly pickups = new Map<string, THREE.Group>();
  private readonly flares: FlareLight[] = [];
  private readonly hunter = orderly();
  private readonly glove = firstPersonArm(-1);
  private readonly right = firstPersonArm(1);
  private readonly claws=[firstPersonArm(-1,true),firstPersonArm(1,true)];
  private readonly effects:WardEffects;
  private readonly cameraLights:THREE.Mesh[]=[];
  private work:PlayerView["activity"]=null;
  private attack:PlayerView["activity"]=null;
  private variant=Math.floor(Math.random()*3);
  private observed="";
  wing!:WingMotion;
  private grapple?: {id:string;key:string;view:ReturnType<typeof duelView>;push:number;strike:number;sweep:boolean};
  private duelCamera=false;
  private syncGrapple(room:RoomView){
    const h=room.players.find(p=>p.id===room.grapple);
    const m=room.players.find(p=>p.role==="monster");
    if(!room.duel && this.duelCamera){
      this.duelCamera=false;
      this.camera.fov=76;
      this.camera.updateProjectionMatrix();
    }
    if(!h || !m || h.x===null || h.z===null || m.x===null || m.z===null){
      this.grapple=undefined;
      return;
    }
    const key=[h.id,h.x,h.z,m.x,m.z,...room.closed,"|",...room.blocked].join(",");
    if(this.grapple?.key!==key){
      const view=duelView({x:h.x,z:h.z},{x:m.x,z:m.z},m.yaw,collisionLayout(room.closed,room.blocked,!!room.extra));
      this.grapple={id:h.id,key,view,push:0,strike:0,sweep:false};
    }
    if(room.finishing && !room.duel){
      this.grapple.strike=Math.max(0,Math.min(1,room.finishing.elapsed/FINISH_MS));
      this.grapple.sweep=room.finishing.kind==="sweep";
    }
  }
  renderDuel(ms:number,escaped:boolean|undefined,dt:number,kind?:Finisher){
    const g=this.grapple;
    if(!g)return;
    const {x,y,z,cx,cy,cz}=g.view;
    const finish=escaped===undefined?0:ease(ms,DECIDE_MS,DECIDE_MS+380);
    g.push=escaped?finish:0;
    g.strike=escaped===false?Math.max(0,(ms-DECIDE_MS)/FINISH_MS):0;
    g.sweep=kind==="sweep";
    if(!this.duelCamera){
      this.duelCamera=true;
      this.setZoom(false,true);
      this.setFlashlight(false);
      this.setHighlight(null);
      this.hands(0,0,false,false,false);
    }
    const camera=this.camera;
    camera.position.set(cx,cy,cz);
    camera.lookAt(x,y+1.09+.17*pulse(g.strike,0,.31,.56)-.42*ease(g.strike,.38,.74),z);
    const dist=Math.hypot(cx-x,cy-y-1.04,cz-z);
    const fov=THREE.MathUtils.clamp(2*Math.atan(Math.max(1.84,1.36/camera.aspect)/dist)*180/Math.PI,48,108);
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    this.update(dt);
    this.render();
  }
  shatterGlass(){this.laboratory.shatter();}
  syncArchitecture(extra:RoomView["extra"],closed:string[],reports:number){
    this.extended.sync(extra,closed,reports);
    this.originalWalls.visible=!extra;
    this.occlusion.setExtended(!!extra);
    this.setFloorSigns(!!extra);
  }
  syncEquipment(room:RoomView,me:PlayerView){
    if(room.gateHits!==undefined)this.laboratory.strike(room.gateHits);
    this.syncArchitecture(room.extra,room.closed,room.shift.notes.length);
    this.extended.warmup(!!room.introMs);
    this.syncGrapple(room);
    this.wing.view=room.shift;
    this.extended.powered=!room.shift.outage && powered(room.panel);
    this.setExitOpen(room.shift.exitIn===0);
    this.effects.sync(room);
    this.work=this.effects.motion.get(me.id);
    if (!this.raging && room.rageIn>0) this.react("jam",me.role==="monster");
    this.raging=room.rageIn>0;
    const beast=room.players.find(p=>p.role==="monster");
    this.attack=beast ? this.effects.motion.get(beast.id) : null;
    this.cameraLights.forEach((lamp,i)=>lamp.material=room.broken.includes(i)?PICKUP_MATS.red:PICKUP_MATS.screen);
  }
  advanceActions(){
    this.effects.motion.advance();
    return this.work;
  }
  observe(p:PlayerView,dt:number){
    const cam=this.camera;
    const follow=this.observed===p.id && Math.hypot(cam.position.x-p.x!,cam.position.z-p.z!)<4 ? 1-Math.exp(-18*dt):1;
    this.observed=p.id;
    const eye=p.hidden && p.hideKind==="bed" ? .34:p.crouching?1.06:1.62+.62*Math.sin(Math.PI*p.jump);
    cam.rotation.z=0;
    cam.position.x+=(p.x!-cam.position.x)*follow;
    cam.position.z+=(p.z!-cam.position.z)*follow;
    cam.position.y+=(floorY(p.x!)+eye-cam.position.y)*follow;
    cam.rotation.y+=wrapAngle(p.yaw-cam.rotation.y)*follow;
    cam.rotation.x+=(p.pitch-cam.rotation.x)*follow;
  }
  private gesture:Gesture="pickup";
  private gestureAt=-10;
  private drive=0;
  private support=0;
  private raging=false;
  reach(id:string,local:boolean,kind:Gesture="pickup") {
    if(local) {
      this.gestureAt=this.time;
      this.gesture=kind;
    } else this.avatars.get(id)?.model.reach(this.time,kind);
  }

  react(kind:"strike"|"jam",local:boolean) {
    this.hunter.react(this.time,kind==="strike");
    if (local) this.reach("",true,kind);
  }

  hands(dt:number,phase:number,running:boolean,help:boolean,visible:boolean,leap=0) {
    this.glove.group.visible=this.right.group.visible=false;
    this.claws[0].group.visible=this.claws[1].group.visible=false;
    if(!visible) {
      this.drive=this.support=0;
      return;
    }
    this.drive=follow(this.drive,Number(running && !this.steady),12,dt);
    this.support=follow(this.support,Number(help),10,dt);
    const age=this.time-this.gestureAt;
    const beast=this.nightLight.visible;
    const left=beast?this.claws[0]:this.glove, right=beast?this.claws[1]:this.right;
    left.pose(phase,this.drive,this.support,leap,age,this.gesture,this.work,this.camera.aspect);
    right.pose(phase,this.drive,this.support,leap,age,this.gesture,this.work,this.camera.aspect);
  }
  private readonly monsterTarget = { x: 0, z: 0, yaw: 0, visible: false, stunned: false, running: false };
  private monsterState = { x: 0, z: 0, yaw: 0 };
  private fearUntil = 0;
  private readonly scareScene = new THREE.Scene();
  private readonly closeup = new THREE.PerspectiveCamera(55,1,.035,5);
  private readonly attacker = orderly();
  get scaring() { return performance.now() < this.fearUntil; }
  private currentRenderScale = 1;
  private appliedPixelRatio = 0;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private time = 0;
  private battery = 100;
  private flashlightOn = false;
  private pickupSignature = "";

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.settings.antialias, powerPreference: "high-performance" });
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, this.settings.pixelRatioCap);
    this.renderer.setPixelRatio(this.maxPixelRatio);
    this.appliedPixelRatio = this.maxPixelRatio;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.settings.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.scareScene.background = new THREE.Color(0x090304);
    const key = new THREE.DirectionalLight(0xffebdd,3.25);
    key.position.set(-.65,.74,-1);
    const side = new THREE.DirectionalLight(0xff3416,4);
    side.position.set(1,-.37,.27);
    this.scareScene.add(this.attacker.group,key,side,new THREE.AmbientLight(0xffad93,.52));
    this.scene.background = new THREE.Color(0x1b1e1b);
    this.scene.fog = new THREE.FogExp2(0x1d211e, 0.011);
    this.camera.position.set(0, 1.65, 7);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.camera.add(this.glove.group,this.right.group);
    this.camera.add(this.claws[0].group,this.claws[1].group);

    // Relleno de luz de cielo: ya no dependemos solo de los fluorescentes.
    this.scene.add(new THREE.AmbientLight(0xd2d6cf, 0.44));
    this.scene.add(new THREE.HemisphereLight(0xdce8f0, 0x3c403a, 1.12));
    const hallFill = new THREE.DirectionalLight(0xdde7ea, 0.72);
    hallFill.position.set(0, 6, 8);
    this.scene.add(hallFill);
    const backFill = new THREE.DirectionalLight(0xc3cdc4, 0.48);
    backFill.position.set(6, 4, -36);
    this.scene.add(backFill);
    for (const object of this.scene.children) {
      if (object instanceof THREE.Light) {
        object.userData.strength = object.intensity;
        this.hallLights.push(object);
      }
    }
    const rim = this.emergency;
    rim.position.set(-5.3, 2.8, -26);
    this.scene.add(rim);

    this.torch = new THREE.SpotLight(0xf3e8d2, 92, 26, 0.24, 0.94, 1.5);
    this.torch.position.set(0, -0.06, 0);
    this.torch.target = this.torchTarget;
    // El haz proyecta sombras: los muros tapan la luz y el monstruo queda a oscuras tras ellos.
    this.torch.castShadow = true;
    this.torch.shadow.mapSize.set(this.settings.shadowMapSize, this.settings.shadowMapSize);
    this.torch.shadow.camera.near = 0.12;
    this.torch.shadow.camera.far = 26;
    this.torch.shadow.bias = -0.0006;
    this.torch.shadow.normalBias = 0.025;
    this.camera.add(this.torch, this.torchTarget);
    this.torchTarget.position.set(0, -0.12, -6);

    const beam = new THREE.Group();
    const beamHeight = 11;
    for (const [radius, opacity] of [[2.1, 0.03], [1.2, 0.07]] as const) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, beamHeight, this.settings.beamSegments, 1, true), beamMaterial(opacity, beamHeight));
      cone.rotation.x = Math.PI / 2;
      cone.position.set(0, -0.08, -beamHeight / 2);
      cone.renderOrder = 2;
      beam.add(cone);
    }
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 2.8),
      new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }),
    );
    glow.position.set(0, -0.06, -1.2);
    glow.renderOrder = 3;
    beam.add(glow);
    this.flashlightBeam = beam;
    this.camera.add(this.flashlightBeam);
    this.torch.visible = false;
    this.flashlightBeam.visible = false;

    this.nightLight = new THREE.PointLight(0x6c8d76, 2.4, 12, 1.7);
    this.nightLight.visible = false;
    this.camera.add(this.nightLight);

    const dustCount = this.settings.dustCount;
    const dustPositions = new Float32Array(dustCount * 3);
    const random = makeRandom(0xda57);
    for (let index = 0; index < dustCount; index += 1) {
      dustPositions[index * 3] = BOUNDS.minX + 0.6 + random() * (BOUNDS.maxX - BOUNDS.minX - 1.2);
      dustPositions[index * 3 + 1] = 0.2 + random() * 3.6;
      dustPositions[index * 3 + 2] = BOUNDS.minZ + random() * (BOUNDS.maxZ - BOUNDS.minZ);
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    this.dust = new THREE.Points(
      dustGeometry,
      new THREE.PointsMaterial({ color: 0xb9c1b4, size: 0.022, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.scene.add(this.dust);

    this.highlightMaterial = new THREE.LineBasicMaterial({ color: 0xd59a68, transparent: true, opacity: 0.82, depthTest: true });
    this.highlightFrame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), this.highlightMaterial);
    this.highlightFrame.visible = false;
    this.highlightFrame.renderOrder = 4;
    this.scene.add(this.highlightFrame);

    this.buildCorridor();
    this.effects=new WardEffects(this.scene);
    // Keep the shader's light count fixed during throws and expiry.
    for (let i = 0; i < this.settings.flareLights; i++) {
      const light = new THREE.PointLight(0xff6224,0,12,1.8);
      const glow = new THREE.Mesh(FLARE_GLOW_GEO, FLARE_GLOW_MAT);
      const stick=new THREE.Mesh(FLARE_BODY,PICKUP_MATS.red);
      stick.position.y=-.15;
      glow.add(stick);
      glow.visible = false;
      this.scene.add(light, glow);
      const grenade=pickupModel("flashbang");
      grenade.visible=false;
      grenade.scale.setScalar(.6);
      this.scene.add(grenade);
      this.flares.push({light,glow,grenade,flight:.6,born:-10,start:new THREE.Vector3(),end:new THREE.Vector3()});
    }
    this.monster = this.hunter.group;
    this.monster.visible = false;
    this.scene.add(this.monster);
    this.resize();
  }

  private box(parent: THREE.Object3D, size: [number, number, number], position: [number, number, number], material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private surface(params: THREE.MeshStandardMaterialParameters): THREE.Material {
    if (this.settings.surface === "lambert") {
      const copy: Record<string, unknown> = { ...params };
      delete copy.roughness;
      delete copy.metalness;
      return new THREE.MeshLambertMaterial(copy as THREE.MeshLambertMaterialParameters);
    }
    return new THREE.MeshStandardMaterial(params);
  }

  private buildCorridor(): void {
    const first = this.scene.children.length;
    const size = this.settings.textureSize;
    const wallMap = wallTexture(size);
    const metalMap = metalTexture(size);
    const floorMap = floorTexture(size);
    const ceilingMap = ceilingTexture(size);
    const woodMap = woodTexture(size);
    // Estilo de hospital real: yeso claro, hormigón, madera y plástico verde azulado.
    const width = BASE_EDGE - WEST_EDGE;
    const depth = BOUNDS.maxZ - BOUNDS.minZ;
    const centerZ = (BOUNDS.minZ + BOUNDS.maxZ) / 2;
    const floor = this.surface({ map: floorMap, color: 0xbebebb, roughness: 0.74, aoMap: floorOcclusion(width, depth, centerZ), metalness: 0.02 });
    const wall = this.surface({ map: wallMap, color: 0xd6d6ce, roughness: 1, metalness: 0.01 });
    const ceiling = this.surface({ map: ceilingMap, color: 0xc6c8be, roughness: 1, metalness: 0 });
    const char = this.surface({ map: metalMap, color: 0x5d6159, roughness: 0.95, metalness: 0.15 });
    const silver = this.surface({ map: metalMap, color: 0xa8afa6, roughness: 0.8, metalness: 0.35 });
    const rust = this.surface({ map: metalMap, color: 0x8b7760, roughness: 1, metalness: 0.12 });
    const linen = this.surface({ map: linenTexture(size), color: 0xa4ab9f, roughness: 1 });
    const woodDark = this.surface({ map: woodMap, color: 0x6c4528, roughness: 1 });
    const teal = this.surface({ color: 0x3f706c, roughness: 0.85 });
    const east = this.surface({ color: 0x985035, roughness:.53 });
    const blue = this.surface({ color: 0x295780, roughness: 0.42 });
    const ivory = this.surface({ color: 0xdddcd2, roughness: 0.56 });
    const vinyl = this.surface({ color: 0x598774, roughness: 0.32, side: THREE.DoubleSide });
    const screen = this.surface({ color: 0x101b20, roughness: 0.2 });
    const ember = this.surface({ color: 0x8d6b52, emissive: 0x3e2617, emissiveIntensity: 0.8, roughness: 0.9 });
    const tubeOn = new THREE.MeshBasicMaterial({ color: 0xf0f4ec });

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floor);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.03, centerZ);
    ground.receiveShadow = true;
    this.scene.add(ground);
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), ceiling);
    roof.rotation.x = Math.PI / 2;
    roof.position.set(0, 4.05, centerZ);
    roof.receiveShadow = true;
    this.scene.add(roof);

    this.buildSkylights(char);

    const curtain = this.surface({ color: 0x658699, roughness: 0.94, side: THREE.DoubleSide });
    const folds = new THREE.PlaneGeometry(2.8, 2.43, 72, 5);
    const p = folds.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const wave = Math.sin(x * 27 + 0.18 * y);
      p.setXYZ(i, x, y + 0.018 * wave, wave * 0.055 + Math.sin(x * 9) * 0.017);
    }
    folds.computeVertexNormals();
    for (const [x, z, yaw] of [[-1.81, -20.95, Math.PI / 2], [1.81, -18.45, -Math.PI / 2],
      [-10.6, 0.2, 0], [10.8, -6.79, 0], [-10.6, -17.39, 0],
      [10.8, -26.79, 0], [-10.6, -38, 0], [10.8, -43.79, 0]]) {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.rotation.y = yaw;
      const cloth = new THREE.Mesh(folds, curtain);
      cloth.position.y = 1.5;
      cloth.receiveShadow = true;
      group.add(cloth);
      this.box(group, [3, 0.05, 0.05], [0, 2.81, 0], silver);
      for (const dx of [-1.35, 1.35]) this.box(group, [0.03, 1.24, 0.03], [dx, 3.43, 0], silver);
      for (let i = -6; i <= 6; i++) this.box(group, [0.026, 0.15, 0.028], [i * 0.22, 2.76, 0], ivory);
      this.scene.add(group);
    }

    // Boundary walls (split south wall for exit opening)
    this.box(this.scene, [width + 0.9, 4.1, 0.45], [0, 2, BOUNDS.maxZ + 0.2], wall);
    const exitGap = 3.8;
    const sideW = (width + 0.9 - exitGap) / 2;
    this.box(this.scene, [sideW, 4.1, 0.45], [-(exitGap + sideW) / 2, 2, BOUNDS.minZ - 0.2], wall);
    this.box(this.scene, [sideW, 4.1, 0.45], [(exitGap + sideW) / 2, 2, BOUNDS.minZ - 0.2], wall);
    const tile = floorMap.clone();
    tile.repeat.set(3,6);
    const surgical = this.surface({color:0x437c79,roughness:.56});
    this.buildSurgery(this.surface({map:tile,color:0xb1cac4}),ceiling,silver,surgical,wall);
    for (const d of DOORS) {
      const y = floorY(d.x);
      this.box(this.scene,[.45,1.62,d.d],[d.x,y+3.24,d.z],wall);
      this.box(this.scene,[.49,.11,1.7],[d.x,y+2.46,d.z],woodDark);
      for (const sign of [-1,1]) this.box(this.scene,[.48,2.42,.072],[d.x,y+1.21,d.z+sign*.813],woodDark);
    }

    // Interior layout walls from shared map.
    for (const o of OBSTACLES) {
      if (o.kind !== "wall") continue;
      const shaft = o.id.startsWith("shaft-");
      if(o.id==="lab-back" || o.id==="upper-east")continue;
      const lower=o.id.startsWith("basement-");
      const labWall=o.id.startsWith("lab-bank-") || o.id.startsWith("lab-stair-");
      const height = labWall ? 4.25+RISE : shaft || lower ? 4.1+RISE : 4.1;
      const y = labWall ? -2*RISE : lower ? -RISE : shaft ? 0 : floorY(o.x);
      this.box(this.scene,[o.w,height,o.d],[o.x,y+height/2-.05,o.z],wall);
      if ((Math.abs(o.x) !== 2.2 && o.x !== 27) || o.d < .36) continue;
      const side = Math.sign(o.x);
      const face = o.x-side*o.w/2;
      this.box(this.scene,[.045,.14,o.d],[face-side*.02,y+.055,o.z],char);
      this.box(this.scene,[.09,.22,o.d-.16],[face-side*.04,y+1.2,o.z],ivory);
      this.box(this.scene,[.012,.082,o.d-.2],[face-side*.089,y+1.2,o.z],y ? surgical : side>0 ? east : blue);
    }

    for(const {x,z,from,to} of PASSAGES){
      this.box(this.scene,[PASSAGE_WIDTH,1.46,.45],[x,3.33,z],wall);
      for(const side of [-1,1]){
        this.box(this.scene,[.085,2.6,.5],[x+side*PASSAGE_WIDTH/2,1.3,z],teal);
        this.sign(SECTORS[side>0?to:from].toUpperCase(),x,2.85,z+side*.235,
          side>0?0:Math.PI,PASSAGE_WIDTH,"#176566");
      }
    }

    // Fluorescentes largos de techo, con carcasa metálica y panel emisivo.
    LIGHT_ZONES.forEach((zone, index) => {
      this.box(this.scene, [2.1, 0.1, 0.34], [zone.x, floorY(zone.x) + 3.98, zone.z], char);
      const panel = this.box(this.scene, [1.9, 0.03, 0.24], [zone.x, floorY(zone.x) + 3.91, zone.z], tubeOn);
      panel.castShadow = false;
      if (this.settings.tubeLightIndices.includes(index) || index === 0 || (zone.x === 32 && zone.z === -21)) {
        const tube = new THREE.PointLight(0xdde5dc, 12, 14, 2);
        tube.position.set(zone.x, floorY(zone.x) + 3.55, zone.z);
        tube.userData.baseIntensity = 12;
        this.scene.add(tube);
        this.flickerLights.push(tube);
      }
    });

    this.buildExit(char, silver, rust);

    for (const obstacle of OBSTACLES) {
      if (obstacle.kind === "wall" || obstacle.kind==="drawer" || obstacle.kind==="fixture") continue;
      if (obstacle.kind === "console") {
        const {x,z,w,d} = obstacle;
        this.box(this.scene,[w-.1,1.41,.045],[x,1.64,.067],PICKUP_MATS.case);
        this.box(this.scene,[w,.09,d],[x,.92,z],ivory);
        this.box(this.scene,[w-.1,.89,d-.14],[x,.44,z],char);
        for (const side of [-1,1]) {
          const cx = x + side*.96;
          this.box(this.scene,[.09,.34,.1],[cx,1.1,z],silver);
          this.box(this.scene,[1.09,.72,.12],[cx,1.58,z],screen);
          this.box(this.scene,[1,.62,.014],[cx,1.58,z+.07],teal);
          for (const row of [-1,1]) for(const col of [-1,1]) {
            this.box(this.scene,[.47,.28,.022],[cx+col*.25,1.58+row*.154,z+.073],screen);
            this.box(this.scene,[.085,.022,.012],[cx+col*.25-.16,1.58+row*.154+.098,z+.09],PICKUP_MATS.screen);
          }
          this.box(this.scene,[.72,.034,.22],[cx,1,z+.28],screen);
        }
        this.sign("01   /   CONTROL",x,2.73,.045,0,2.9,"#225478");
        this.sign("SALIDA    →",-2.45,2.8,2,Math.PI/2,1.8,"#25533e");
      }
      else if (obstacle.kind === "bed") this.buildBed(obstacle, char, ivory, linen, blue);
      else if (obstacle.kind === "gurney") this.buildGurney(obstacle, char, silver, linen, vinyl);
      else if (obstacle.kind === "cart" && !obstacle.vault) this.scene.add(monitor(obstacle, ivory, blue, screen, silver));
      else if (obstacle.kind === "cart") this.buildCart(obstacle, rust, silver, char, ivory);
      else if (obstacle.kind === "bench") this.buildBench(obstacle, teal, char);
      else this.buildCabinet(obstacle, char, rust, ember);
    }
    // Colocar la carcasa detrás del objetivo, fuera de su campo de giro.
    for (const cam of SECURITY_CAMERAS) {
      const housing = new THREE.Group();
      housing.position.set(cam.x, floorY(cam.x)+(cam.height ?? 3.24), cam.z);
      housing.rotation.y = cam.yaw;
      const stem = (cam.x<=LAB.landing?4.3:3.91) - (cam.height ?? 3.24);
      this.box(housing,[.055,stem,.055],[0,.145+stem/2,.26],silver);
      this.box(housing,[.26,.21,.42],[0,.075,.33],ivory);
      this.box(housing,[.18,.14,.08],[0,.075,.092],screen);
      const light=this.box(housing,[.078,.055,.026],[.095,.008,.095],PICKUP_MATS.screen);
      this.cameraLights.push(light);
      light.removeFromParent();
      light.position.applyAxisAngle(new THREE.Vector3(0,1,0),cam.yaw).add(housing.position);
      light.rotation.y=cam.yaw;
      this.scene.add(housing);
    }
    // Keep moving doors out of static instancing.
    const doors = [...this.closetDoors.values()].map(({ door }) => ({ door, frame: door.parent! }));
    for (const { door } of doors) door.removeFromParent();
    serviceWing(this.scene,this.box.bind(this),this.sign.bind(this),{char,silver,wall,blue,east,teal,ivory,screen,woodDark,ceiling,ember});
    this.laboratory=addLaboratory(this.scene);
    batchHospital(this.scene, first);
    // Las matrices de estos lotes ya son definitivas. No registrar luces,
    // personajes, auras ni las hojas móviles de los armarios.
    for (const root of this.scene.children.slice(first)) {
      root.updateMatrixWorld(true);
      root.traverse(object=>{
        if (object instanceof THREE.Mesh){
          this.occlusion.track(object);
          object.matrixAutoUpdate=false;
        }
      });
    }
    this.box(this.originalWalls,[.4,4.1,28],[36.55,RISE+2,-21],wall);
    this.originalWalls.add(this.laboratory.back);
    this.scene.add(this.originalWalls,this.laboratory.seal,this.laboratory.shards,...this.cameraLights);
    for (const { door, frame } of doors) frame.add(door);
    this.buildPanels();
    this.wing=new WingMotion(this.scene,this.box.bind(this),silver,char);
    this.wing.register((o,b)=>this.occlusion.track(o,b));
    this.buildBoard(silver,char);
    this.scene.add(this.exitShutter);
  }

  private readonly cover = new THREE.Group();
  private readonly lid=new Slide(1.51);
  private readonly shutter=new Slide(0);
  private readonly lens=new Slide(1);
  private zoomTarget=1;
  private readonly breakers:THREE.Mesh[]=[];
  private readonly indicators: THREE.MeshBasicMaterial[] = [];
  private lastPanel = -1;
  private panelOpen = false;

  private buildBoard(metal: THREE.Material, dark: THREE.Material): void {
    const {x,z} = PANEL;
    const start=this.scene.children.length;
    this.sign("✚  DESFIBRILADOR",AED.x,2.25,AED.z-.07,Math.PI,2.7,"#137a69");
    const station=new THREE.Group();
    station.position.set(AED.x,0,AED.z);
    station.rotation.y=-Math.PI/2;
    this.scene.add(station);
    const face=new THREE.MeshBasicMaterial({color:0xbadad4});
    const mint=new THREE.MeshBasicMaterial({color:0x48ffb6});
    const part=(dx:number,h:number,dz:number,w:number,height:number,depth:number,mat:THREE.Material)=>
      this.box(station,[w,height,depth],[dx,h,dz],mat);
    part(.15,1.33,0,.37,1.05,1.23,metal);
    part(-.05,1.35,0,.076,.91,1.12,face);
    part(-.1,1.45,-.12,.048,.4,.69,dark);
    const ecg=[[-.42,0],[-.2,0],[-.16,-.065],[-.13,.145],[-.1,-.108],[-.07,.045],[-.04,0],[.18,0]];
    for(let i=1;i<ecg.length;i++){
      const [z0,v]=ecg[i-1],[z1,next]=ecg[i];
      const stroke=part(-.13,1.45+(v+next)/2,(z0+z1)/2,.015,.014,.005+Math.hypot(z1-z0,next-v),mint);
      stroke.rotation.x=-Math.atan2(next-v,z1-z0);
    }
    for(const side of [-1,1]){
      part(-.13,1.06,side*.27,.122,.155,.43,dark);
      part(-.21,1.07,side*.27,.063,.065,.25,metal);
    }
    part(-.11,1.44,.38,.046,.24,.24,PICKUP_MATS.screen);
    for(const k of [0,1])part(-.14,1.44,.38,.02,k?.16:.047,k?.047:.16,face);
    this.sign("⚡  TABLERO",x-.08,2.41,z,-Math.PI/2,1.55,"#935112");
    this.box(this.scene,[.18,1.2,1.1],[x+.1,1.5,z],metal);
    this.box(this.scene,[.03,1.07,.96],[x,1.5,z],dark);
    for (let i=0;i<4;i++) {
      const light = new THREE.MeshBasicMaterial({color:0xf05527});
      this.indicators.push(light);
      const offset=z-.33+i*.22;
      this.box(this.scene,[.045,.074,.13],[x-.025,1.78,offset],light);
      this.box(this.scene,[.067,.23,.135],[x-.04,1.47,offset],metal);
      this.breakers.push(this.box(this.scene,[.065,.12,.09],[x-.075,1.5,offset],dark));
    }
    this.cover.position.set(x-.11,1.51,z-.55);
    this.box(this.cover,[.045,1.16,1.08],[0,0,.55],metal);
    this.box(this.cover,[.05,.35,.06],[-.044,0,.97],dark);
    for (const y of [-.4,.4]) this.box(this.cover,[.05,.064,1.07],[0,y,.55],PICKUP_MATS.yellow);
    for (let i=0;i<3;i++) this.box(this.cover,[.052,.035,.48],[0,-.09+i*.09,.55],dark);
    this.scene.add(this.cover);
    for(const mesh of this.scene.children.slice(start)) mesh.position.y+=floorY(x);
  }

  setPanel(panel: Parts): void {
    this.extended.powered=powered(panel);
    const signature = panel.lever*10+panel.cable*5+panel.switch;
    if (signature===this.lastPanel) return;
    this.lastPanel = signature;
    this.panelOpen = !!panel.lever;
    this.indicators.forEach((light,i) => light.color.setHex((i===0 ? panel.cable : panel.switch>=i) ? 0x65eeae : 0xe55d26));

  }

  private buildSkylights(frame: THREE.Material): void {
    const sky = skyTexture();
    const paneMaterial = new THREE.MeshBasicMaterial({ map: sky, color: 0xffffff });
    const shaftMaterial = skylightShaftMaterial(0.07);
    SKYLIGHTS.forEach((skyLight, index) => {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(skyLight.w, skyLight.d), paneMaterial);
      pane.rotation.x = Math.PI / 2;
      pane.position.set(skyLight.x, 4.02, skyLight.z);
      this.scene.add(pane);

      // Marco metálico del hueco.
      this.box(this.scene, [skyLight.w + 0.24, 0.12, 0.12], [skyLight.x, 4.0, skyLight.z - skyLight.d / 2 - 0.06], frame);
      this.box(this.scene, [skyLight.w + 0.24, 0.12, 0.12], [skyLight.x, 4.0, skyLight.z + skyLight.d / 2 + 0.06], frame);
      this.box(this.scene, [0.12, 0.12, skyLight.d], [skyLight.x - skyLight.w / 2 - 0.06, 4.0, skyLight.z], frame);
      this.box(this.scene, [0.12, 0.12, skyLight.d], [skyLight.x + skyLight.w / 2 + 0.06, 4.0, skyLight.z], frame);

      if (!this.settings.skylightLightIndices.includes(index)) return;

      const shaftHeight = 3.9;
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.min(skyLight.w, skyLight.d) * 0.28, Math.min(skyLight.w, skyLight.d) * 0.72, shaftHeight, 12, 1, true),
        shaftMaterial,
      );
      shaft.position.set(skyLight.x, shaftHeight / 2 + 0.06, skyLight.z);
      shaft.renderOrder = 1;
      this.scene.add(shaft);

      const light = new THREE.SpotLight(0xd6eaff, 24, 8, 0.52, 0.92, 1.35);
      light.position.set(skyLight.x, 3.9, skyLight.z);
      light.target.position.set(skyLight.x, 0, skyLight.z);
      light.userData.baseIntensity = 24;
      this.scene.add(light, light.target);
      this.skylightLights.push(light);
    });
  }

  private readonly panels = new Map<string, { left: THREE.Mesh; right: THREE.Mesh; open: boolean; kicked:number; slide:Slide }>();

  syncDoors(closed: string[]): void {
    this.laboratory.sync(closed.includes(LAB_GATE.id));
    for (const [id,pair] of this.panels) {
      const open=!closed.includes(id);
      if (!open) pair.kicked=-Infinity;
      else if (!pair.open && this.attack?.kind==="breach" && this.attack.target===id) pair.kicked=this.time;
      pair.open=open;
    }
  }

  private floorSigns:((on:boolean)=>void)[]=[];
  private signsExtended=false;
  private setFloorSigns(on:boolean){
    if(this.signsExtended===on)return;
    this.signsExtended=on;
    for(const change of this.floorSigns)change(on);
  }
  private sign(text: string, x: number, y: number, z: number, yaw: number, width: number, color = "#234952"): void {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = color;
    ctx.fillRect(0,0,512,96);
    ctx.fillStyle = "#f4efdc";
    ctx.font = "bold 47px Arial";
    ctx.textAlign = "center";
    ctx.fillText(text,256,65,488);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    if(/^(01|02)\s+\//.test(text)){
      this.floorSigns.push(on=>{
        ctx.fillStyle=color;ctx.fillRect(0,0,512,96);ctx.fillStyle="#f4efdc";
        ctx.fillText(on?text.replace(/^01/,"00").replace(/^02/,"+1"):text,256,65,488);
        map.needsUpdate=true;
      });
    }
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width,width*96/512), new THREE.MeshBasicMaterial({ map }));
    panel.position.set(x,y,z);
    panel.rotation.y = yaw;
    this.scene.add(panel);
  }

  private buildSurgery(floor: THREE.Material, ceiling: THREE.Material, rail: THREE.Material, accent: THREE.Material, wall: THREE.Material): void {
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(14,28), floor);
    deck.position.set(29.5, RISE-.03, -21);
    deck.rotation.x = -Math.PI/2;
    deck.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(22,28), ceiling);
    roof.rotation.x = Math.PI/2;
    roof.position.set(25.5, RISE+4.05, -21);
    this.scene.add(deck,roof);
    const run = LANDING-BASE_EDGE, steps = 24;
    for (const z of STAIRS) {
      for (let i=0; i<steps; i++) {
        const x = BASE_EDGE + (i+.5)*run/steps;
        const top = RISE*(i+1)/steps - .03;
        this.box(this.scene,[run/steps,.23,3],[x,top-.115,z],rail);
        this.box(this.scene,[.04,.026,2.96],[x-run/steps/2+.022,top,z],accent);
      }
      const length = Math.hypot(run,RISE);
      for (const side of [-1,1]) {
        this.box(this.scene,[length,.078,.08],[18.5,RISE/2+.92,z+side*1.39],rail).rotation.z = Math.atan2(RISE,run);
        this.box(this.scene,[length,.19,.04],[18.5,RISE/2+1.24,z+side*1.47],accent).rotation.z = Math.atan2(RISE,run);
      }
      this.box(this.scene,[.46,1.25,3],[BASE_EDGE,3.45,z],wall);
      this.box(this.scene,[.46,1.25,3],[LANDING,RISE+3.45,z],wall);
      this.sign("02   /   CIRUGÍA",BASE_EDGE-.24,3.16,z,-Math.PI/2,2.48);
      this.sign("01   /   SALIDA",LANDING+.24,RISE+3.16,z,Math.PI/2,2.48,"#25533e");
      this.box(this.scene,[.46,1.46,2.25],[2.2,3.32,z],wall);
      this.sign("02   /   ESCALERAS",1.96,2.95,z,-Math.PI/2,1.96);
      for (const dir of [-1,1]) {
        this.box(this.scene,[1.72,.38,.055],[1.59,2.91,z+dir*1.16],accent);
        this.sign("02   /   CIRUGÍA  "+(dir>0?"→":"←"),1.59,2.91,z+dir*1.19,dir>0?0:Math.PI,1.68);
      }
    }
    for (const door of DOORS) {
      const side = Math.sign(door.x);
      const color = door.x===27 ? "#22665f" : side>0 ? "#804527" : "#225478";
      this.sign(roomName(door).toUpperCase(),door.x-side*.245,floorY(door.x)+2.84,door.z,-side*Math.PI/2,2.18,color);
    }
    this.sign("01   /   SALIDA",0,3.13,-46.41,0,2.4,"#25533e");
    // Suspended surgical lamps and coloured splash guards.
    for (const z of [-13.5,-32.8]) {
      this.box(this.scene,[.08,1.14,.08],[32,RISE+3.51,z],rail);
      this.box(this.scene,[1.45,.18,.78],[32,RISE+2.94,z],accent);
      for (const dx of [-.48,0,.48]) this.box(this.scene,[.34,.04,.54],[32+dx,RISE+2.834,z],this.exitLamp);
    }
    this.box(this.originalWalls,[.055,.48,28],[36.33,RISE+1.15,-21],accent);
    this.box(this.scene,[.07,.34,16.2],[22.51,RISE+1.26,-20.6],accent);
    this.sign("02   /   CIRUGÍA",22.56,RISE+2,-20.6,Math.PI/2,3.45);
    this.sign("SALIDA    /    01",25,RISE+2.28,-34.97,0,2.79,"#25533e");
    this.sign("SALIDA    /    01",25,RISE+2.28,-7.03,Math.PI,2.79,"#25533e");
    for (const z of [-18,-28]) this.box(this.scene,[1.42,.12,.56],[25,RISE+3.94,z],this.exitLamp);
  }

  private readonly exitLamp = new THREE.MeshBasicMaterial({color:0xe1f9ef});

  private buildPanels(): void {
    const map = canvasTexture(256,1,1,ctx => {
      ctx.fillStyle = "#695342";
      ctx.fillRect(0,0,256,256);
      ctx.fillStyle = "#40352d";
      ctx.fillRect(0,0,7,256); ctx.fillRect(249,0,7,256);
      ctx.fillStyle = "#aaada6";
      ctx.fillRect(45,23,166,91); ctx.fillRect(23,131,210,9);
      ctx.fillStyle = "#182426";
      ctx.fillRect(53,26,150,85);
      ctx.fillStyle = "#929696";
      ctx.fillRect(0,229,256,27);
    });
    const material = this.surface({map, roughness:.65});
    const geometry = new THREE.BoxGeometry(.161,2.46,.78);
    for (const d of DOORS) {
      const left = new THREE.Mesh(geometry,material);
      const right = new THREE.Mesh(geometry,material);
      left.position.set(d.x,floorY(d.x)+1.21,d.z-.39);
      right.position.set(d.x,floorY(d.x)+1.21,d.z+.39);
      left.castShadow = right.castShadow = left.receiveShadow = right.receiveShadow = true;
      const marks=new THREE.Group();
      const blood=new THREE.MeshBasicMaterial({color:0x651b10});
      for(const side of [-1,1])for(let i=-1;i<=1;i++){
        this.box(marks,[.009,.59,.023],[side*.084,.21,i*.089],blood).rotation.x=.39;
      }
      marks.visible=false;left.add(marks);
      this.panels.set(d.id,{left,right,open:false,kicked:-Infinity,slide:new Slide(.39)});
      this.scene.add(left,right);
    }
  }

  private buildBench(o: Obstacle, teal: THREE.Material, frame: THREE.Material): void {
    const bench = new THREE.Group();
    bench.position.set(o.x, floorY(o.x), o.z);
    const side = o.x < 0 ? -1 : 1;
    for (const x of [-o.w / 2 + 0.1, o.w / 2 - 0.1]) {
      for (const z of [-o.d / 2 + 0.1, o.d / 2 - 0.1]) this.box(bench, [0.07, 0.4, 0.07], [x, 0.2, z], frame);
    }
    this.box(bench, [o.w - 0.08, 0.06, o.d - 0.1], [0, 0.42, 0], frame);
    const seats = Math.max(2, Math.round(o.d / 0.55));
    const step = o.d / seats;
    for (let index = 0; index < seats; index += 1) {
      this.box(bench, [o.w - 0.14, 0.09, step - 0.05], [0, 0.5, -o.d / 2 + step * (index + 0.5)], teal);
      this.box(bench, [0.09, 0.53, step - 0.05], [side * 0.24, 0.79, step * (index + 0.5) - o.d / 2], teal).rotation.z = -side * 0.16;
    }
    this.box(bench, [o.w - 0.12, 0.05, 0.07], [0, 0.68, -o.d / 2 + 0.03], frame);
    this.box(bench, [o.w - 0.12, 0.05, 0.07], [0, 0.68, o.d / 2 - 0.03], frame);
    this.scene.add(bench);
  }

  private readonly exitShutter = new THREE.Group();
  private exitOpen = false;

  private buildExit(char: THREE.Material, silver: THREE.Material, rust: THREE.Material): void {
    const door = new THREE.Group();
    door.position.set(EXIT_POINT.x, 0, BOUNDS.minZ - 0.1);
    this.exitShutter.position.set(0,0,BOUNDS.minZ-.15);
    this.box(this.exitShutter,[3.8,3.18,.17],[0,1.56,0],char);
    this.box(this.exitShutter,[2.78,.07,.11],[0,1.15,.135],silver);
    this.box(door,[3.86,1.21,.24],[0,3.46,0],char);
    for (const side of [-1,1]) this.box(door,[.16,3.12,.26],[side*1.82,1.55,.04],rust);
    this.box(door,[3.53,.09,.12],[0,2.61,.18],this.exitMaterial);
    this.box(door,[3.86,3.1,.12],[0,1.48,-1.1],this.exitLamp);
    this.box(door,[3.86,.13,1.36],[0,-.08,-.48],silver);
    for (const side of [-1,1]) this.box(door,[.16,3.12,1.2],[side*1.82,1.55,-.62],char);
    this.scene.add(door);
  }

  private buildBed(o: Obstacle, char: THREE.Material, shell: THREE.Material, linen: THREE.Material, blue: THREE.Material): void {
    const bed = new THREE.Group();
    bed.position.set(o.x, floorY(o.x), o.z);
    bed.rotation.y = o.x > 0 ? Math.PI : 0;
    this.box(bed, [o.w - 0.1, 0.13, o.d], [0, 0.62, 0], shell);
    this.box(bed, [o.w - 0.18, 0.17, o.d - 0.08], [0, 0.77, 0], linen);
    this.box(bed, [0.49, 0.13, 0.76], [-0.83, 0.91, 0], linen).rotation.z = -0.19;
    for (const side of [-1, 1]) {
      const x = side * (o.w / 2 - 0.04);
      this.box(bed, [0.08, 0.49, o.d], [x, 0.78, 0], shell);
      this.box(bed, [0.012, 0.21, o.d - 0.12], [x + side * 0.041, 0.8, 0], blue);
      this.box(bed, [0.06, 0.045, o.d], [x, 1.12, 0], shell);
      for (const z of [-1, 0, 1]) this.box(bed, [0.06, 0.09, 0.08], [x, 1.06, z * (o.d / 2 - 0.04)], shell);
      for (const z of [-0.43, 0.43]) {
        const leg = side * (o.w / 2 - 0.18);
        this.box(bed, [0.09, 0.42, 0.09], [leg, 0.35, z], char);
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.055, 10), char);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(leg, 0.065, z);
        bed.add(wheel);
      }
    }
    this.scene.add(bed);
  }

  private buildGurney(bounds: Obstacle, char: THREE.Material, rust: THREE.Material, linen: THREE.Material, vinyl: THREE.Material): void {
    const rotated = bounds.d > bounds.w;
    const o = rotated ? { ...bounds, w: bounds.d, d: bounds.w } : bounds;
    const gurney = new THREE.Group();
    if (rotated) gurney.rotation.y = Math.PI / 2;
    gurney.add(makeDrape(o.w, o.d, vinyl));
    gurney.position.set(o.x, floorY(o.x), o.z);
    this.box(gurney, [o.w - 0.1, 0.08, o.d - 0.14], [0, 0.78, 0], rust);
    this.box(gurney, [o.w - 0.22, 0.12, o.d - 0.26], [0, 0.88, 0], linen);
    for (const x of [-o.w / 2 + 0.2, o.w / 2 - 0.2]) {
      for (const z of [-o.d / 2 + 0.14, o.d / 2 - 0.14]) {
        this.box(gurney, [0.06, 0.62, 0.06], [x, 0.4, z], rust);
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 8), char);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.08, z);
        gurney.add(wheel);
      }
    }
    this.scene.add(gurney);
  }

  private buildCart(o: Obstacle, rust: THREE.Material, silver: THREE.Material, grime: THREE.Material, shell: THREE.Material): void {
    const cart = new THREE.Group();
    cart.position.set(o.x, floorY(o.x), o.z);
    this.box(cart, [o.w - 0.08, 0.04, o.d - 0.2], [0, 0.22, 0], rust);
    this.box(cart, [o.w, 0.045, o.d - 0.1], [0, 0.77, 0], silver);
    for (let i = 0; i < 3; i++) {
      const x = i * 0.19 - 0.19;
      this.box(cart, [0.14, 0.19, 0.095], [x, 0.89, -0.18], shell);
      this.box(cart, [0.142, 0.045, 0.097], [x, 0.93, -0.18], rust);
    }
    this.box(cart, [o.w - 0.06, 0.06, o.d - 0.14], [0, 0.42, -0.05], grime);
    this.box(cart, [o.w, 0.04, 0.04], [0, 0.82, o.d / 2 - 0.05], rust);
    this.box(cart, [o.w, 0.04, 0.04], [0, 0.82, -o.d / 2 + 0.05], rust);
    this.box(cart, [0.04, 0.04, o.d - 0.1], [-o.w / 2, 0.82, 0], rust);
    this.box(cart, [0.04, 0.04, o.d - 0.1], [o.w / 2, 0.82, 0], rust);
    this.box(cart, [o.w, 0.04, 0.04], [0, 1.0, o.d / 2 - 0.02], rust);
    for (const x of [-o.w / 2 + 0.04, o.w / 2 - 0.04]) {
      this.box(cart, [0.04, 0.2, 0.04], [x, 0.92, o.d / 2 - 0.02], silver);
      for (const z of [-o.d / 2 + 0.15, o.d / 2 - 0.15]) {
        this.box(cart, [0.04, 0.71, 0.04], [x, 0.46, z], silver);
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 8), rust);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.07, z);
        cart.add(wheel);
      }
    }
    this.scene.add(cart);
  }

  private readonly closetDoors = new Map<string, { door: THREE.Group; opened: number }>();

  openRefuge(id: string): void {
    const entry = this.closetDoors.get(id);
    if (entry) entry.opened = this.time;
  }

  private buildCabinet(o: Obstacle, char: THREE.Material, rust: THREE.Material, ember: THREE.Material): void {
    const cabinet = new THREE.Group();
    cabinet.position.set(o.x, floorY(o.x), o.z);
    cabinet.rotation.y = -Math.sign(o.x) * Math.PI / 2;
    const width = o.d, depth = o.w, front = depth / 2 - 0.04;
    this.box(cabinet, [width, 2.3, 0.06], [0, 1.15, -front], char);
    for (const x of [-1, 1]) this.box(cabinet, [0.045, 2.3, depth], [x * (width / 2 - 0.023), 1.15, 0], rust);
    for (const y of [0.04, 2.26]) this.box(cabinet, [width, 0.08, depth], [0, y, 0], char);
    const door = new THREE.Group();
    door.position.set(-width / 2 + 0.05, 0, front);
    const center = width / 2 - 0.05;
    this.box(door, [2 * center, 2.12, 0.047], [center, 1.15, 0], rust);
    this.box(door, [0.04, 0.29, 0.064], [width - 0.19, 1.15, 0.05], ember);
    for (let i = 0; i < 4; i++) this.box(door, [width - 0.32, 0.022, 0.012], [center, 1.83 + i * 0.064, 0.025], char);
    cabinet.add(door);
    this.closetDoors.set(o.id, { door, opened: -10 });
    this.scene.add(cabinet);
  }

  private makePickup(kind: PickupKind): THREE.Group {
    const group = new THREE.Group();
    group.add(pickupModel(kind));
    const label = new THREE.Sprite(itemMaterial(kind));
    label.position.y = .64;
    group.userData.label = label;
    group.add(label);
    return group;
  }

  setHighlight(target: HighlightTarget | null): void {
    if (!target) {
      this.highlightFrame.visible = false;
      return;
    }
    this.highlightFrame.visible = true;
    this.highlightFrame.position.set(target.x, floorY(target.x)+(target.y ?? target.height / 2), target.z);
    this.highlightFrame.scale.set(target.width, target.height, target.depth);
    this.highlightMaterial.color.setHex(target.color ?? 0xd59a68);
  }

  get renderScale(): number {
    return this.currentRenderScale;
  }

  setRenderScale(scale: number): void {
    const next = Math.max(0.55, Math.min(1, scale));
    if (Math.abs(next - this.currentRenderScale) < 0.01) return;
    this.currentRenderScale = next;
    this.resize();
  }

  resize(): void {
    const parent = this.renderer.domElement.parentElement ?? this.renderer.domElement;
    const width = parent.clientWidth;
    const height = parent.clientHeight;
    if (!width || !height) return;
    const pixelRatio = this.maxPixelRatio * this.currentRenderScale;
    const ratioChanged = Math.abs(pixelRatio - this.appliedPixelRatio) > 0.001;
    if (!ratioChanged && width === this.viewportWidth && height === this.viewportHeight) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // Ajustar tamaño y densidad juntos evita reasignar el búfer dos veces.
    this.renderer.setDrawingBufferSize(width,height,pixelRatio);
    this.appliedPixelRatio=pixelRatio;
    this.viewportWidth = width;
    this.viewportHeight = height;
  }

  setTitleMode(active: boolean): void {
    if (this.titleMode === active) return;
    this.titleMode = active;
    for (const light of this.hallLights) light.intensity = light.userData.strength * (active ? .22 : .79 * ENVIRONMENT_LIGHT);
    this.emergency.color.setHex(active ? 0xff491a : 0xc2d0c2);
    if (active) this.emergency.position.set(1.86,1.52,3.85);
    else this.emergency.position.set(-5.3,2.8,-26);
    this.emergency.intensity = active ? 15 : 9 * ENVIRONMENT_LIGHT;
    (this.scene.background as THREE.Color).setHex(0x1b1e1b).multiplyScalar(active ? 1 : ENVIRONMENT_LIGHT);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.setHex(active ? 0x224042 : 0x172324);
    fog.density = active ? .085 : .017;
    this.setMonsterTarget(0,0,0,false,false,false);
    this.monster.visible = false;
    this.camera.fov = active ? 59 : 76;
    this.camera.updateProjectionMatrix();
    if (active) {
      this.syncArchitecture(undefined,[],0);
      this.wing.view=undefined;
      this.attack = this.work = null;
      this.setFlashlight(false);
      this.setRole("survivor");
      this.setHighlight(null);
    }
  }

  titlePose(now: number): void {
    this.setTitleMode(true);
    const drift = this.steady ? 0 : Math.sin(now*.00042);
    const portrait = this.camera.aspect < 1;
    this.setPose(.04*drift, 7.25, portrait ? 0 : .16+.013*drift, portrait ? -.055 : -.045, 1.38);
    this.setMonsterTarget(portrait ? .14 : .96, 4.52, Math.PI-(portrait ? .1 : .42),true,false,false);
    this.emergency.intensity=options.flicker ? 14+1.4*drift : 14;
  }

  adjustStride(sprint: boolean, dt: number): void {
    const fov = THREE.MathUtils.damp(this.camera.fov, sprint && !this.steady ? 81 : 76, 9, dt);
    if (Math.abs(fov-this.camera.fov) < .003) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  setRole(role: Role): void {
    this.nightLight.visible = role === "monster";
  }

  setFlashlight(enabled: boolean, busy=false): void {
    // Evitar cambiar la variante del shader al ocupar las dos manos.
    this.flashlightOn = enabled && !busy;
    this.torch.visible = enabled;
    this.torch.shadow.autoUpdate = this.flashlightOn;
    if (!this.flashlightOn) this.torch.intensity=0;
    this.flashlightBeam.visible = this.flashlightOn;
  }

  setBattery(value: number): void {
    this.battery = value;
  }

  setExitOpen(open: boolean): void {
    this.exitOpen = open;
    this.exitMaterial.color.setHex(open ? 0x6f9f82 : 0xb26a3c);
    this.exitMaterial.emissive.setHex(open ? 0x2b6b47 : 0x713015);
  }

  setPose(x: number, z: number, yaw: number, pitch: number, eye: number, roll=0): void {
    this.camera.position.set(x, floorY(x)+eye, z);
    this.camera.rotation.set(pitch, yaw, this.steady ? 0 : roll, "YXZ");
  }

  setMonsterTarget(x: number, z: number, yaw: number, visible: boolean, stunned: boolean, running: boolean): void {
    if ((!this.monsterTarget.visible || Math.hypot(x-this.monsterState.x,z-this.monsterState.z)>5) && visible) this.monsterState = { x, z, yaw };
    this.monsterTarget.x = x;
    this.monsterTarget.z = z;
    this.monsterTarget.yaw = yaw;
    this.monsterTarget.visible = visible;
    this.monsterTarget.stunned = stunned;
    this.monsterTarget.running = running;
  }

  triggerFear(): void {
    this.variant=(this.variant+1+Math.floor(Math.random()*2))%3;
    this.fearUntil = performance.now() + SCARE_MS;
  }

  setZoom(zoom: boolean,immediate=false): void {
    this.zoomTarget=zoom?2:1;
    if(this.steady || immediate) {
      this.lens.value=this.camera.zoom=this.zoomTarget;
      this.lens.velocity=0;
      this.camera.updateProjectionMatrix();
    }
  }

  setPlayers(players: PlayerView[], ownId: string, surveillance = false, watched=""): void {
    if(!watched) this.observed="";
    const own = players.find(p=>p.id===ownId);
    const survivors = players.filter(player => player.role === "survivor");
    // Conservar el modelo local entre consultas para no regenerar el esqueleto al cambiar de vista.
    const showSelf = surveillance || this.avatars.has(ownId);
    const activeIds = new Set(survivors.filter(p => (showSelf || p.id!==ownId || isBody(p)) && (!p.caught || isBody(p)) && !p.respawning).map(p=>p.id));
    for (const [id, remote] of this.avatars) {
      if (!activeIds.has(id) || survivors.find(p=>p.id===id)?.look!==remote.player.look) {
        this.scene.remove(remote.model.group,remote.aura);
        remote.model.dispose();
        this.avatars.delete(id);
      }
    }
    for (const player of players) {
      if (!activeIds.has(player.id)) continue;
      let remote = this.avatars.get(player.id);
      if (player.x === null || player.z === null) {
        if (remote) {
          remote.player = player;
          remote.model.group.visible = remote.aura.visible = false;
        }
        continue;
      }
      if (!remote) {
        const variant = player.look;
        const model = survivor(variant, remoteBeam);
        this.scene.add(model.group);
        const aura = new THREE.Sprite(marker);
        aura.renderOrder = 8;
        aura.position.y = 1;
        aura.scale.set(1.78,3.12,1);
        this.scene.add(aura);
        remote = { model, aura, hide:Number(player.hidden), leap:0, x: player.x, z: player.z, yaw: player.yaw, player };
        this.avatars.set(player.id, remote);
      }
      if (Math.hypot(remote.x - player.x, remote.z - player.z) > 3.4 || remote.player.x === null) {
        remote.x = player.x;
        remote.z = player.z;
      }
      remote.player = player;
      remote.model.group.visible = player.id!==watched && (surveillance || ((player.id!==ownId || isBody(player)) && player.carriedBy !== ownId && (own?.caught || own?.carriedBy !== player.id))) && (!player.hidden || remote.hide<1);
      remote.aura.visible = player.id!==watched && !surveillance && player.id!==ownId && player.injured && own?.role==="survivor" && player.carriedBy!==ownId;
      if (player.hidden) remote.aura.position.set(player.x,floorY(player.x)+1,player.z);
      remote.model.lamp.visible = remote.model.beam.visible = player.id!==ownId && player.flashlight && player.battery > 0;
    }
  }

  setPickups(items: PickupView[]): void {
    const signature = items.map((item) => item.id).join(",");
    if (signature === this.pickupSignature) return;
    this.pickupSignature = signature;
    const remaining = new Set(items.map((item) => item.id));
    for (const [id, mesh] of this.pickups) {
      if (!remaining.has(id)) {
        this.scene.remove(mesh);
        this.occlusion.remove(mesh);
        this.pickups.delete(id);
      }
    }
    for (const item of items) {
      if (this.pickups.has(item.id)) continue;
      const mesh = this.makePickup(item.kind);
      const drop=item.id.startsWith("drawer:")?drawersFor(true).find(d=>d.id===item.id.slice(7)):undefined;
      mesh.userData.baseY = floorY(item.x)+pickupHeight(item.kind,item.id);
      mesh.userData.fixed = item.kind === "tablet" || !!drop;
      if(drop){
        const side=Math.sign(item.z-drop.z);
        const model=mesh.children[0];
        model.rotation.order="YXZ";
        model.rotation.y=(side<0?Math.PI:0)+.22;
        model.rotation.x=-Math.PI/2+.13;
        if(item.flightMs){
          mesh.userData.toss={
            end:performance.now()+item.flightMs,
            x:item.x,z:item.z,dx:drop.x-item.x,dz:drop.z+side*.51-item.z,
            height:.91-pickupHeight(item.kind,item.id),side
          };
        }
      }
      mesh.userData.phase=item.x*.8+item.z*1.74;
      mesh.position.set(item.x, mesh.userData.baseY, item.z);
      this.scene.add(mesh);
      this.pickups.set(item.id, mesh);
      // Incluir el rótulo flotante en su tamaño máximo y todo el giro del objeto.
      const size = new THREE.Vector3(3.9,2.4,3.9);
      this.occlusion.track(mesh,new THREE.Box3().setFromCenterAndSize(mesh.position,size));
    }
  }

  addFlare(x: number, z: number, fromX: number, fromZ: number,flash=false): void {
    const slot = this.flares.reduce((a,b) => a.born < b.born ? a : b);
    slot.born = this.time;
    slot.start.set(fromX, floorY(fromX)+1.21,fromZ);
    slot.end.set(x,floorY(x)+.048,z);
    slot.flight=.48+Math.min(5,Math.hypot(x-fromX,z-fromZ))*.041;
    slot.glow.rotation.order="YXZ";
    slot.glow.rotation.y=Math.atan2(x-fromX,z-fromZ);
    slot.light.color.setHex(flash?0xc8eaff:0xff6224);
    slot.light.intensity=0;
    slot.grenade.visible=flash;
    if(flash)slot.flight=FLASH.flight/1000;
    slot.glow.visible = !flash;
  }

  resetEffects(): void {
    this.gestureAt=-10;
    this.raging=false;
    this.drive=this.support=0;
    for (const flare of this.flares) {
      flare.grenade.visible=false;
      flare.born = -10;
      flare.light.intensity = 0;
      flare.glow.visible = false;
    }
  }

  update(dt: number): void {
    this.time += dt;
    this.extended.update(this.camera.position.x,this.time,dt,this.wing.view?.searched);
    this.laboratory.update(dt);
    this.wing.advance(dt,this.time,options.flicker);
    this.effects.update(dt);
    const zoom=this.lens.advance(this.zoomTarget,dt,28);
    if(zoom!==this.camera.zoom) {this.camera.zoom=zoom;this.camera.updateProjectionMatrix();}
    this.cover.position.y=this.lid.advance(this.panelOpen?3.25:1.51,dt,13);
    this.exitShutter.position.y=this.shutter.advance(this.exitOpen?3.4:0,dt,6);
    this.breakers.forEach((breaker,i)=>{
      const on=this.indicators[i].color.g>this.indicators[i].color.r;
      breaker.rotation.z=THREE.MathUtils.damp(breaker.rotation.z,on ? -.55 : .55,20,dt);
    });
    for (const d of DOORS) {
      const pair = this.panels.get(d.id)!;
      const hit=this.attack?.target===d.id ? impact(this.attack) : 0;
      pair.left.position.x=pair.right.position.x=d.x+Math.sign(d.x)*hit*.18;
      const age=this.time-pair.kicked;
      const fall=age<1.8 ? THREE.MathUtils.smoothstep(age,0,.31)*(1-THREE.MathUtils.smoothstep(age,1.42,1.8)) : 0;
      const angle=fall*1.51-.083*pulse(age,.31,.38,.5)-.02*pulse(age,.5,.54,.61);
      pair.left.rotation.z=pair.right.rotation.z=hit*.095-Math.sign(d.x)*angle;
      pair.left.position.x+=Math.sign(d.x)*1.21*Math.sin(angle);
      pair.right.position.x=pair.left.position.x;
      pair.left.position.y=pair.right.position.y=floorY(d.x)+1.21*Math.cos(angle)+.045*fall;
      // Separar las hojas mientras están en el suelo para que al levantarse
      // no vuelvan a cruzar el paso que ya permite el servidor.
      pair.left.children[0].visible=!!this.wing.view?.scratches.includes(d.id);
      const offset = pair.open && age>=.95 ? 1.175 : !pair.open && ["w-c3-r","w-c5-l"].includes(d.id)?.46:.39;
      const distance=pair.slide.advance(offset,dt,29);
      this.occlusion.setClosed(d.id,!pair.open && distance<=.46 && offset===.39 && !fall && !hit);
      pair.left.position.z = d.z-distance;
      pair.right.position.z = d.z+distance;
    }
    for (const { door, opened } of this.closetDoors.values()) {
      const age = this.time - opened;
      if (age > 1.6 && !door.rotation.y) continue;
      door.rotation.y=-1.39*ease(age,0,.35)*(1-ease(age,1.13,1.6))-.074*pulse(age,.24,.36,.53);
    }
    this.highlightMaterial.opacity = 0.68 + Math.sin(this.time * 6) * 0.18;
    marker.opacity = .83+.16*Math.sin(this.time*4);
    const follow = 1 - Math.exp(-14 * dt);
    for (const remote of this.avatars.values()) {
      const { model, player } = remote;
      if (!model.group.visible || player.x === null || player.z === null) continue;
      const dx = (player.x - remote.x) * follow, dz = (player.z - remote.z) * follow;
      remote.x += dx;
      remote.z += dz;
      remote.yaw += wrapAngle(player.yaw - remote.yaw) * follow;
      remote.hide = THREE.MathUtils.clamp(remote.hide+(player.hidden ? dt : -dt)*2.5,0,1);
      if (remote.hide === 1) {
        model.group.visible = false;
        continue;
      }
      remote.leap += (Math.sin(Math.PI*player.jump)-remote.leap)*(1-Math.exp(-29*dt));
      const hidden=ease(remote.hide);
      model.group.position.set(remote.x,footLevel+floorY(remote.x)-.24*hidden,remote.z);
      remote.aura.position.set(remote.x,floorY(remote.x)+1,remote.z);
      model.group.rotation.y = remote.yaw;
      if(isBody(player)){
        model.group.rotation.x=0;
        model.fallen(!!player.carriedBy);
        continue;
      }
      const motion=this.effects.motion.get(player.id);
      const slide=player.sliding?remote.leap:0;
      model.animate(this.time,dt,dx,dz,player,player.sliding?0:remote.leap,hidden,motion);
      model.group.rotation.x=slide*1.36;model.group.position.y+=slide*.1;
    }
    const target = this.monsterTarget;
    const previousX = this.monsterState.x;
    const previousZ = this.monsterState.z;
    this.monster.visible = target.visible;
    if(Math.hypot(target.x-previousX,target.z-previousZ)>6){
      this.monsterState.x=target.x;this.monsterState.z=target.z;
    }
    if (target.visible) {
      this.monsterState.x += (target.x - this.monsterState.x) * follow;
      this.monsterState.z += (target.z - this.monsterState.z) * follow;
      this.monsterState.yaw += wrapAngle(target.yaw - this.monsterState.yaw) * follow;
      const dx=this.monsterState.x-previousX,dz=this.monsterState.z-previousZ;
      this.monster.position.set(this.monsterState.x, footLevel+floorY(this.monsterState.x), this.monsterState.z);
      this.monster.rotation.y = this.monsterState.yaw;
      this.hunter.animate(this.time, dt, dx, dz, target.running, target.stunned,this.attack);
    }
    const grip=this.grapple;
    if(grip){
      const human=this.avatars.get(grip.id);
      const {human:a,monster:b,yaw}=grip.view;
      if(human && human.model.group.visible){
        human.model.group.position.set(a.x,floorY(a.x)+footLevel,a.z);
        human.model.group.rotation.set(0,yaw,0);
        human.model.struggle(this.time,grip.push,grip.strike,grip.sweep);
      }
      if(this.monster.visible){
        this.monster.position.set(b.x,floorY(b.x)+footLevel,b.z);
        this.monster.rotation.y=yaw+Math.PI;
        this.hunter.struggle(this.time,grip.push,grip.strike,grip.sweep);
      }
    }
    for (const mesh of this.pickups.values()) {
      const toss=mesh.userData.toss;
      if(toss){
        const t=1-THREE.MathUtils.clamp((toss.end-performance.now())/DRAWER_FLIGHT_MS,0,1);
        if(t>=.82 && !toss.landed){
          toss.landed=true;
          spatialSound(toss.x,toss.z,"drop");
        }
        const u=Math.min(1,t/.82);
        const hop=.052*pulse(t,.82,.90,1);
        mesh.position.set(toss.x+toss.dx*(1-u),
          mesh.userData.baseY+toss.height*(1-u)+4.905*(.82*DRAWER_FLIGHT_MS/1000)**2*u*(1-u)+hop,
          toss.z+toss.dz*(1-u));
        mesh.children[0].rotation.x=-Math.PI/2+.13+.68*Math.sin(Math.PI*u);
        mesh.children[0].rotation.y=(toss.side<0?Math.PI:0)+.22+.82*(1-u);
        if(t>=1)delete mesh.userData.toss;
      }
      const label: THREE.Sprite = mesh.userData.label;
      const distance = this.camera.position.distanceTo(mesh.position);
      label.visible = !toss && distance<8 && distance>2 && !this.nightLight.visible;
      const width = Math.max(.29, Math.min(1.65,distance*Math.min(.35,this.camera.aspect*.55)));
      label.scale.set(width,width/4.8,1);
      if (!mesh.userData.fixed && !this.steady) {
        const wave=this.time*2.25+mesh.userData.phase;
        mesh.rotation.y+=dt*(.91+.21*Math.cos(wave));
        mesh.rotation.z=.049*Math.sin(wave*.5);
        mesh.position.y=mesh.userData.baseY+.046*Math.sin(wave);
      }
    }
    for (const flare of this.flares) {
      const age = this.time - flare.born;
      if(flare.grenade.visible){
        const t=Math.min(1,age/flare.flight);
        flare.grenade.position.lerpVectors(flare.start,flare.end,t);
        flare.grenade.position.y+=4.905*flare.flight**2*t*(1-t);
        flare.grenade.rotation.set(8*t,4*t,1.3*t);
        flare.light.position.copy(flare.grenade.position);
        flare.light.position.y+=.32;
        if(t===1)flare.light.intensity=(options.flicker?96:15)*(1-ease(age,flare.flight,flare.flight+.32));
        if(age>=flare.flight+.32)flare.grenade.visible=false;
        continue;
      }
      if (!flare.glow.visible) continue;
      if (age >= 8) {
        flare.light.intensity = 0;
        flare.glow.visible = false;
        continue;
      }
      const t=Math.min(1,age/flare.flight);
      const bounce=age-flare.flight;
      const hop=.138*pulse(bounce,0,.115,.256)+.032*pulse(bounce,.256,.32,.4);
      flare.glow.position.lerpVectors(flare.start,flare.end,t);
      flare.glow.position.y+=4.905*flare.flight*flare.flight*t*(1-t)+hop;
      flare.glow.rotation.x=2.5*Math.PI*t+.42*pulse(bounce,0,.09,.245)-.13*pulse(bounce,.245,.31,.39);
      const burn=1-ease(age,6.7,8);
      const flicker=options.flicker ? .96+.038*Math.sin(39*age)+.017*Math.sin(65*age) : 1;
      flare.glow.scale.setScalar(burn*flicker);
      flare.light.position.copy(flare.glow.position);
      flare.light.position.y+=.33;
      flare.light.intensity=41*burn*flicker*(.74+.26*Math.sqrt(1-age/8));
    }
    if (this.flashlightOn) {
      if(this.battery<20 && this.time>=this.nextFault){
        this.lastFault=this.time;
        this.nextFault=this.time+1.1+this.battery*.14+Math.random()*1.6;
        playEffect("batteryFault");
      }
      const age=this.time-this.lastFault;
      const fault=options.flicker && this.battery<20 && (age<.063 || (age>.091 && age<.15));
      this.torch.intensity=fault?12:92;
    }
    // El relleno sigue a la cámara. Así también se oscurece un canal remoto
    // cuando su sector se queda sin corriente, incluso con calidad baja.
    const shift=this.wing.view;
    const alarm=shift && shift.exitIn>=0;
    const power=(x:number,z:number)=>shift?.outage?0:shift?.blackout?THREE.MathUtils.smoothstep(Math.hypot(x-shift.darkX,z-shift.darkZ),8,12):1;
    if(!this.titleMode){
      const eye=this.camera.position;
      const lower=THREE.MathUtils.smoothstep(-eye.x,14.5,22.5);
      const area=zone(eye.x),tunnel=area===BIO && eye.z<BIO_Z-17.8;
      const gallery=tunnel?THREE.MathUtils.smoothstep(BIO_Z-eye.z,33,38):0;
      const gateLight=tunnel?THREE.MathUtils.smoothstep(BIO_Z-eye.z,48,51):0;
      const base=area===CORE?.61:area===PSY?.64:area===ROOF?.43:area===BIO?(tunnel?.005+gallery*.105+gateLight*.1:.39):.73-lower*.47;
      const fill=ENVIRONMENT_LIGHT*base*(.13+.87*power(eye.x,eye.z));
      const fog=this.scene.fog as THREE.FogExp2;
      fog.color.setHex(area===CORE?0x29120f:area===ROOF?0x142339:tunnel?0x010203:area===PSY?0x241d15:0x172324).multiplyScalar(ENVIRONMENT_LIGHT);
      fog.density=tunnel?.096-.025*gallery:area===BIO?.036:.017;
      for(const light of this.hallLights)light.intensity=THREE.MathUtils.damp(light.intensity,light.userData.strength*fill,9,dt);
      const lab=eye.x<LAB.top;
      this.emergency.color.setHex(alarm?0xff270d:lab?0x73efed:lower>.5?0xff9940:0xc2d0c2);
      if(area){
        this.emergency.color.setHex(alarm?0xff3412:area===CORE?0xff754c:area===PSY?0xffb568:gallery?0x9ddae6:area===BIO?0x83ffc1:0xaacaff);
        this.emergency.position.set(eye.x,eye.y+1.52,eye.z-1.2);
      }
      else if(alarm)this.emergency.position.set(eye.x,eye.y+1.33,eye.z);
      else if(lab){
        const x=Math.max(LAB.chamber,eye.x-1);
        this.emergency.position.set(x,floorY(x)+3,LAB.z);
      }
      else if(lower>.5)this.emergency.position.set(-24,-1.32,-24);
      else this.emergency.position.set(-5.3,2.8,-26);
      if(this.duelCamera)this.emergency.position.copy(eye);
      this.emergency.intensity=ENVIRONMENT_LIGHT*(this.duelCamera?29:area?(tunnel?gallery*3+gateLight*6:area===PSY?17:11):alarm?(options.flicker?19+8*Math.sin(4*this.time):18):lab?24:lower>.5?15:9)*power(this.emergency.position.x,this.emergency.position.z);
    }
    this.flickerLights.forEach((lamp, lampIndex) => {
      const base = Number(lamp.userData.baseIntensity ?? 9);
      const flicker=.94+.035*Math.sin(this.time*6.7+lampIndex*2.3);
      if(this.time>(lamp.userData.next ?? 0)){
        lamp.userData.next=this.time+4+Math.random()*18;
        lamp.userData.out=this.time+.24+Math.random()*.2;
      }
      const left=lamp.userData.out-this.time;
      const sag=.72*pulse(left,.13,.19,.32)+.39*pulse(left,0,.07,.13);
      lamp.color.setHex(alarm?0xff4031:0xdde5dc);
      lamp.intensity=power(lamp.position.x,lamp.position.z)*(alarm && options.flicker?1.36+.64*Math.sin(this.time*4):1)*base*(this.titleMode ? .24 : ENVIRONMENT_LIGHT)*(options.flicker ? flicker*(1-sag) : 1);
    });
    // La luz de cielo respira con las nubes, sin parpadeos de fluorescente.
    this.skylightLights.forEach((light, lightIndex) => {
      const base = Number(light.userData.baseIntensity ?? 24);
      light.intensity = (this.titleMode ? 1 : ENVIRONMENT_LIGHT) * base * power(light.position.x,light.position.z) * (0.93 + Math.sin(this.time * 0.55 + lightIndex * 1.9) * 0.07);
    });
    const dustPositions = this.dust.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let index = 0; index < dustPositions.count; index += 1) {
      const next = dustPositions.getY(index)+dt*(.017+.004*(index%6));
      dustPositions.setX(index,dustPositions.getX(index)+dt*.038*Math.sin(this.time*.89+index*7));
      dustPositions.setY(index, next > 3.8 ? 0.2 : next);
    }
    dustPositions.needsUpdate = true;
  }

  render(): void {
    if (this.scaring) {
      const t = (SCARE_MS + performance.now() - this.fearUntil)/1000;
      const cam = this.closeup;
      cam.aspect = this.camera.aspect;
      cam.updateProjectionMatrix();
      const shake=this.steady?0:Math.exp(-t*3.8);
      const rush=this.steady?1:ease(t,0,.225);
      const distance=.41/Math.min(1,cam.aspect*1.38)+.84*(1-rush)-(this.steady?0:.046*pulse(t,.17,.24,.43));
      cam.position.set(.019*shake*Math.sin(48*t),1.89+.015*shake*Math.cos(61*t),-.61-distance);
      cam.rotation.set(0,Math.PI,.046*shake*Math.sin(38*t));
      if(!this.steady && this.variant===1) {
        cam.position.x+=.31*Math.exp(-t*6)*Math.cos(t*12);
        cam.rotation.z+=.42*Math.exp(-t*2);
      }else if(!this.steady && this.variant===2){
        cam.position.y-=.73*Math.exp(-t*9);
        cam.position.z-=.67*Math.exp(-Math.max(0,t-.34)*14);
        cam.rotation.z-=.24*Math.sin(t*7);
      }
      this.attacker.lunge(t,this.variant,this.steady);
      this.renderer.render(this.scareScene,cam);
      return;
    }
    this.occlusion.update(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }
}
