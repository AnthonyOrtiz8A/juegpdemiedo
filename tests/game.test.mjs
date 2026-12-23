import { GATE_HITS, GATE_HIT_MS, GLASS_MS } from "../shared/intro.ts";
import { duelView } from "../frontend/src/duelScene.ts";
import { Duel } from "../backend/src/duel.ts";
import { beatTime, DUEL_MS, DECIDE_MS } from "../shared/duel.ts";
import { Box3, Object3D, Vector3 } from "three";
import { Gait, Slide, pulse } from "../frontend/src/animation.ts";
import { ActionMotion, impact } from "../frontend/src/actionMotion.ts";
import { HospitalOcclusion } from "../frontend/src/occlusion.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { io } from "socket.io-client";
import {Shift,jamPhase,JAM_DURATION} from "../backend/src/shift.ts";
import { PASSAGES, CARTS, LAB_GATE, LAB, TIPPABLE, generatorKey, DRAWERS, SERVICE_STAIRS, rollLoot, LOCKS, SECURITY_CAMERAS, RESPAWN_POINTS, PANEL, SCARE_MS, wardAt, emptyParts, installParts, powered, collisionLayout, DOORS, STAIRS, floorY, RISE, findVault, hasLineOfSight, resolveMove, SPAWN_POINTS, MONSTER_SPAWN, PICKUP_SPAWNS, EXIT_POINT } from "../shared/map.ts";
import { ownedItems, itemAction } from "../frontend/src/inventory.ts";
import { PracticeHunter } from "../backend/src/practice.ts";

test("Los pasos siguen la dirección real incluso al retroceder y desplazarse de lado",()=>{
  const walk=(fps,dx,dz,yaw=0)=>{
    const gait=new Gait();
    for(let i=0;i<fps;i++) gait.advance(dx/fps,dz/fps,yaw,1/fps,1.15);
    return gait;
  };
  const front=walk(30,0,-3);
  assert.ok(front.forward>.99);
  assert.ok(walk(90,0,3).forward<-.99);
  assert.ok(walk(60,3,0).side>.99);
  assert.ok(walk(60,-3,0,Math.PI/2).forward>.99);
  assert.ok(Math.abs(front.phase-walk(120,0,-3).phase)<1e-6);
  assert.ok(walk(60,0,0).phase===0);
});

test("Puertas, carros y gestos mantienen su duración a diferentes FPS",()=>{
  const slide=fps=>{
    const s=new Slide(.39);
    for(let i=0;i<fps/10;i++)s.advance(1.175,1/fps,29);
    return s;
  };
  const s=slide(30);
  assert.ok(Math.abs(s.value-slide(120).value)<1e-6);
  for(let i=0;i<120;i++) {
    s.advance(.39,1/60,29);
    assert.ok(s.value>=.39 && s.value<=1.175);
  }
  assert.equal(s.value,.39);
  assert.equal(pulse(.24,0,.24,.5),1);
  assert.equal(pulse(2,0,.24,.5),0);
});

test("El empuje y el derribo avanzan entre paquetes sin retroceder",()=>{
  for(const [kind,duration] of [["push",1250],["breach",1650],["breach",480]]){
    const clock=new ActionMotion();
    const packet=ms=>({id:"a",activity:{kind,target:"w-c1-l",progress:ms/duration,duration}});
    const initial=packet(0);
    clock.sync([initial],false,0);
    let last=0, sample=0;
    for(let time=10;time<duration;time+=10){
      const delay=[0,30,10,0,40][(sample/50)%5];
      if (time>=sample+50+delay) {
        sample+=50;
        clock.sync([packet(sample)],false,time);
      }
      clock.advance(time);
      const value=clock.get("a").progress;
      assert.ok(value>last && value-last<16/duration);
      assert.ok(Math.abs(value*duration-time)<45);
      last=value;
    }
    assert.equal(initial.activity.progress,0);
    clock.sync([{id:"a",activity:null}],false,duration);
    assert.equal(clock.get("a"),null);
  }
});

test("La animación respeta la pausa, el corte de red y el golpe de Furia",()=>{
  const clock=new ActionMotion();
  const activity={kind:"breach",duration:480,target:"w-c1-l",progress:.5};
  const actor={id:"monster",activity};
  clock.sync([actor],true,0);
  clock.advance(1000);
  assert.equal(impact(clock.get(actor.id)),1);
  assert.ok(impact({...activity,duration:1650})<.001);
  clock.sync([actor],false,1000);
  clock.advance(1048);
  assert.equal(clock.get(actor.id).progress,.6);
  clock.advance(3000);
  assert.ok(clock.get(actor.id).progress<1);
  clock.sync([],false,4000);
  assert.equal(clock.get(actor.id),null);
});

test("La oclusión respeta huecos, puertas, esquinas y cambios de cámara",()=>{
  const visibility=new HospitalOcclusion();
  const prop=new Object3D(), partial=new Object3D(), above=new Object3D();
  visibility.track(prop,new Box3(new Vector3(-6,.1,1.7),new Vector3(-5,1.8,2.3)));
  visibility.track(partial,new Box3(new Vector3(-6,.1,3),new Vector3(-5,1.8,6)));
  visibility.track(above,new Box3(new Vector3(-6,6,1.7),new Vector3(-5,9,2.3)));
  const eye=new Vector3(0,1.6,2);
  visibility.update(eye);
  assert.ok(prop.visible && partial.visible);
  visibility.setClosed("w-c1-l",true);
  visibility.update(eye);
  assert.ok(!prop.visible && !partial.visible);
  assert.ok(above.visible);
  visibility.update(new Vector3(-4,1.6,2));
  assert.ok(prop.visible);
  visibility.setClosed("w-c1-l",false);
  visibility.update(eye);
  assert.ok(prop.visible);
  visibility.update(new Vector3(0,1.6,7));
  assert.equal(prop.visible,false);
});

test("Cirugía y escaleras conservan sus líneas de visión",()=>{
  const visibility=new HospitalOcclusion();
  const room=new Object3D(), stairs=new Object3D();
  visibility.track(room,new Box3(new Vector3(31,4.4,-11.2),new Vector3(32,6,-10.8)));
  visibility.track(stairs,new Box3(new Vector3(23,4.4,-11.2),new Vector3(24,6,-10.8)));
  const eye=new Vector3(25,5.85,-11);
  visibility.update(eye);
  assert.ok(room.visible);
  visibility.setClosed("or-1",true);
  visibility.update(eye);
  assert.equal(room.visible,false);
  visibility.update(new Vector3(16,2.3,-11));
  assert.ok(stairs.visible);
  visibility.update(new Vector3(10,1.65,-21));
  assert.equal(stairs.visible,false);
});

test("El servidor responde al ping antes de entrar a la sala", {timeout:4000}, async t=>{
  const client=io("http://localhost:3001",{forceNew:true,reconnection:false});
  t.after(()=>client.disconnect());
  await once(client,"connect");
  await client.timeout(1800).emitWithAck("net:ping");
});

test("El laboratorio comunica con el sótano únicamente por la escalera",()=>{
  const layout=collisionLayout(DOORS.map(d=>d.id));
  assert.equal(floorY(LAB.top),-RISE);
  assert.equal(floorY((LAB.landing+LAB.top)/2),-1.5*RISE);
  assert.equal(floorY(LAB.chamber),-2*RISE);
  for(let x=LAB.chamber-1.75;x<=LAB.top+3;x+=.25)
    assert.deepEqual(resolveMove(x,LAB.z,false,layout),{x,z:LAB.z});
  assert.ok(!hasLineOfSight(LAB.top+1,LAB.z+3,LAB.chamber,LAB.z+3,undefined,layout));
  pathTo(PANEL,{x:LAB.chamber,z:LAB.z});
});

test("Se puede llegar a los objetos y la salida sin saltar", () => {
  const queue = [[0, 32]], seen = new Set();
  for (const [x,z] of queue) {
    for (const [a,b] of [[x+1,z], [x-1,z], [x,z+1], [x,z-1]]) {
      const key = a + "," + b;
      if (seen.has(key)) continue;
      seen.add(key);
      const p = resolveMove(a/4, b/4, false);
      if (p.x === a/4 && p.z === b/4) queue.push([a,b]);
    }
  }
  for (const p of [...SPAWN_POINTS, ...RESPAWN_POINTS, ...PICKUP_SPAWNS, MONSTER_SPAWN, EXIT_POINT]) {
    assert.ok(queue.some(([x,z]) => Math.hypot(x/4-p.x, z/4-p.z) < 0.2), JSON.stringify(p));
  }
});

test("Los pasos laterales dan salida a seis salas bloqueadas sin saltarse las tarjetas",()=>{
  assert.equal(PASSAGES.length,6);
  for(const {x,z,from,to} of PASSAGES){
    assert.equal(wardAt(x,z+1)?.id,from);
    assert.equal(wardAt(x,z-1)?.id,to);
    assert.ok(!LOCKS[from] && !LOCKS[to]);
    const blocked=CARTS.find(d=>d.id===from || d.id===to);
    const exit=DOORS.find(d=>d.id===(blocked.id===from?to:from));
    const layout=collisionLayout(DOORS.filter(d=>d!==exit).map(d=>d.id),[blocked.id]);
    assert.ok(hasLineOfSight(x,z+1,x,z-1,undefined,layout));
    for(let i=-4;i<=4;i++)assert.deepEqual(resolveMove(x,z+i/4,false,layout),{x,z:z+i/4});
    pathTo({x:blocked.x+2*Math.sign(blocked.x),z:blocked.z},{x:0,z:exit.z},layout);
  }
});

test("Cerrar todas las puertas aísla las habitaciones de las tres plantas", () => {
  const layout = collisionLayout(DOORS.map(d=>d.id));
  const queue = [[0,32]], seen = new Set();
  for(const [x,z] of queue) {
    assert.equal(wardAt(x/4,z/4),undefined, "Acceso sin puerta en "+x/4+","+z/4);
    for(const [a,b] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]) {
      const key = a+","+b;
      if(seen.has(key)) continue;
      seen.add(key);
      const point = resolveMove(a/4,b/4,false,layout);
      if(point.x===a/4 && point.z===b/4) queue.push([a,b]);
    }
  }
  for (const door of DOORS) {
    if(door.id.startsWith("down-")) continue;
    assert.ok(queue.some(([x,z])=>Math.hypot(x/4-door.x,z/4-door.z)<1),door.id);
    assert.equal(wardAt(door.x+Math.sign(door.x),door.z)?.id,door.id);
  }
  assert.ok(!queue.some(([x,z])=>Math.hypot(x/4-PANEL.x,z/4-PANEL.z)<1));
});

test("La linterna mantiene el bloqueo sin intervalos de inmunidad",()=>{
  const s=new Shift();
  assert.equal(s.illuminate(true,1000),true);
  assert.equal(s.illuminate(false,1050),false);
  assert.equal(s.botBlackoutAt,0);
  assert.equal(s.illuminate(true,3000),true);
  assert.equal(s.illuminate(true,9000),true);
  assert.equal(s.illuminate(false,9050),false);
  assert.equal(s.illuminate(true,9100),true);
  assert.equal(s.illuminate(false,11100),false);
});

test("El generador necesita los dos informes",()=>{
  const s=new Shift();
  assert.equal(s.startExit("",8000),false);
  for(let i=0;i<4;i++)s.search(i);
  assert.ok(s.notes.every(n=>n.length===2));
  assert.deepEqual(s.view(8500,true).notes,["",""]);
  assert.equal(s.startExit(generatorKey(s.notes,s.reverse),9000),true);
  s.resume(1000);
  assert.equal(s.view(34999,false).exitIn,1);
  assert.equal(s.view(35000,false).exitIn,0);
  for(const z of SERVICE_STAIRS)pathTo({x:-16,z},PANEL);
});

test("El tablero acepta aportes por separado después de abrir la tapa", () => {
  const panel=emptyParts(), a={lever:1,cable:0,switch:1}, b={lever:0,cable:1,switch:2};
  assert.equal(installParts(panel,b),null);
  assert.ok(installParts(panel,a));
  assert.equal(panel.lever,1);
  assert.ok(installParts(panel,b));
  assert.equal(powered(panel),false);
  assert.equal(installParts(panel,b),null);
  assert.ok(installParts(panel,a));
  assert.ok(powered(panel));
  assert.deepEqual(a,emptyParts());
  assert.deepEqual(b,emptyParts());
});

test("Saltar una camilla exige una caída libre, sin atravesar paredes", () => {
  const hit = findVault(-1.35, -3.3, 0);
  assert.equal(hit?.obstacle.id, "hall-3");
  assert.ok(hit.length > 3);
  assert.equal(findVault(-0.5, -5, Math.PI/2), null);
  assert.equal(hasLineOfSight(0, -5, -4, -5), false);
});

test("El equipo empieza junto a la tableta y las cámaras tienen vista libre", () => {
  const layout = collisionLayout(DOORS.map(d=>d.id));
  const tablets = PICKUP_SPAWNS.filter(p=>p.kind==="tablet");
  assert.equal(tablets.length,1);
  const [tablet]=tablets;
  assert.equal(wardAt(tablet.x,tablet.z)?.id,"w-c1-l");
  for (const p of SPAWN_POINTS) {
    assert.equal(wardAt(p.x,p.z)?.id,"w-c1-l");
    assert.deepEqual(resolveMove(p.x,p.z,false,layout),p);
    assert.ok(hasLineOfSight(p.x,p.z,tablet.x,tablet.z,undefined,layout));
    assert.ok(!hasLineOfSight(p.x,p.z,MONSTER_SPAWN.x,MONSTER_SPAWN.z,undefined,layout));
  }
  assert.deepEqual(SECURITY_CAMERAS.map(c=>c.label),["Control","Pasillo","Radiología","Morgue","Salida","Cirugía","Generador","Lab 02"]);
  assert.ok(SECURITY_CAMERAS.some(p=>floorY(p.x)===RISE));
  for(const {x,z,yaw,label} of SECURITY_CAMERAS) {
    assert.deepEqual(resolveMove(x,z,false,layout),{x,z},label);
    assert.ok(hasLineOfSight(x,z,x-4*Math.sin(yaw),z-4*Math.cos(yaw),undefined,layout),label);
  }
});

test("El celador sigue el pasillo y respeta los escondites", () => {
  const ai = new PracticeHunter();
  const hunter = { ...MONSTER_SPAWN, yaw: 0 };
  const player = { ...RESPAWN_POINTS[0], hidden: false };
  let caught = false;
  for (let t = 0; t < 40000 && !caught; t += 50) caught = ai.advance(hunter, player, t, 0.05);
  assert.ok(caught);
  player.hidden = true;
  assert.equal(ai.advance(hunter, player, 41000, 0.05), false);
});

test("La barra solo muestra objetos disponibles y adapta su acción", () => {
  const me = { hasTablet:false, flares:0, medkits:0, battery:100, injured:false };
  assert.deepEqual(ownedItems(me), ["flashlight"]);
  Object.assign(me, { hasTablet:true, flares:2, medkits:1 });
  assert.deepEqual(ownedItems(me), ["flashlight", "tablet", "flare", "medkit"]);
  const action = (id, light=true, friend=false) => itemAction(id, me, light, false, friend);
  assert.equal(action("flashlight").name, "Apagar");
  assert.equal(action("flashlight",false).name, "Encender");
  assert.equal(action("tablet").name, "Cámaras");
  assert.equal(action("flare").name, "Arrojar");
  assert.equal(action("medkit").enabled, false);
  assert.deepEqual(action("medkit",true,true), { name:"Dar", enabled:true });
  Object.assign(me, { flares:0, injured:true, battery:0 });
  assert.deepEqual(ownedItems(me), ["flashlight", "tablet", "medkit"]);
  assert.deepEqual(action("medkit"), { name:"Curarte", enabled:true });
  for (const id of ["flashlight","tablet","flare"]) assert.equal(action(id).enabled, false);
});

test("La cámara del forcejeo respeta las paredes y la altura del lugar del ataque",()=>{
  const layout=collisionLayout(DOORS.map(d=>d.id));
  for(const [x,z] of [[0,-11],[LAB.top-4,LAB.z],[LAB.chamber+3,LAB.z],[24,-20]]){
    const a={x,z},b={x,z:z+.8};
    const view=duelView(a,b,0,layout);
    assert.equal(view.y,floorY(x));
    assert.ok(view.cy>floorY(view.cx) && view.cy<floorY(view.cx)+4);
    for(const p of [view.human,view.monster]){
      assert.ok(hasLineOfSight(p.x,p.z,view.cx,view.cz,undefined,layout));
    }
  }
});

test("El forcejeo puntúa precisión, compensa latencia y admite un intento por pulso",()=>{
  const d=new Duel(0,"a","m");
  assert.equal(d.view("other",0),undefined);
  d.human.rtt=240;
  d.press("a",0,beatTime(0)+240);
  d.press("a",0,beatTime(0)+240);
  assert.equal(d.human.score,100);
  d.press("m",0,beatTime(0)+100);
  assert.ok(d.beast.score<100 && d.beast.score>0);
  d.press("m",1,beatTime(1)-320);
  d.press("m",1,beatTime(1));
  assert.equal(d.beast.hits[1],0);
  d.advance(DECIDE_MS);
  assert.equal(d.escaped,true);
  const bot=new Duel(0,"a","m");
  bot.advance(DECIDE_MS,"nightmare");
  assert.ok(bot.beast.score>0);
  assert.equal(bot.escaped,false);
});
async function waitFor(check,timeout=3000) {
  for (let i = 0; i < timeout/30; i++) {
    if (check()) return;
    await delay(30);
  }
  assert.fail(check.toString());
}

test("El apagón alterna durante cinco segundos antes del corte continuo",()=>{
  const phase=ms=>jamPhase(JAM_DURATION-ms);
  assert.deepEqual(Array.from({length:11},(_,i)=>phase(i*455)),Array.from({length:11},(_,i)=>i%2?"dark":"lit"));
  assert.equal(phase(4999),"lit");
  assert.equal(phase(5000),"off");
  assert.equal(phase(8499),"off");
  assert.equal(phase(8500),"normal");
});

test("Una sala admite más de seis personas y solo el anfitrión elige al monstruo", async t => {
  const clients = Array.from({length:10}, () => io("http://localhost:3001", {forceNew:true, reconnection:false}));
  t.after(() => clients.forEach(c => c.disconnect()));
  await Promise.all(clients.map(c => once(c,"connect")));
  const [host,...others] = clients;
  let room;
  host.on("room:update", data => { room=data; });
  const {code} = await host.timeout(2000).emitWithAck("room:create", {name:"Anfitrión"});
  for (const c of others) assert.ok((await c.timeout(2000).emitWithAck("room:join", {code})).ok);
  const start = (client,monsterId) => client.timeout(2000).emitWithAck("game:start", {level:"normal",intro:true,monsterId});
  const chosen = clients[8].id;
  assert.equal((await start(clients[1],chosen)).ok,false);
  assert.equal((await start(host,"inexistente")).ok,false);
  assert.ok((await start(host,chosen)).ok);
  await waitFor(()=>room?.phase==="playing");
  assert.equal(room.players.length,10);
  assert.deepEqual(room.players.filter(p=>p.role==="monster").map(p=>p.id),[chosen]);
});

test("Tres jugadores comparten botiquín, ruido, linterna y ataque", { timeout: 48000 }, async t => {
  const clients = Array.from({ length: 3 }, () => io("http://localhost:3001", { forceNew: true, reconnection: false }));
  t.after(() => clients.forEach(c => c.disconnect()));
  await Promise.all(clients.map(c => once(c, "connect")));
  const [host, ...others] = clients;
  let room;
  host.on("room:update", data => { room = data; });
  const { code } = await host.timeout(2000).emitWithAck("room:create", { name: "A" });
  for (const c of others) assert.ok((await c.timeout(2000).emitWithAck("room:join", { code })).ok);
  assert.ok((await host.timeout(2000).emitWithAck("game:start")).ok);
  await waitFor(() => room?.phase === "playing");
  const me = c => room.players.find(p => p.id === c.id);
  const monster = clients.find(c => me(c).role === "monster");
  const [a,b] = clients.filter(c => me(c).role === "survivor");
  let heard = false;
  monster.on("sound:cue", () => { heard = true; });
  const state = (c,x,z,flashlight=false) => c.emit("player:state", { x,z, yaw:0, pitch:0, flashlight, sprint:!flashlight });
  async function move(c,x,z) {
    const from = me(c);
    const steps = Math.ceil(Math.hypot(x-from.x,z-from.z)/0.3);
    for (let i=1;i<=steps;i++) {
      state(c, from.x+(x-from.x)*i/steps, from.z+(z-from.z)*i/steps);
      await delay(60);
    }
    await waitFor(() => Math.hypot(me(c).x-x,me(c).z-z) < 0.05);
  }
  assert.ok(room.players.every(p=>!p.hasTablet));
  assert.ok((await a.timeout(2000).emitWithAck("action:collect","tablet-a")).ok);
  await waitFor(()=>me(a).hasTablet && me(b).hasTablet);
  assert.equal(me(monster).hasTablet,false);
  assert.ok(!room.pickups.some(p=>p.kind==="tablet"));
  assert.equal((await b.timeout(2000).emitWithAck("action:collect","tablet-a")).ok,false);
  const before = me(b).battery;
  const signals=[];
  monster.on("team:signal",s=>signals.push(s));
  host.emit("practice:pause",true);
  const teammateSignal=once(b,"team:signal");
  a.emit("team:signal");
  const [mark]=await teammateSignal;
  assert.equal(mark.kind,"meet");
  assert.equal(mark.from,a.id);
  assert.equal(mark.x,me(a).x);
  assert.equal(room.paused,false);
  assert.equal(signals.length,0);
  b.emit("player:state",{x:me(b).x,z:me(b).z,yaw:0,tablet:true,flashlight:true});
  await waitFor(()=>me(b).battery<before && !me(b).flashlight);
  // Mismo intervalo de simulación para ambos, sin depender del tiempo de red.
  const lightStart = me(a).battery, cameraStart = me(b).battery;
  await waitFor(()=>me(b).battery < cameraStart - .15);
  const lightCost = lightStart - me(a).battery;
  const cameraCost = cameraStart - me(b).battery;
  assert.ok(Math.abs(lightCost / cameraCost - .65 / .75) < .001);
  await Promise.all([move(a,-3.6,2),move(b,-3.6,2)]);
  assert.ok((await a.timeout(2000).emitWithAck("action:door","w-c1-l")).ok);
  await Promise.all([move(a,0,2),move(b,0,2)]);
  await navigate(monster,()=>room,{x:0,z:-16});
  await Promise.all([move(a,0,-13.5),move(b,0,-12)]);
  assert.ok(heard);
  assert.ok((await a.timeout(2000).emitWithAck("action:collect", "kit-c")).ok);
  await waitFor(() => me(a).medkits === 1);
  a.emit("action:give", { targetId:b.id });
  await waitFor(() => me(b).medkits === 1 && me(a).medkits === 0);
  await move(monster,0,-15);
  state(a,0,-13.5,true);
  await waitFor(() => room.monsterStunned);
  const attack = () => monster.timeout(2000).emitWithAck("monster:scare", { targetId:a.id });
  assert.equal((await attack()).ok,false);
  await delay(2200);
  assert.equal(room.monsterStunned,true);
  assert.equal((await monster.timeout(2000).emitWithAck("monster:dash")).ok,false);
  const jam=()=>monster.timeout(2000).emitWithAck("monster:jam");
  assert.ok((await jam()).ok);
  await waitFor(()=>room.flashlightJammed && !room.monsterStunned);
  assert.ok(room.monsterJamReadyIn>25000);
  assert.equal((await jam()).ok,false);
  assert.ok(room.flashlightDisabled && room.shift.blackout);
  state(monster,0,-14.9);
  await waitFor(()=>Math.abs(me(monster).z+14.9)<.01);
  await waitFor(()=>room.monsterStunned);
  assert.ok(!room.flashlightDisabled && !room.shift.blackout);
  state(monster,0,-14.7);
  await delay(140);
  assert.ok(Math.abs(me(monster).z+14.9)<.01);
  await waitFor(()=>!room.monsterStunned);
  assert.ok(room.flashlightDisabled && room.flashlightFlicker);
  await waitFor(()=>room.flashlightJammed && !room.flashlightFlicker,5500);
  assert.ok(room.flashlightDisabled && !room.monsterStunned);
  assert.ok((await monster.timeout(2000).emitWithAck("monster:dash")).ok);
  await waitFor(()=>room.monsterDashReadyIn>15000);
  await waitFor(()=>!room.flashlightJammed && room.monsterStunned,4500);
  assert.equal((await jam()).ok,false);
  state(a,0,-13.5,false);
  await waitFor(()=>!room.monsterStunned);
  const snap = once(a,"player:snap");
  const start = Date.now();
  assert.ok((await attack()).ok);
  await waitFor(() => me(a).lives === 2 && me(a).respawning,1000);
  assert.equal(room.grapple,undefined);
  const [spawn] = await snap;
  assert.equal(spawn.lives,2);
  assert.ok(Date.now()-start>=SCARE_MS-50);
  await waitFor(() => !me(a).respawning && me(a).safe);
});

test("Ambas escaleras se pueden recorrer en los dos sentidos", () => {
  for (const z of STAIRS) {
    for (const dir of [-1,1]) {
      let x = dir===1 ? 0 : 25;
      for (let i=0;i<100;i++) {
        const next = resolveMove(x+dir*.25,z,false,collisionLayout(DOORS.map(d=>d.id)));
        assert.equal(next.x,x+dir*.25);
        assert.equal(next.z,z);
        assert.ok(Math.abs(floorY(next.x)-floorY(x)) < .14);
        x = next.x;
      }
      assert.equal(floorY(x),dir===1?RISE:0);
    }
  }
});

test("Cada puerta bloquea el paso y la visión solo mientras está cerrada", () => {
  const layout = collisionLayout(DOORS.map(d=>d.id));
  for (const {x,z,id} of DOORS) {
    assert.equal(hasLineOfSight(x-.7,z,x+.7,z,undefined,layout),false,id);
    assert.equal(hasLineOfSight(x-.7,z,x+.7,z),true,id);
    assert.notEqual(resolveMove(x,z,false,layout).x,x,id);
    for (let i=-4;i<=4;i++) {
      assert.deepEqual(resolveMove(x+i*.2,z,false),{x:x+i*.2,z},id);
    }
  }
});

test("Puerta sincronizada, umbral ocupado y lanzamiento de bengala", {timeout:15000}, async t=>{
  const clients = [0,1].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [host,guest]=clients;
  const states=new Map();
  for (const c of clients) c.on("room:update",data=>states.set(c,data));
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  const {code}=await ack(host,"room:create",{name:"Prueba"});
  await ack(guest,"room:join",{code});
  await ack(host,"game:start");
  await waitFor(()=>clients.every(c=>states.get(c)?.phase==="playing"));
  const player=c=>states.get(c).players.find(p=>p.id===c.id);
  const a=clients.find(c=>player(c).role==="survivor");
  const move=async(x,z)=>{
    const start = player(a);
    const steps = Math.ceil(Math.hypot(x-start.x,z-start.z)/.28);
    for(let i=1;i<=steps;i++){
      a.emit("player:state",{x:start.x+(x-start.x)*i/steps,z:start.z+(z-start.z)*i/steps,yaw:0,flashlight:false});
      await delay(55);
    }
    await waitFor(()=>Math.hypot(player(a).x-x,player(a).z-z)<.04);
  };
  const sounds=[];
  a.on("world:sound",event=>sounds.push(event.kind));
  const id="w-c2-r";
  assert.equal((await ack(a,"action:door",id)).ok,false);
  await move(-3.6,2);
  assert.ok((await ack(a,"action:door","w-c1-l")).ok);
  await move(0,2);
  await move(0,-3.5);
  assert.ok((await ack(a,"action:collect","flare-a")).ok);
  const flare=once(guest,"flare:used");
  a.emit("action:flare");
  const [event]=await flare;
  assert.ok(event.z<event.fromZ);
  await waitFor(()=>states.get(a).flareReadyIn>0 && player(a).flares===0);
  await move(1,-3.5);
  assert.ok((await ack(a,"action:door",id)).ok);
  await waitFor(()=>clients.every(c=>!states.get(c).closed.includes(id)));
  await move(2.2,-3.5);
  await delay(480);
  assert.equal((await ack(a,"action:door",id)).ok,false);
  await move(3.1,-3.5);
  assert.ok((await ack(a,"action:door",id)).ok);
  await waitFor(()=>clients.every(c=>states.get(c).closed.includes(id)));
  assert.deepEqual(sounds,["door","door","shut"],"Una puerta bloqueada o fuera de alcance debe permanecer en silencio");
});

// Calcula una ruta con las colisiones reales. Las puertas se abren al aproximarse.
function pathTo(from,goal,free=collisionLayout([])) {
  const nodes=[{x:Math.round(from.x*2)/2,z:Math.round(from.z*2)/2,prev:null}];
  const seen=new Set();
  for (let node of nodes){
    if(Math.hypot(node.x-goal.x,node.z-goal.z)<.54){
      const path=[];
      for(;node;node=node.prev)path.push(node);
      return path.reverse();
    }
    for(const [dx,dz] of [[0,.5],[0,-.5],[.5,0],[-.5,0]]){
      const x=node.x+dx,z=node.z+dz,key=x+","+z;
      if(seen.has(key))continue;
      seen.add(key);
      const pos=resolveMove(x,z,false,free);
      if(pos.x===x && pos.z===z)nodes.push({x,z,prev:node});
    }
  }
  assert.fail(JSON.stringify(goal));
}
async function navigate(c,room,goal){
  const me=()=>room().players.find(p=>p.id===c.id);
  const path=pathTo(me(),goal);
  let passedStand=false;
  for(const {x,z} of path){
    if(me().role==='monster' && room().shift.tipped.some(i=>Math.hypot(x-TIPPABLE[i].x,z-TIPPABLE[i].z)<2.3))passedStand=true;
    if(passedStand && !room().shift.slowed && room().shift.tipped.every(i=>Math.hypot(x-TIPPABLE[i].x,z-TIPPABLE[i].z)>2.8))passedStand=false;
    if(passedStand)await delay(210);
    for(const door of DOORS){
      if(Math.abs(x-door.x)>.48 || Math.abs(z-door.z)>.5 || !room().closed.includes(door.id))continue;
      const r=await c.timeout(2000).emitWithAck("action:door",door.id);
      assert.ok(r.ok,door.id+" "+r.message);
      await waitFor(()=>!room().closed.includes(door.id));
    }
    c.emit("player:state",{x,z,yaw:0,flashlight:false});
    await delay(4);
  }
  const end=path.at(-1);
  await waitFor(()=>Math.hypot(me().x-end.x,me().z-end.z)<.08);
}
test("La tableta funciona bajo la cama sin delatar al jugador y hay avisos de pasos cercanos", {timeout:14000}, async t=>{
  const clients=[0,1].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [host,guest]=clients;
  const rooms=new Map();
  for(const c of clients)c.on("room:update",r=>rooms.set(c,r));
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  const {code}=await ack(host,"room:create",{name:"Control"});
  await ack(guest,"room:join",{code});
  await ack(host,"game:start");
  await waitFor(()=>clients.every(c=>rooms.get(c)?.phase==="playing"));
  const self=c=>rooms.get(c).players.find(p=>p.id===c.id);
  const survivor=clients.find(c=>self(c).role==="survivor");
  const hunter=clients.find(c=>c!==survivor);
  const me=()=>self(survivor);
  assert.ok((await ack(survivor,"action:collect","tablet-a")).ok);
  await navigate(survivor,()=>rooms.get(survivor),{x:-10,z:3.5});
  assert.ok((await ack(survivor,"action:hide","bed-a")).ok);
  await waitFor(()=>me().hidden);
  const {x,z,battery}=me();
  const tablet=on=>survivor.emit("player:state",{x:0,z:0,tablet:on,flashlight:true});
  tablet(true);
  await waitFor(()=>me().battery<battery-.2);
  assert.deepEqual([me().x,me().z,me().flashlight,me().hideKind],[x,z,false,"bed"]);
  tablet(false);
  await delay(150);
  const left=me().battery;
  const noises=[],steps=[];
  hunter.on("sound:cue",s=>noises.push(s.kind));
  survivor.on("sound:creak",s=>{if(s.distance<4)steps.push(Date.now())});
  await navigate(hunter,()=>rooms.get(hunter),{x:-10,z:3.5});
  await waitFor(()=>steps.length>=1);
  await waitFor(()=>steps.length>=2);
  assert.ok(steps[1]-steps[0]<1200);
  assert.ok((await ack(hunter,"action:shift",{kind:"silent",target:""})).ok);
  const count=steps.length;
  await delay(1300);
  assert.equal(steps.length,count);
  assert.ok(!noises.includes("breath"));
  assert.equal(me().battery,left);
  assert.equal(rooms.get(hunter).players.find(p=>p.id===survivor.id).x,null);
  const searched=once(survivor,"hiding:searched");
  // El resultado indica si lo descubrió. La revisión ocurre en ambos casos.
  await ack(hunter,"action:hide","bed-a");
  assert.equal((await searched)[0].kind,"bed");
});

test("Las piezas cambian de ubicación y ninguna tarjeta está bajo llave",()=>{
  const layouts=new Set();
  for(let i=0;i<40;i++){
    const loot=rollLoot();
    assert.equal(new Set(loot.map(p=>p.x+","+p.z)).size,loot.length);
    layouts.add(loot.find(p=>p.kind==="lever").x);
    for(const card of loot.filter(p=>["blue","amber"].includes(p.kind))){
      assert.equal(LOCKS[wardAt(card.x,card.z)?.id],undefined);
    }
  }
  assert.ok(layouts.size>1);
  for(const point of PICKUP_SPAWNS) pathTo(SPAWN_POINTS[0],point);
});

test("Conservar piezas al reaparecer, heredarlas al quedar fuera y reparar la salida", {timeout:90000}, async t=>{
  const clients = [0,1,2].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [host,...guests]=clients;
  let room;
  host.on("room:update", r=>{room=r;});
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  const {code}=await ack(host,"room:create",{name:"Prueba"});
  for (const guest of guests) await ack(guest,"room:join",{code});
  await ack(host,"game:start");
  await waitFor(()=>room?.phase==="playing");
  const me=c=>room.players.find(p=>p.id===c.id);
  const [a,b]=clients.filter(c=>me(c).role==="survivor");
  const hunter=clients.find(c=>me(c).role==="monster");
  host.removeAllListeners("room:update");
  b.on("room:update",r=>room=r);
  async function walk(c,x,z) {
    const p=me(c);
    const count=Math.ceil(Math.hypot(p.x-x,p.z-z)/.5);
    for(let i=1;i<=count;i++) {
      c.emit("player:state",{x:p.x+(x-p.x)*i/count,z:p.z+(z-p.z)*i/count,yaw:0,flashlight:false});
      await delay(20);
    }
    await waitFor(()=>Math.hypot(me(c).x-x,me(c).z-z)<.08);
  }
  const door=async(c,id)=>assert.ok((await ack(c,"action:door",id)).ok,id);
  const take=async(c,id)=>assert.ok((await ack(c,"action:collect",id)).ok,id);
  assert.equal((await ack(a,"action:repair")).ok,false);
  await Promise.all([walk(a,-3.6,2),walk(b,-3.6,2)]);
  await door(a,"w-c1-l");
  await Promise.all([walk(a,0,2),walk(b,0,2)]);
  assert.equal((await ack(hunter,"monster:rage")).ok,false);
  const grab=async(c,id)=>{
    const item=room.pickups.find(p=>p.id===id);
    await navigate(c,()=>room,item);
    await take(c,id);
    await waitFor(()=>!room.pickups.some(p=>p.id===id));
  };
  await grab(a,"lever");
  await navigate(a,()=>room,{x:0,z:7.65});
  await walk(b,0,7);
  await navigate(hunter,()=>room,{x:0,z:7.65});
  let duel;
  a.on("room:update",r=>duel=r.duel);
  async function loseLives(){
    for(let lives=2;lives>=0;lives--){
      assert.ok((await ack(hunter,"monster:scare",{targetId:a.id})).ok);
      if(lives===0){
        await waitFor(()=>duel && room.grapple===a.id);
        assert.equal(me(a).lives,1);
        assert.equal((await ack(hunter,"monster:scare",{targetId:a.id})).ok,false);
        const before=me(a).z;
        a.emit("player:state",{x:me(a).x,z:before+.25,yaw:0});
        await delay(beatTime(0)-duel.elapsed);
        a.emit("duel:press",duel.id,0);
        await waitFor(()=>duel?.mine>0);
        assert.equal(me(a).z,before);
        await waitFor(()=>!duel && me(a).safe,DUEL_MS);
        assert.ok(room.monsterStunned && room.pushed);
        assert.equal(me(a).lives,1);
        await waitFor(()=>!room.monsterStunned);
        await walk(hunter,0,me(a).z);
        await waitFor(()=>!room.monsterScareReadyIn && !me(a).safe,4500);
        assert.ok((await ack(hunter,"monster:scare",{targetId:a.id})).ok);
        await waitFor(()=>duel);
      }
      await waitFor(()=>me(a).lives===lives,lives?1000:DUEL_MS+1000);
      assert.equal(room.grapple,undefined);
      if (!lives) break;
      await waitFor(()=>!me(a).respawning);
      assert.equal(me(a).parts.lever,1);
      await walk(hunter,0,me(a).z);
      await waitFor(()=>!me(a).safe);
    }
    assert.equal(me(a).parts.lever,0);
    assert.equal(me(b).parts.lever,1);
  }
  async function collect(){
    for(const id of ["access-a","switch-a","cable","access-b","switch-b","switch-c"]) await grab(b,id);
    for(const [i,d] of DRAWERS.slice(0,4).entries()){
      if(room.shift.notes[i>>1])continue;
      await navigate(b,()=>room,{x:d.x,z:d.z+([0,3].includes(i)?-1:1)});
      assert.ok((await ack(b,"action:shift",{kind:"search",target:d.id})).ok);
      await waitFor(()=>room.shift.searched.includes(d.id));
      assert.ok(!(await ack(b,"action:shift",{kind:"search",target:d.id})).ok);
    }
    await navigate(b,()=>room,PANEL);
  }
  await Promise.all([loseLives(),collect()]);
  assert.deepEqual(me(b).parts,{lever:1,cable:1,switch:3});
  assert.ok((await ack(b,"action:repair")).ok);
  await waitFor(()=>room.panel.lever===1);
  assert.equal(powered(room.panel),false);
  assert.ok((await ack(b,"action:repair")).ok);
  await waitFor(()=>powered(room.panel));
  assert.equal(room.phase,"playing");
  assert.ok(!(await ack(hunter,"monster:rage")).ok);
  assert.ok(!(await ack(b,"action:shift",{kind:"generator",target:"0000"})).ok);
  await delay(920);
  assert.ok((await ack(b,"action:shift",{kind:"generator",target:generatorKey(room.shift.notes,room.shift.reverse)})).ok);
  await waitFor(()=>room.shift.exitIn>24000);
  assert.ok((await ack(hunter,"monster:rage")).ok);
  await waitFor(()=>room.rageIn>0);
  assert.equal((await ack(hunter,"monster:rage")).ok,false);
  // El servidor termina la partida en cuanto se cruza el radio de la salida.
  const result=once(b,"game:end");
  await navigate(b,()=>room,EXIT_POINT);
  assert.equal(room.phase,"playing");
  await delay(room.shift.exitIn);
  await waitFor(()=>room.phase==="won");
  const [{report}]=await result;
  assert.equal(report.scares,3);
  assert.equal(report.collected,7);
  assert.ok(report.seconds>0);
  b.emit("room:lobby");
  await waitFor(()=>room.phase==="lobby");
  assert.ok(room.players.every(p=>!p.caught && p.lives===3));
});

test("Práctica conserva la dificultad y detiene al celador y la batería en pausa", {timeout:9000},async t=>{
  const client=io("http://localhost:3001",{forceNew:true,reconnection:false});
  t.after(()=>client.disconnect());
  await once(client,"connect");
  let room;
  client.on("room:update",r=>{room=r;});
  const ack=(event,...args)=>client.timeout(2000).emitWithAck(event,...args);
  await ack("room:create",{name:"Luz"});
  await ack("game:start","nightmare");
  await waitFor(()=>room?.practice==="nightmare");
  client.emit("practice:pause",true);
  await waitFor(()=>room.paused);
  const paused=room.players;
  await delay(400);
  client.emit("profile:set",1);
  await waitFor(()=>room.players.find(p=>p.id===client.id)?.look===1);
  const positions=players=>players.map(p=>[p.x,p.z,p.battery]);
  assert.deepEqual(positions(room.players),positions(paused));
  assert.equal((await ack("action:collect","tablet-a")).ok,false);
  client.emit("practice:pause",false);
  await waitFor(()=>!room.paused && room.players.find(p=>p.id===client.id).battery<paused.find(p=>p.id===client.id).battery);
  assert.equal((await ack("action:collect","tablet-a")).ok,true);
});

test("Recuperar la sesión conserva el jugador, el aspecto y la tableta", {timeout:12000}, async t=>{
  const client=io("http://localhost:3001",{forceNew:true,reconnectionDelay:250});
  t.after(()=>client.disconnect());
  await once(client,"connect");
  let room;
  client.on("room:update",r=>{room=r;});
  const id=client.id;
  const ack=(event,...args)=>client.timeout(2000).emitWithAck(event,...args);
  const {code}=await ack("room:create",{name:"Ana"});
  client.emit("profile:set",3);
  await ack("game:start");
  await waitFor(()=>room?.phase==="playing");
  await ack("action:collect","tablet-a");
  await waitFor(()=>room.players.find(p=>p.id===id).hasTablet);
  const back=new Promise(resolve=>client.once("connect",resolve));
  room=undefined;
  client.io.engine.close();
  await back;
  assert.ok(client.recovered);
  assert.equal(client.id,id);
  await waitFor(()=>room?.phase==="playing");
  assert.equal(room.code,code);
  const survivor=room.players.find(p=>p.id===id);
  assert.ok(survivor.hasTablet);
  assert.equal(survivor.look,3);
});

test("Sabotaje, reparación, tarjetas y derribo de barricadas", {timeout:35000},async t=>{
  const clients=[0,1].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [host,guest]=clients;
  let room;
  host.on("room:update",r=>{room=r;});
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  const {code}=await ack(host,"room:create",{name:"Sala"});
  await ack(guest,"room:join",{code});
  await ack(host,"game:start");
  await waitFor(()=>room?.phase==="playing");
  const me=c=>room.players.find(p=>p.id===c.id);
  const a=clients.find(c=>me(c).role==="survivor"),hunter=clients.find(c=>c!==a);
  const go=(c,x,z)=>navigate(c,()=>room,{x,z});
  const sounds=[];
  host.on("world:sound",event=>sounds.push(event.kind));
  const work=(c,kind,target)=>ack(c,"action:work",{kind,target});
  const special=(c,kind,target="")=>ack(c,"action:shift",{kind,target});
  assert.equal((await special(hunter,"search","radio")).ok,false);
  assert.equal((await special(a,"search","radio")).ok,false);
  assert.equal((await special(a,"silent")).ok,false);
  assert.ok((await special(hunter,"silent")).ok);
  assert.equal((await special(hunter,"silent")).ok,false);
  const heard=[];
  hunter.on("voice:data",(pcm,meta)=>heard.push({bytes:pcm.length,...meta}));
  a.emit("voice:packet",Buffer.alloc(1600));
  await go(a,-4,3);
  assert.equal((await work(a,"pull","w-c1-l")).ok,false);
  assert.ok((await work(a,"push","w-c1-l")).ok);
  await waitFor(()=>room.blocked.includes("w-c1-l"));
  assert.equal((await work(hunter,"pull","w-c1-l")).ok,false);
  assert.ok((await work(a,"pull","w-c1-l")).ok);
  await waitFor(()=>!room.blocked.includes("w-c1-l"));
  assert.ok(room.closed.includes("w-c1-l"));
  await go(a,-3.5,3);
  assert.ok((await ack(a,"action:door","w-c1-l")).ok);
  await waitFor(()=>!room.closed.includes("w-c1-l"));
  assert.ok((await work(a,"push","w-c1-l")).ok);
  await waitFor(()=>me(a).activity?.kind==="push");
  assert.equal(me(a).activity.duration,1250);
  await waitFor(()=>room.blocked.includes("w-c1-l"));
  assert.equal((await ack(a,"action:door","w-c1-l")).ok,false);
  await go(hunter,0,-26);
  await go(hunter,-1,-26);
  await go(hunter,-1,2);
  assert.equal(heard.length,0);
  a.emit("voice:packet",Buffer.alloc(1600));
  await waitFor(()=>heard.length>0);
  assert.equal(heard[0].bytes,1600);
  assert.ok(heard[0].muffled && !heard[0].radio);
  assert.ok((await special(hunter,"decoy")).ok);
  await waitFor(()=>room.shift.scratches.includes("w-c1-l"));
  assert.ok((await ack(hunter,"action:door","w-c1-l")).ok);
  await waitFor(()=>me(hunter).activity?.kind==="breach");
  assert.equal(me(hunter).activity.duration,1650);
  await waitFor(()=>!room.closed.includes("w-c1-l"));
  assert.equal(room.blocked.length,0);
  await go(hunter,.5,9);
  assert.ok((await work(hunter,"camera","1")).ok);
  await waitFor(()=>room.broken.includes(1));
  await go(a,.5,9);
  assert.ok((await work(a,"camera","1")).ok);
  await waitFor(()=>!room.broken.includes(1));
  assert.deepEqual(sounds.filter(s=>s!=="door"),["push","pushed","pull","pulled","push","pushed","breach","breached","camera","broken","camera","fixed"]);
  await go(a,6,2.8);
  assert.ok((await special(a,"search","radio")).ok);
  await waitFor(()=>room.shift.radio);
  await go(a,0,-1.5);
  assert.ok((await special(a,"tip","0")).ok);
  await waitFor(()=>room.shift.tipped.includes(0));
  assert.ok(!(await special(a,"tip","0")).ok);
  await go(a,-1,-26);
  assert.equal((await ack(a,"action:door","w-c4-l")).ok,false);
  let slowed=false;
  host.on("room:update",r=>{if(r.shift.slowed)slowed=true});
  // El paso Control–Mantenimiento permite esquivar el soporte. Cruza primero el pasillo.
  await go(hunter,TIPPABLE[0].x,TIPPABLE[0].z);
  await go(hunter,-13,-4);
  assert.ok(slowed,"El soporte frena al celador sin impedir el paso");
  // Un cliente anterior no puede activar el antiguo atajo del celador.
  assert.equal((await work(hunter,"vent","0")).ok,false);
});

test("Agotar la resistencia obliga a caminar hasta recuperar el aliento",{timeout:18000},async t=>{
  const clients=[0,1].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [host,guest]=clients;
  let room;
  host.on("room:update",r=>{room=r;});
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  const {code}=await ack(host,"room:create",{name:"Prueba"});
  await ack(guest,"room:join",{code});
  await ack(host,"game:start");
  await waitFor(()=>room?.phase==="playing");
  const me=()=>room.players.find(p=>p.role==="survivor");
  const player=clients.find(c=>c.id===me().id);
  const origin=me();
  let i=0;
  while(!me().exhausted && i<120){
    player.emit("player:state",{x:origin.x+(i++%2 ? .16:0),z:origin.z,yaw:0,sprint:true,flashlight:false});
    await delay(80);
  }
  assert.equal(me().exhausted,true);
  assert.equal(me().sprint,false);
  assert.ok(me().stamina<10);
  await delay(1500);
  await waitFor(()=>!me().exhausted && me().stamina>=30);
});

test("Las actualizaciones compactas conservan los datos de la partida", {timeout:6000}, async t=>{
  const {snapshotVersion,expandSnapshot}=await import("../shared/snapshot.ts");
  const client=io("http://localhost:3001",{forceNew:true,reconnection:false,auth:{snapshot:snapshotVersion}});
  t.after(()=>client.disconnect());
  await once(client,"connect");
  let full,packet;
  client.on("room:update",r=>{
    if(r.phase!=="playing")return;
    if(Array.isArray(r.players[0]))packet=r;
    else full=r;
  });
  await client.timeout(2000).emitWithAck("room:create",{name:"Luz"});
  await client.timeout(2000).emitWithAck("game:start","nightmare");
  await waitFor(()=>full && packet);
  const room=expandSnapshot(packet);
  assert.deepEqual(room.pickups,full.pickups);
  assert.deepEqual(Object.keys(room.players[0]).sort(),Object.keys(full.players[0]).sort());
  assert.equal(room.players.find(p=>p.id===client.id).name,"Luz");
  const bytes=data=>Buffer.byteLength(JSON.stringify(data));
  t.diagnostic(bytes(room)+" bytes -> "+bytes(packet)+" bytes");
  assert.ok(bytes(packet)<bytes(room));
});

test("El cristal libera al celador antes de acabar la radio y la compuerta requiere golpes", {timeout:69000}, async t=>{
  const clients=[0,1].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  const states=new Map();
  for(const c of clients)c.on("room:update",r=>states.set(c,r));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [host,guest]=clients;
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  const {code}=await ack(host,"room:create",{name:"Ana"});
  await ack(guest,"room:join",{code,name:"Leo"});
  await ack(host,"game:start",{level:"normal",intro:true});
  await waitFor(()=>clients.every(c=>states.get(c)?.introMs>0));
  const me=c=>states.get(c).players.find(p=>p.id===c.id);
  const hunter=clients.find(c=>me(c).role==="monster");
  const start=me(hunter);
  assert.ok(states.get(hunter).introMs<=GLASS_MS);
  assert.deepEqual([start.x,start.z],[MONSTER_SPAWN.x,LAB.z]);
  assert.ok(start.x<LAB.landing && states.get(hunter).closed.includes(LAB_GATE.id));
  const clear=()=>hasLineOfSight(start.x,start.z,LAB.landing+1,LAB.z,undefined,collisionLayout(states.get(hunter).closed));
  assert.equal(clear(),false);
  const human=clients.find(c=>c!==hunter);
  hunter.emit("intro:skip");
  human.emit("intro:skip");
  await waitFor(()=>!states.get(human).introMs);
  assert.ok(states.get(human).radioMs>0);
  assert.equal(states.get(human).players.find(p=>p.id===hunter.id).x,null);
  assert.ok(states.get(hunter).introMs>0);
  assert.ok((await ack(human,"action:collect","tablet-a")).ok);
  human.emit("player:state",{x:me(human).x+.1,z:me(human).z,yaw:1});
  await waitFor(()=>me(human).yaw===1);
  hunter.emit("player:state",{x:start.x+0.2,z:start.z,yaw:1});
  hunter.emit("monster:dash");
  await delay(200);
  hunter.emit("profile:set",4);
  await waitFor(()=>me(hunter).look===4);
  assert.equal(me(hunter).x,start.x);
  assert.equal(me(hunter).yaw,start.yaw);
  assert.equal(states.get(hunter).monsterDashing,false);
  await waitFor(()=>!states.get(hunter).introMs,GLASS_MS+1000);
  assert.ok(states.get(human).radioMs>16000);
  assert.equal(clear(),false);
  const strike=()=>ack(hunter,"monster:scare",{});
  assert.equal((await strike()).ok,false);
  assert.equal((await ack(human,"action:door",LAB_GATE.id)).ok,false);
  await navigate(hunter,()=>states.get(hunter),{x:LAB.landing-1,z:LAB.z});
  const pos=me(hunter);
  assert.equal((await strike()).ok,false);
  hunter.emit("player:state",{x:pos.x,z:pos.z,yaw:-Math.PI/2});
  await waitFor(()=>me(hunter).yaw< -1);
  for(let i=1;i<=GATE_HITS;i++){
    assert.ok((await strike()).ok);
    if(i===GATE_HITS)break;
    await waitFor(()=>states.get(human).gateHits===i);
    assert.equal(clear(),false);
    assert.equal((await strike()).ok,false);
    await delay(GATE_HIT_MS+30);
  }
  await waitFor(()=>clear());
  assert.ok(!states.get(hunter).closed.includes(LAB_GATE.id));
  await navigate(hunter,()=>states.get(hunter),{x:LAB.landing+1,z:LAB.z});
  assert.ok(me(hunter).x>LAB.landing);
  await waitFor(()=>!states.get(human).radioMs,21000);
  assert.equal(clear(),true);
});
