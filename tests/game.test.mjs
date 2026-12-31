import { Expansion } from "../backend/src/expansion.ts";
import { DRAIN_MS, TURN_MS, humidityOut, pumpParts, safeClues, sluiceWheels, documents, airParts, flights, RUN, BIO_Z, stations, BIO, PSY, ROOF, PAD, DRAIN, zone } from "../shared/expansion.ts";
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
import { dealLoot,stationAt,doorKey, PASSAGES, CARTS, LAB_GATE, LAB, TIPPABLE, generatorKey, DRAWER_FLIGHT_MS, drawerDrop, DRAWERS, drawersFor, nearestHideSpot, SERVICE_STAIRS, rollLoot, LOCKS, SECURITY_CAMERAS, RESPAWN_POINTS, PANEL, SCARE_MS, wardAt, emptyParts, installParts, powered, collisionLayout, DOORS, STAIRS, floorY, RISE, findVault, hasLineOfSight, resolveMove, SPAWN_POINTS, MONSTER_SPAWN, PICKUP_SPAWNS, EXIT_POINT } from "../shared/map.ts";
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

test("Cajones · las piezas caen en suelo libre delante del mueble en ambos mapas",()=>{
  for(const extended of [false,true]){
    const layout=collisionLayout(DOORS.map(d=>d.id),[],extended);
    for(const [i,d] of drawersFor(extended).entries()){
      const {x,z}=drawerDrop(i);
      assert.deepEqual(resolveMove(x,z,false,layout),{x,z},d.id);
      assert.ok(hasLineOfSight(d.x,d.z,x,z,d.id,layout),d.id);
      assert.ok(Math.abs(z-d.z)>1);
    }
  }
});

async function collectFile(socket,room,index){
  const {id}=drawerDrop(index);
  const file=room().pickups.find(p=>p.id===id);
  if(!file)return;
  assert.equal(file.kind,index<2?"report-a":"report-b");
  assert.equal(room().shift.notes[index>>1],"");
  assert.ok(file.flightMs>0);
  const take=()=>socket.timeout(2000).emitWithAck("action:collect",id);
  assert.equal((await take()).ok,false);
  await waitFor(()=>!room().pickups.find(p=>p.id===id)?.flightMs);
  assert.ok((await take()).ok);
  await waitFor(()=>room().shift.notes[index>>1].length===2);
  assert.equal((await take()).ok,false);
}

test("El generador necesita los dos informes",()=>{
  const s=new Shift();
  assert.equal(s.startExit("",8000),false);
  const files=Array.from({length:4},(_,i)=>s.search(i)).filter(Boolean);
  assert.deepEqual(files,["report-a","report-b"]);
  assert.deepEqual(s.notes,["",""]);
  assert.equal(s.search(0),null);
  for(const kind of files)s.collectReport(kind);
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

test("El equipo empieza en Control y las cámaras tienen vista libre", () => {
  const layout = collisionLayout(DOORS.map(d=>d.id));
  for (const p of SPAWN_POINTS) {
    assert.equal(wardAt(p.x,p.z)?.id,"w-c1-l");
    assert.deepEqual(resolveMove(p.x,p.z,false,layout),p);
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

test("La adrenalina duplica solo los aciertos del superviviente",()=>{
  const duel=new Duel(0,"a","m",true);
  for(const id of ["a","m"]) duel.press(id,0,beatTime(0));
  duel.press("a",0,beatTime(0));
  assert.equal(duel.human.score,200);
  assert.equal(duel.beast.score,100);
  assert.equal(duel.view("m",2000).rival,200);
  assert.equal(duel.view("a",2000).doubled,true);
});

test("Última vida · el bono acumulado se suma una vez y puede decidir el duelo",()=>{
  const d=new Duel(0,"h","m",false,150,"sweep");
  assert.equal(d.view("h",0).rival,150);
  assert.equal(d.view("m",0).mine,150);
  d.press("h",0,beatTime(0));
  d.advance(DECIDE_MS);
  assert.equal(d.escaped,false);
  assert.equal(d.beast.score,150);
  assert.equal(new Duel(0,"otro","m").beast.score,0);
});

test("Desfibrilador · la electricidad vuelve después de 30 segundos sin perder el progreso",()=>{
  const s=new Shift();
  s.outageUntil=31000;
  assert.equal(s.view(1000,false).outage,30000);
  s.resume(2000);
  assert.equal(s.view(32999,false).outage,1);
  assert.ok(!s.view(33000,false).outage);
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

test("Prueba admin · aislamiento, objetos y acciones reales de las cuatro salidas",async t=>{
  const {reviewRandom}=await import("../shared/room.ts");
  const {inspectPose}=await import("../frontend/src/reviewMap.ts");
  const connect=()=>io("http://localhost:3001",{forceNew:true,reconnection:false});
  const a=connect(),b=connect();
  t.after(()=>{a.disconnect();b.disconnect()});
  let room;
  a.on("room:update",r=>room=r);
  const ack=(event,...args)=>a.timeout(2000).emitWithAck(event,...args);
  await Promise.all([once(a,"connect"),once(b,"connect")]);
  const {code}=await ack("room:create",{name:"Admin",mode:"extended",review:true,seed:321});
  await waitFor(()=>room?.review && room.phase==="playing");
  assert.equal((await b.timeout(2000).emitWithAck("room:join",{code})).ok,false);
  const loot=dealLoot(true,reviewRandom(321));
  assert.deepEqual(room.extra.sites,loot.sites);
  const jump=async (p,route)=>{
    a.emit("practice:pause",true);
    const pose=inspectPose({...p,type:"Destino"},collisionLayout(room.closed,[],true),1.45);
    const result=await ack("review:move",{pose,route});
    assert.ok(result.ok,result.message);
    a.emit("practice:pause",false);
  };
  for(const kind of ["slam","sweep"]){
    a.emit("practice:pause",true);
    assert.ok((await ack("review:finish",kind)).ok);
    a.emit("practice:pause",false);
    await waitFor(()=>room.duel?.finisher===kind);
    await waitFor(()=>!room.duel);
    assert.equal(room.players.find(p=>p.id===a.id).lives,3);
  }
  const item=loot.items.find(p=>p.kind==="lever");
  await jump(item);
  assert.ok((await ack("action:collect",item.id)).ok);
  await jump(PANEL);
  assert.ok(!room.pickups.some(p=>p.id===item.id));
  for(const [route,id,kind] of [["main","keypad","generator"],["air","console","dispatch"],["drain","wheel-0","extension"],["core","reactor","accept"]]){
    await jump(stations.find(s=>s.id===id),route);
    const target=route==="drain"?id:generatorKey(room.shift.notes,route==="air"?!room.shift.reverse:room.shift.reverse);
    const result=await ack("action:shift",{kind,target});
    assert.ok(result.ok,route+" · "+result.message);
  }
  assert.ok((await ack("review:leave")).ok);
  await ack("room:create",{review:true,mode:"original"});
  await waitFor(()=>room.review && room.mode==="original");
  await jump(PANEL,"main");
  const target=generatorKey(room.shift.notes,room.shift.reverse);
  assert.ok((await ack("action:shift",{kind:"generator",target})).ok);
  assert.ok((await ack("review:leave")).ok);
  await ack("room:create",{solo:true});
  await ack("game:start",{level:"calm"});
  a.emit("practice:pause",true);
  assert.equal((await ack("review:move",{pose:{x:0,z:0,yaw:0},route:"main"})).ok,false);
});

test("Directorio · solo muestra salas multijugador disponibles y actualiza el aforo",async t=>{
  const clients=Array.from({length:4},()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  const [viewer,solo,host,guest]=clients;
  let list=[];
  viewer.on("rooms:list",rooms=>{list=rooms});
  await Promise.all(clients.map(c=>once(c,"connect")));
  const privateRoom=await solo.timeout(2000).emitWithAck("room:create",{name:"Solo",solo:true});
  const {code}=await host.timeout(2000).emitWithAck("room:create",{name:"Julia",mode:"extended"});
  const publicRoom=()=>list.find(r=>r.code===code);
  await waitFor(()=>publicRoom()?.count===1);
  assert.equal(publicRoom().host,"Julia");
  assert.equal(publicRoom().mode,"extended");
  assert.ok(!list.some(r=>r.code===privateRoom.code));
  assert.equal((await guest.timeout(2000).emitWithAck("room:join",{code:privateRoom.code})).ok,false);
  assert.ok((await guest.timeout(2000).emitWithAck("room:join",{code})).ok);
  await waitFor(()=>publicRoom()?.count===2);
  assert.ok((await host.timeout(2000).emitWithAck("game:start",{monsterId:host.id})).ok);
  await waitFor(()=>!publicRoom());
});

test("Psiquiatría · seis cajones y seis camas utilizables solo en extensiones",()=>{
  const layout=collisionLayout([],[],true);
  const beds=layout.filter(o=>o.kind==="bed" && zone(o.x)===PSY);
  assert.equal(beds.length,6);
  for(const bed of beds){
    assert.equal(bed.hide,"bed");
    assert.equal(nearestHideSpot(bed.x,bed.z,2.2,undefined,layout),bed);
    for(const side of [-1,1]){
      const z=bed.z+side*1.4;
      assert.equal(nearestHideSpot(bed.x,z,1.6,bed.id,layout),bed);
      assert.equal(findVault(bed.x,z,side===1?0:Math.PI,layout)?.obstacle,bed);
    }
  }
  const shift=new Shift();
  const drawers=drawersFor(true);
  assert.equal(drawers.length,drawersFor(false).length+6);
  for(let i=DRAWERS.length;i<drawers.length;i++){
    assert.ok(layout.some(o=>o.id===drawers[i].id && o.kind==="drawer"));
    assert.ok(["medkit","flare"].includes(shift.search(i)));
    assert.equal(shift.search(i),null);
  }
  assert.ok(!collisionLayout([]).some(o=>zone(o.x)===PSY));
});

test("El apagón alterna durante cinco segundos antes del corte continuo",()=>{
  const phase=ms=>jamPhase(JAM_DURATION-ms);
  assert.deepEqual(Array.from({length:11},(_,i)=>phase(i*455)),Array.from({length:11},(_,i)=>i%2?"dark":"lit"));
  assert.equal(phase(4999),"lit");
  assert.equal(phase(5000),"off");
  assert.equal(phase(8500),"off");
  assert.equal(phase(15499),"off");
  assert.equal(phase(15500),"normal");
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

test("Diario · objetos por uso, rastreo privado y recarga",async t=>{
  const clients=[0,1,2].map(i=>io("http://localhost:3001",{forceNew:true,reconnection:false,
    auth:{profile:crypto.getRandomValues(new Uint8Array(32)).reduce((s,n)=>s+n.toString(16).padStart(2,"0"),"")}}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  const [a,b,m]=clients;
  const entries=clients.map(()=>[]);
  const rooms=[];
  clients.forEach((c,i)=>{
    c.on("book:add",e=>entries[i].push(...e));
    c.on("room:update",r=>rooms[i]=r);
  });
  await Promise.all(clients.map(c=>once(c,"connect")));
  const ack=(c,name,data)=>c.timeout(2500).emitWithAck(name,data);
  const {code}=await ack(a,"room:create",{name:"Ana"});
  for(const c of [b,m])await ack(c,"room:join",{code});
  assert.ok((await ack(a,"game:start",{monsterId:m.id})).ok);
  await waitFor(()=>rooms[0]?.phase==="playing");
  await seek(a,()=>rooms[0],'tablet-a');
  assert.ok((await ack(a,"action:collect","tablet-a")).ok);
  await waitFor(()=>entries[0].includes("found:tablet"));
  assert.ok(!entries[0].includes("item:tablet"));
  a.emit("player:state",{tablet:true});
  await waitFor(()=>entries[0].includes("item:tablet"));
  assert.ok(!entries[1].includes("item:tablet"));
  const trace=c=>ack(c,"action:shift",{kind:"trace",target:""});
  assert.ok(!(await trace(a)).ok);
  assert.ok((await trace(m)).ok);
  await waitFor(()=>entries[2].includes("badge:trace") && rooms[2]?.trace?.cooldown>33000);
  assert.equal(rooms[0].trace,undefined);
  const players=rooms[0].players,beast=players.find(p=>p.id===m.id);
  const nearest=players.filter(p=>p.role==="survivor").sort((a,b)=>Math.hypot(a.x-beast.x,a.z-beast.z)-Math.hypot(b.x-beast.x,b.z-beast.z))[0];
  assert.equal(rooms[2].trace.yaw,Math.atan2(beast.x-nearest.x,beast.z-nearest.z));
  assert.ok(!(await trace(m)).ok);
  await waitFor(()=>rooms[2].trace.yaw===undefined,6500);
  assert.ok(rooms[2].trace.cooldown>28000);
});

test("Tres jugadores comparten botiquín, ruido, linterna y ataque", { timeout: 55000 }, async t => {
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
  await seek(a,()=>room,'tablet-a');
  assert.ok((await a.timeout(2000).emitWithAck("action:collect","tablet-a")).ok);
  await navigate(a,()=>room,{x:-4,z:2});state(a,me(a).x,me(a).z,true);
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
  if(room.closed.includes("w-c1-l"))assert.ok((await a.timeout(2000).emitWithAck("action:door","w-c1-l")).ok);
  await Promise.all([move(a,0,2),move(b,0,2)]);
  await navigate(monster,()=>room,{x:0,z:-16});
  await Promise.all([move(a,0,-13.5),move(b,0,-12)]);
  assert.ok(heard);
  await seek(a,()=>room,'kit-c');
  assert.ok((await a.timeout(2000).emitWithAck("action:collect", "kit-c")).ok);
  await navigate(a,()=>room,{x:0,z:-13.5});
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
  await waitFor(()=>!room.flashlightJammed && room.monsterStunned,11500);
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

test("Puerta sincronizada, umbral ocupado y lanzamiento de bengala", {timeout:35000}, async t=>{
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
  assert.deepEqual(sounds,['door']);
  await seek(a,()=>states.get(a),'flare-a');
  assert.ok((await ack(a,"action:collect","flare-a")).ok);
  await navigate(a,()=>states.get(a),{x:0,z:-3.5});
  if(!states.get(a).closed.includes(id)){await delay(500);assert.ok((await ack(a,"action:door",id)).ok);await delay(500);}
  sounds.length=0;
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
  assert.deepEqual(sounds,["door","shut"],"Una puerta bloqueada o fuera de alcance debe permanecer en silencio");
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
async function seek(c,room,id){
  const item=room().pickups.find(p=>p.id===id);
  const key=LOCKS[wardAt(item.x,item.z)?.id];
  if(key && !room().cards.includes(key)){
    const card=room().pickups.find(p=>p.kind===key);
    await seek(c,room,card.id);
    assert.ok((await c.timeout(3000).emitWithAck("action:collect",card.id)).ok);
    await waitFor(()=>room().cards.includes(key));
  }
  const locked=Object.keys(LOCKS).filter(id=>!room().cards.includes(LOCKS[id]));
  await navigate(c,room,item,collisionLayout(locked));
}
async function navigate(c,room,goal,layout){
  const me=()=>room().players.find(p=>p.id===c.id);
  const path=pathTo(me(),goal,layout);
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
  // Al entrar en el radio de salida, el servidor termina la partida y detiene el movimiento.
  await waitFor(()=>Math.hypot(me().x-end.x,me().z-end.z)<.08 || (goal===DRAIN && room().phase==="won") || (goal===EXIT_POINT && room().extra?.core?.saved.includes(c.id)));
}
test("Desfibrilador · cuatro fallos como máximo, con fricción alternada antes de cada reintento",async()=>{
  const {Defibrillator}=await import("../backend/src/defibrillator.ts");
  const device=new Defibrillator();
  let now=500;
  const tryShock=()=>device.shock("a","victim",now,()=>0);
  assert.equal(tryShock(),"blocked");
  assert.ok(device.take("a",now));
  assert.ok(!device.take("b",now));
  for(let n=1;n<=4;n++){
    assert.equal(tryShock(),"failed");
    assert.equal(device.view("a").failures,n);
    assert.ok(!device.rub("b",1,now+=100));
    device.release();
    assert.ok(device.take("a",now));
    assert.equal(tryShock(),"blocked");
    for(const dir of [1,-1,1,-1,1,-1]){
      assert.equal(tryShock(),"blocked");
      assert.ok(device.rub("a",dir,now+=150));
      assert.ok(!device.rub("a",dir,now+=90));
    }
  }
  assert.equal(tryShock(),"revived");
  assert.equal(tryShock(),"blocked");
  assert.ok(device.take("b",now));
  assert.equal(device.shock("b","next",now,()=>.95),"revived");
});

test("Desfibrilador · solo cuerpos sin vidas, transporte y apagón; cegadora con retardo",{timeout:65000},async t=>{
  const {AED,FLASH,AED_OUTAGE,isBody}=await import("../shared/map.ts");
  const clients=[0,1,2].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [helper,victim,monster]=clients;
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  let room,hunter;
  helper.on("room:update",data=>room=data);
  monster.on("room:update",data=>hunter=data);
  const {code}=await ack(helper,"room:create",{name:"Médico"});
  for(const c of [victim,monster])await ack(c,"room:join",{code});
  await ack(helper,"game:start",{monsterId:monster.id});
  await waitFor(()=>room?.phase==="playing" && hunter?.phase==="playing");
  const patient=()=>room.players.find(p=>p.id===victim.id);
  const travel=(c,d)=>navigate(c,()=>room,d);
  const carry=()=>ack(helper,"action:carry",{targetId:victim.id});
  const revive=()=>ack(helper,"action:revive",victim.id);
  await seek(helper,()=>room,"flash-a");
  assert.ok((await ack(helper,"action:collect","flash-a")).ok);
  await travel(helper,{x:0,z:6});
  await travel(victim,{x:0,z:1.5});
  await travel(monster,{x:0,z:2});
  helper.emit("action:flashbang");
  await delay(250);
  assert.ok(!hunter.blindIn);
  await waitFor(()=>hunter.blindIn>FLASH.blind-500);
  assert.equal(room.players.find(p=>p.id===helper.id).flashbangs,0);
  assert.match((await ack(monster,"monster:scare",{targetId:victim.id})).message,/cegado/);
  await waitFor(()=>!hunter.blindIn,4000);
  for(let n=2;n>=0;n--){
    await travel(monster,patient());
    await waitFor(()=>!patient().safe && !hunter.monsterScareReadyIn,5000);
    assert.ok((await ack(monster,"monster:scare",{targetId:victim.id})).ok);
    if(!n){
      await waitFor(()=>room.finishing,7000);
      assert.ok(["slam","sweep"].includes(room.finishing.kind));
      assert.equal(isBody(patient()),false);
    }
    await waitFor(()=>patient().lives===n);
    assert.equal(isBody(patient()),n===0);
    if(n)await waitFor(()=>!patient().respawning,5000);
  }
  await travel(helper,patient());
  assert.ok((await carry()).ok);
  assert.equal((await revive()).ok,false);
  await travel(helper,{x:AED.x,z:AED.z-2});
  assert.equal((await revive()).ok,false);
  assert.equal((await ack(helper,"aed:take")).ok,false);
  assert.ok((await ack(helper,"action:drop")).ok);
  await waitFor(()=>!patient().carriedBy && Math.hypot(patient().x-AED.x,patient().z-AED.z)<2.4);
  assert.equal((await revive()).ok,false);
  assert.ok((await ack(helper,"aed:take")).ok);
  await waitFor(()=>room.aed?.mine);
  for(let n=0;n<=4;n++){
    if((await revive()).ok)break;
    assert.ok(n<4);
    assert.ok(patient().caught && !room.shift.outage);
    assert.equal((await revive()).ok,false);
    await waitFor(()=>room.aed?.strokes===0);
    for(let i=1;i<=6;i++){
      await delay(140);
      helper.emit("aed:rub",i%2?1:-1);
      await waitFor(()=>room.aed?.strokes===i);
    }
  }
  await waitFor(()=>patient().lives===1 && !patient().caught);
  assert.ok(!patient().carriedBy && patient().safe);
  assert.match((await ack(helper,"action:shift",{kind:"generator",target:"1234"})).message,/Sin corriente/);
  assert.ok(room.shift.outage>AED_OUTAGE-1000 && room.shift.outage<=30000);
  assert.equal((await revive()).ok,false);
});

test("La adrenalina mantiene la resistencia y permite rescatar solo a corta distancia",{timeout:45000},async t=>{
  const clients=[0,1,2].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [helper,victim,monster]=clients;
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  let room;
  helper.on("room:update",data=>room=data);
  const {code}=await ack(helper,"room:create",{name:"Rescate"});
  for(const c of [victim,monster])await ack(c,"room:join",{code});
  await ack(helper,"game:start",{monsterId:monster.id});
  await waitFor(()=>room?.phase==="playing");
  const me=c=>room.players.find(p=>p.id===c.id);
  const go=(c,goal)=>navigate(c,()=>room,goal);
  assert.equal((await ack(helper,"action:adrenaline")).ok,false);
  await seek(helper,()=>room,"dose-a");

  assert.ok((await ack(helper,"action:collect","dose-a")).ok);
  await go(helper,{x:-8,z:3.3});
  await go(victim,{x:0,z:7.65});
  await go(monster,{x:0,z:7.65});
  const attack=async()=>assert.ok((await ack(monster,"monster:scare",{targetId:victim.id})).ok);
  for(const lives of [2,1]){
    await attack();
    await waitFor(()=>me(victim).lives===lives && !me(victim).respawning,4000);
    await go(monster,me(victim));
    await waitFor(()=>!me(victim).safe && !room.monsterScareReadyIn,5500);
  }
  // Evitar que una reaparición aleatoria junto a la pared limite el empujón.
  for(const [actor,z] of [[victim,1],[monster,2]]){
    await go(actor,{x:0,z});
    actor.emit("player:state",{x:0,z,yaw:0,flashlight:false});
    await waitFor(()=>me(actor).x===0 && me(actor).z===z);
  }
  await attack();
  await waitFor(()=>room.grapple===victim.id);
  assert.equal((await ack(helper,"duel:rescue",1)).ok,false);
  assert.ok((await ack(helper,"action:adrenaline")).ok);
  await waitFor(()=>room.rescueId && room.adrenalineIn>0);
  const id=room.rescueId;
  assert.equal(me(helper).doses,0);
  assert.equal((await ack(helper,"duel:rescue",id)).ok,false);
  await go(helper,me(monster));
  const {x,z}=me(monster);
  for(let i=0;i<5;i++){
    helper.emit("player:state",{x:x+.12*(i%2),z,yaw:0,sprint:true,flashlight:false});
    await delay(80);
  }
  assert.equal(me(helper).stamina,100);
  assert.ok((await ack(helper,"duel:rescue",id)).ok);
  await waitFor(()=>!room.grapple && room.pushed);
  assert.ok(me(victim).safe && me(victim).lives===1);
  assert.ok(Math.hypot(me(monster).x-x,me(monster).z-z)>1.7);
  assert.equal((await ack(helper,"duel:rescue",id)).ok,false);
  await waitFor(()=>!room.adrenalineIn,17000);
});

test("La tableta funciona bajo la cama sin delatar al jugador y hay avisos de pasos cercanos", {timeout:35000}, async t=>{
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
  await seek(survivor,()=>rooms.get(survivor),'tablet-a');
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

test("Cajones · solo un jugador puede recoger el suministro al caer", {timeout:12000},async t=>{
  const clients=[0,1,2].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  const [a,b,hunter]=clients;
  let room;
  a.on("room:update",r=>room=r);
  await Promise.all(clients.map(c=>once(c,"connect")));
  const ack=(c,event,...args)=>c.timeout(2000).emitWithAck(event,...args);
  const {code}=await ack(a,"room:create",{name:"Suministros"});
  for(const c of [b,hunter])await ack(c,"room:join",{code});
  await ack(a,"game:start",{monsterId:hunter.id});
  await waitFor(()=>room?.phase==="playing");
  const spot=drawerDrop(DRAWERS.findIndex(d=>d.id==="supplies"));
  for(const client of [a,b])await navigate(client,()=>room,spot);
  const total=()=>room.players.reduce((sum,p)=>sum+p.medkits+p.flares,0);
  const before=total();
  const search=c=>ack(c,"action:shift",{kind:"search",target:"supplies"});
  assert.ok((await search(a)).ok);
  await waitFor(()=>room.pickups.some(p=>p.id===spot.id));
  assert.equal((await search(b)).ok,false);
  assert.equal(total(),before);
  assert.ok(["medkit","flare"].includes(room.pickups.find(p=>p.id===spot.id).kind));
  await delay(DRAWER_FLIGHT_MS+100);
  assert.equal(total(),before);
  const results=await Promise.all([b,a].map(c=>ack(c,"action:collect",spot.id)));
  assert.equal(results.filter(r=>r.ok).length,1);
  await waitFor(()=>!room.pickups.some(p=>p.id===spot.id));
  assert.equal(total(),before+1);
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
  await grab(a,"access-a");await grab(a,"access-b");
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
        assert.equal(duel.rival,50);
      }
      await waitFor(()=>me(a).lives===lives,lives?1000:DUEL_MS+2000);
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
    for(const id of ["switch-a","cable","switch-b","switch-c"]) await grab(b,id);
    for(const [i,d] of DRAWERS.slice(0,4).entries()){
      if(room.shift.notes[i>>1])continue;
      await navigate(b,()=>room,{x:d.x,z:d.z+([0,3].includes(i)?-1:1)});
      assert.ok((await ack(b,"action:shift",{kind:"search",target:d.id})).ok);
      await waitFor(()=>room.shift.searched.includes(d.id));
      assert.ok(!(await ack(b,"action:shift",{kind:"search",target:d.id})).ok);
      await collectFile(b,()=>room,i);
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
  assert.equal(report.collected,9); // Dos tarjetas, cinco piezas y los dos informes.
  assert.ok(report.seconds>0);
  b.emit("room:lobby");
  await waitFor(()=>room.phase==="lobby");
  assert.ok(room.players.every(p=>!p.caught && p.lives===3));
});

test("Cooperativo · el celador elige a un superviviente visible y vulnerable",()=>{
  const bot=new PracticeHunter(),origin={x:0,z:0};
  const near={x:0,z:1,hidden:false,safeUntil:0},far={...near,z:3};
  assert.equal(bot.chooseTarget(origin,[far,near],100,[]),near);
  near.hidden=true;
  assert.equal(bot.chooseTarget(origin,[near,far],100,[]),far);
  near.hidden=false;near.safeUntil=200;
  assert.equal(bot.chooseTarget(origin,[near,far],100,[]),far);
  assert.equal(bot.chooseTarget(origin,[],100,[]),undefined);
});

for(const mode of ["original","extended"])test("Cooperativo · todos contra el bot en "+mode,{timeout:12000},async t=>{
  const clients=Array.from({length:3},()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  await Promise.all(clients.map(c=>once(c,"connect")));
  const [host,a,b]=clients;
  let room;
  a.on("room:update",r=>room=r);
  const ack=(c,event,data)=>c.timeout(2000).emitWithAck(event,data);
  const {code}=await ack(host,"room:create",{name:"Equipo",mode});
  for(const c of [a,b])assert.ok((await ack(c,"room:join",{code})).ok);
  const options={bot:true,level:"nightmare"};
  assert.equal((await ack(a,"game:start",options)).ok,false);
  assert.equal((await ack(host,"game:start",{...options,monsterId:b.id})).ok,false);
  assert.ok((await ack(host,"game:start",options)).ok);
  await waitFor(()=>room?.phase==="playing");
  assert.equal(room.botDifficulty,"nightmare");
  assert.equal(room.practice,undefined);
  assert.equal(room.players.length,4);
  assert.equal(room.players.filter(p=>p.role==="monster").length,1);
  for(const c of clients)assert.equal(room.players.find(p=>p.id===c.id).role,"survivor");
  if(mode==="extended")assert.equal(room.shift.notes.length,2);
  a.emit("practice:pause",true);
  const signal=once(b,"team:signal");
  a.emit("team:signal");
  assert.equal((await signal)[0].from,a.id);
  host.disconnect();
  await waitFor(()=>room.players.length===3 && room.hostId===a.id);
  assert.equal(room.paused,false);
  assert.equal(room.phase,"playing");
  b.disconnect();
  await waitFor(()=>room.players.length===2);
  assert.equal(room.phase,"playing");
  assert.equal(room.players.find(p=>p.id===a.id).role,"survivor");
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
  await seek(client,()=>room,"tablet-a");
  assert.equal((await ack("action:collect","tablet-a")).ok,true);
});

test("Recuperar la sesión conserva el jugador, el aspecto y la tableta", {timeout:25000}, async t=>{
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
  await seek(client,()=>room,"tablet-a");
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
  await waitFor(()=>room.shift.searched.includes("radio"));
  const radio=room.pickups.find(p=>p.kind==="radio");
  assert.ok(radio && !room.shift.radio);
  await delay(DRAWER_FLIGHT_MS+70);
  assert.equal(room.shift.radio,false);
  assert.ok((await ack(a,"action:collect",radio.id)).ok);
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
  const started = performance.now();
  while(!me().exhausted && i<145){
    player.emit("player:state",{x:origin.x+(i++%2 ? .16:0),z:origin.z,yaw:0,sprint:true,flashlight:false});
    await delay(80);
  }
  assert.equal(me().exhausted,true);
  assert.ok(performance.now()-started >= 8000, "La barra llena permite correr al menos ocho segundos");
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
  await seek(human,()=>states.get(human),"tablet-a");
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

test("Extensiones · códigos según el grupo y escaleras compartidas con sabotaje temporal",()=>{
  for(const [size,count] of [[1,2],[3,2],[4,3],[6,3],[7,4],[15,4]]){
    const s=new Shift(documents(size));
    assert.equal(s.notes.length,count);
    s.notes=["12","34","56","78"].slice(0,count);
    s.reverse=true;
    assert.equal(generatorKey(s.notes,true),[...s.notes].reverse().join(""));
    assert.equal(s.startExit("123",1000),false);
    assert.ok(s.startExit(generatorKey(s.notes,true),2000));
  }
  const ex=new Expansion(),s=new Shift(4),layout=collisionLayout([],[],true);
  const actor={id:"m",x:35.5,z:-10,role:"monster"};
  const act=(id,now)=>ex.act(id,actor,now,[],layout,s);
  assert.ok(act("cut:ward",1000).ok);
  assert.ok(!act("ward0",2000).ok);
  assert.ok(!act("cut:ward",3000).ok);
  assert.equal(ex.view(2000).disabled,"ward");
  assert.equal(ex.view(13001).disabled,"");
  for(const f of flights){
    const blocked=collisionLayout([f.id],[],true);
    assert.notEqual(resolveMove(f.x,f.z,false,blocked).x,f.x);
    for(let i=-4;i<=RUN*8+4;i++){
      const x=f.x+f.dir*i/8;
      assert.deepEqual(resolveMove(x,f.z,false,layout),{x,z:f.z});
      assert.ok(Math.abs(floorY(x)-floorY(x-.125))<.07);
    }
  }
  actor.role="survivor";
  assert.ok(!act("cut:ward",50000).ok);
  for(const d of stations.filter(d=>d.slot!==undefined)){
    Object.assign(actor,{x:d.x,z:d.z});
    assert.ok(act(d.id,50100).ok);
    assert.equal(s.notes[d.slot].length,2);
  }
});

test("Extensiones · la ruta a la tarjeta morada rodea la pared de la escalera",()=>{
  const layout=collisionLayout(["vault","chains","sky"],[],true);
  const route=pathTo({x:PSY-12.5,z:-10},{x:PSY-7,z:1},layout);
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i];
    assert.ok(hasLineOfSight(a.x,a.z,b.x,b.z,undefined,layout));
  }
});

test("Extensiones · la central requiere entrega personal, electricidad e informes",()=>{
  const ex=new Expansion(),s=new Shift(3),layout=collisionLayout([],[],true);
  const actor={id:"a",role:"survivor",x:0,z:0};
  const cards=["yellow","red","blue","purple","white"];
  const act=(id,power=false,code="",at=1000)=>{
    const {x,z}=stations.find(p=>p.id===(id==="call"?"console":id));
    Object.assign(actor,{x,z});
    return ex.act(id,actor,at,cards,layout,s,power,code).ok;
  };
  assert.ok(!act("call",true,"123456"));
  assert.ok(!act("antenna-b"));
  assert.ok(act("vault"));
  for(const p of airParts){
    assert.ok(!act(p.mount));
    assert.ok(act(p.id));
    assert.ok(!act(p.id));
    actor.id="b";
    assert.ok(!act(p.mount));
    assert.equal(ex.transfer("a","b"),1);
    assert.ok(act(p.mount));
    actor.id="a";
    assert.ok(!act(p.mount));
  }
  assert.ok(!act("call",true,""));
  s.notes=["13","35","57"];s.reverse=false;
  assert.ok(!act("call",false,"573513"));
  assert.ok(!act("call",true,"133557"));
  assert.equal(ex.heliAt,0);
  assert.ok(act("call",true,"573513",2000));
  assert.equal(s.exitAt,0);
  assert.equal(ex.view(2000).heliIn,60000);
  assert.ok(!act("call",true,"573513",3400));
});

test("Extensiones · combinación, válvulas y 40 segundos de drenaje real",()=>{
  const ex=new Expansion(),s=new Shift(),actor={id:"a",role:"survivor",x:0,z:0};
  const layout=collisionLayout(["chains","sluice"],[],true);
  const act=(id,now=1000,power=true,code)=>{
    const {x,z}=stations.find(p=>p.id===id);
    Object.assign(actor,{x,z});
    return ex.act(id,actor,now,[],layout,s,power,code).ok;
  };
  assert.ok(!act("cutters"));
  for(const clue of safeClues)assert.ok(act(clue.id));
  assert.equal(ex.view(1000,true).safe,undefined);
  assert.ok(!act("cutters",1000,true,"0000"));
  assert.ok(act("cutters",2000,true,ex.view(2000).safe.join("")));
  assert.ok(!act("pump"));
  for(const v of pumpParts){
    assert.ok(act(v.id));
    assert.ok(act(v.mount));
  }
  assert.ok(!act("pump",2000,false));
  assert.ok(act("pump",3000));
  assert.equal(ex.view(3000).drainIn,40000);
  ex.resume(8000);
  assert.ok(!act("chains",11000+DRAIN_MS-1));
  assert.ok(act("chains",11000+DRAIN_MS));
  assert.ok(!ex.done.includes("sluice"));
  assert.equal(humidityOut({x:BIO,z:BIO_Z-25},100),true);
  assert.equal(humidityOut({x:BIO,z:BIO_Z-25},2500),false);
  assert.equal(humidityOut({x:0,z:-44},100),false);
  assert.equal(humidityOut(airParts.find(p=>p.id==="fuel"),100),false);
});

test("Extensiones · la esclusa exige ocho segundos continuos y dos personas distintas",()=>{
  const ex=new Expansion(),s=new Shift();
  const wheels=sluiceWheels,layout=collisionLayout(["sluice"],[],true);
  const start=(id,i)=>ex.act(wheels[i].id,{...wheels[i],role:"survivor",id},1000,[],layout,s).ok;
  assert.ok(!start("a",0));
  ex.done.push("chains");
  assert.ok(start("a",0));
  assert.ok(!start("a",1));
  assert.ok(!start("b",0));
  const tick=(now,count=2)=>ex.advance(now,count,()=>true);
  assert.ok(!tick(5000));
  assert.ok(!tick(14000));
  assert.ok(start("b",1));
  assert.ok(!tick(15000));
  assert.equal(ex.view(16000).turnIn,7000);
  ex.release("b");
  assert.ok(!tick(23000));
  assert.ok(start("b",1));
  assert.ok(!tick(24000));
  assert.ok(!ex.advance(30000,2,id=>id!=="a"));
  assert.equal(ex.view(30001).turnIn,-1);
  assert.ok(start("a",0));
  assert.ok(!tick(31000));
  assert.ok(!tick(31000+TURN_MS-1));
  assert.ok(tick(31000+TURN_MS));
  assert.ok(ex.done.includes("sluice"));
  assert.ok(!start("a",0));
  assert.equal(TURN_MS,8000);
});

test("Núcleo · solo o cooperativo, pausas, plazos y sacrificio en vano",async()=>{
  const {Protocol}=await import("../backend/src/protocol.ts");
  const {reactor}=await import("../shared/expansion.ts");
  const layout=collisionLayout([],[],true);
  for(const mode of ["solo","team","vain","fail"]){
    const core=new Protocol(),p={...reactor,id:"op",name:"Ana"};
    assert.equal(core.view(0,false),undefined);
    for(const k of ["black","black","black","fuse","fuse"])core.collect(k);
    const code=core.digits.join("");
    assert.equal(code.length,6);
    assert.equal(core.view(0,true).digits.join(""),"");
    assert.ok(core.authorize(code,false,1));
    assert.ok(core.authorize("wrong",true,1));
    assert.equal(core.authorize(code,true,2000),"");
    assert.equal(core.act("accept","",p,true,layout,mode==="solo"?1:3,3000),"");
    assert.ok(core.act("accept","",p,true,layout,1,4000));
    assert.ok(core.act("balance","",p,true,layout,1,4000));
    assert.ok(core.act("balance","",{...p,id:"b"},true,layout,1,12000));
    core.resume(9000);
    assert.equal(core.end,72000);
    assert.equal(core.sealAt,22000);
    assert.equal(core.view(13000,false).sealIn,9000);
    assert.ok(core.act("balance","1",p,true,layout,1,21999));
    core.sealed=true;
    assert.ok(core.act("balance","1",{...p,x:BIO},true,layout,1,22000));
    if(mode==="fail"){
      core.saved.add("b");
      assert.equal(core.outcome(core.drift),undefined);
      assert.equal(core.failures,1);
      assert.equal(core.outcome(core.drift),"overload");
      assert.equal(core.failures,2);
      assert.ok(core.saved.has("b"));
      continue;
    }
    if(mode==="team")core.saved.add("b");
    if(mode==="solo")assert.equal(core.outcome(core.drift),undefined);
    while(core.drift<=core.end){
      const start=core.drift-5000,round=core.round;
      assert.equal(core.outcome(start),undefined);
      for(let i=0;i<core.required && round===core.round;i++){
        const helper=mode==="team"?{...p,id:"helper"+i}:p;
        const time=start+(mode==="team"?0:i*800);
        assert.equal(core.act("balance",String(round),helper,true,layout,1,time),"");
        assert.ok(core.act("balance",String(round),helper,true,layout,1,time));
      }
      assert.equal(core.round,round+1);
    }
    assert.equal(core.outcome(core.end),mode==="vain"?"vain":"success");
    const first=core.respawn(),second=core.respawn();
    assert.equal(zone(first.x),ROOF);
    assert.equal(zone(second.x),BIO);
    assert.deepEqual(core.respawn(),first);
    for(const pos of [first,second])assert.deepEqual(resolveMove(pos.x,pos.z,false,layout),pos);
  }
});

for(const leave of [false,true])test(leave?"Núcleo · sin operadores solo sobreviven los evacuados":"Núcleo · partida completa con evacuación y victoria del operador",{timeout:120000},async t=>{
  const clients=[0,1,2].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false,
    auth:{profile:crypto.getRandomValues(new Uint8Array(32)).reduce((s,n)=>s+n.toString(16).padStart(2,"0"),"")}}));
  t.after(()=>clients.forEach(c=>c.disconnect()));
  const [a,b,hunter]=clients;
  let room;
  const op=[],saved=[];
  a.on("book:add",v=>op.push(...v));b.on("book:add",v=>saved.push(...v));
  a.on("room:update",r=>room=r);
  await Promise.all(clients.map(c=>once(c,"connect")));
  const ack=(c,event,...args)=>c.timeout(3000).emitWithAck(event,...args);
  const {code}=await ack(a,"room:create",{mode:"extended",name:"Ana"});
  for(const c of [b,hunter])await ack(c,"room:join",{code});
  await ack(a,"game:start",{monsterId:hunter.id});
  await waitFor(()=>room?.phase==="playing");
  assert.ok(!room.extra.core);
  const go=(point,client=a)=>navigate(client,()=>room,point,collisionLayout(room.closed.filter(id=>{
    const key=doorKey(id,true);
    return !DOORS.some(d=>d.id===id) || (key && !room.cards.includes(key));
  }),[],true));
  const act=(kind,target="")=>ack(a,"action:shift",{kind,target});
  for(const id of ["access-yellow","access-a","access-b","access-purple","access-white"]){
    await go(room.pickups.find(p=>p.id===id));
    assert.ok((await ack(a,"action:collect",id)).ok);
  }
  await go({x:PSY+2,z:-16});
  assert.ok((await act("extension","vault")).ok);
  for(const id of ["black-0","black-1","black-2","fuse-0","fuse-1","lever","switch-a","switch-b","switch-c","cable"]){
    await go(room.pickups.find(p=>p.id===id));
    assert.ok((await ack(a,"action:collect",id)).ok,id);
  }
  assert.ok(op.includes("secret:core") && saved.includes("secret:core"));
  await go(PANEL);
  for(let i=0;i<2;i++)assert.ok((await ack(a,"action:repair")).ok);
  const key=room.extra.core.digits.join("");
  assert.ok(!(await act("clearance",key)).ok);
  await go(stations.find(d=>d.id==="clearance"));
  assert.ok((await act("clearance",key)).ok);
  await waitFor(()=>!room.closed.includes("seal"));
  await go(stations.find(d=>d.id==="reactor"));
  const win=once(a,"game:end");
  assert.ok((await act("accept")).ok);
  await waitFor(()=>room.extra.core.operator===a.id);
  assert.ok(room.rageIn>55000 && room.rageIn<=60000);
  assert.ok(room.extra.core.sealIn>0 && !room.closed.includes("seal"));
  if(leave)await go({x:BIO-10,z:BIO_Z});
  await go(EXIT_POINT,b);
  await waitFor(()=>room.extra.core.saved.includes(b.id));
  if(leave){
    await waitFor(()=>room.extra.core.failures===1,16500);
    assert.equal(room.phase,"playing");
    assert.ok(room.closed.includes("seal"));
    await waitFor(()=>room.phase==="won",11000);
    const [event]=await win;
    assert.equal(event.finale.result,"overload");
    assert.deepEqual(event.finale.winners,[]);
    assert.deepEqual(event.finale.saved,[b.id]);
    assert.equal(room.players.find(p=>p.id===a.id).lives,0);
    assert.ok(!op.includes("look:coat") && saved.includes("badge:escape"));
    return;
  }
  await waitFor(()=>room.phase==="won",12000);
  const [result]=await win;
  assert.ok(room.closed.includes("seal"));
  assert.ok(room.extra.core.remaining>40000);
  assert.deepEqual(result.finale.winners,[a.id]);
  assert.equal(result.phase,"won");
  assert.equal(result.finale.operator,a.id);
  assert.equal(result.route,"core");
  assert.deepEqual(result.evacuees.map(p=>p.id),[b.id]);
  assert.ok(op.includes("look:coat") && op.includes("badge:sacrifice"));
  assert.ok(saved.includes("badge:memory"));
});

test("Psiquiatría · registrar, recoger, esconderse y salir en una sala", {timeout:45000},async t=>{
  const [p,m]=[0,1].map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false}));
  t.after(()=>{p.disconnect();m.disconnect();});
  await Promise.all([once(p,"connect"),once(m,"connect")]);
  const ack=(event,...args)=>p.timeout(3000).emitWithAck(event,...args);
  let room;
  p.on("room:update",r=>room=r);
  const {code}=await ack("room:create",{mode:"extended",name:"Turno"});
  await m.timeout(3000).emitWithAck("room:join",{code});
  await ack("game:start",{monsterId:m.id});
  await waitFor(()=>room?.phase==="playing");
  const me=()=>room.players.find(a=>a.id===p.id);
  const go=goal=>{
    const locked=room.closed.filter(id=>!DOORS.some(d=>d.id===id) ||
      (doorKey(id,true) && !room.cards.includes(doorKey(id,true))));
    return navigate(p,()=>room,goal,collisionLayout(locked,[],true));
  };
  for(const id of ["access-yellow","access-a"]){
    await go(room.pickups.find(item=>item.id===id));
    assert.ok((await ack("action:collect",id)).ok);
    await waitFor(()=>!room.pickups.some(item=>item.id===id));
  }
  const drawer=drawersFor(true)[DRAWERS.length];
  const drop=drawerDrop(DRAWERS.length);
  await go(drop);
  assert.ok((await ack("action:shift",{kind:"search",target:drawer.id})).ok);
  await waitFor(()=>room.pickups.some(item=>item.id===drop.id && !item.flightMs));
  assert.ok((await ack("action:collect",drop.id)).ok);
  const bed=collisionLayout([],[],true).find(o=>o.kind==="bed" && zone(o.x)===PSY);
  await go({x:bed.x,z:bed.z-1.4});
  const {x,z}=me();
  assert.ok((await ack("action:hide",bed.id)).ok);
  await waitFor(()=>me().hidden);
  assert.equal(me().hideKind,"bed");
  assert.ok((await ack("action:hide",null)).ok);
  await waitFor(()=>!me().hidden);
  assert.deepEqual([me().x,me().z],[x,z]);
});

test("Extensiones · las tres rutas se recorren y permiten escapar", {timeout:190000},async t=>{
  await Promise.all(["main","roof","tunnel","duo"].map(async route=>{
    const entries=[];
    const clients=(route==="duo"?[0,1,2]:[0,1]).map(()=>io("http://localhost:3001",{forceNew:true,reconnection:false,
      auth:{profile:crypto.getRandomValues(new Uint8Array(32)).reduce((s,n)=>s+n.toString(16).padStart(2,"0"),"")}}));
    clients[0].on("book:add",list=>entries.push(...list));
    t.after(()=>clients.forEach(c=>c.disconnect()));
    await Promise.all(clients.map(c=>once(c,"connect")));
    const [c,m,partner]=clients;
    const ack=(event,...args)=>c.timeout(4000).emitWithAck(event,...args);
    let room,otherView;
    c.on("room:update",data=>room=data);
    partner?.on("room:update",data=>otherView=data);
    const {code}=await ack("room:create",{name:"Equipo",mode:"extended"});
    if(partner)await partner.timeout(4000).emitWithAck("room:join",{code,name:"Apoyo"});
    await m.timeout(4000).emitWithAck("room:join",{code});
    await ack("game:start",{monsterId:m.id});
    await waitFor(()=>room.phase==="playing");
    assert.equal(room.mode,"extended");
    const me=()=>room.players.find(p=>p.id===c.id);
    const go=async (goal,actor=c)=>{
      const locked=room.closed.filter(id=>{
        const key=doorKey(id,true);
        return !DOORS.some(d=>d.id===id) || (key && !room.cards.includes(key));
      });
      await navigate(actor,()=>actor===c?room:otherView,goal,collisionLayout(locked,[],true));
    };
    const grab=async id=>{
      const item=room.pickups.find(p=>p.id===id);
      await go(item);
      assert.ok((await ack("action:collect",id)).ok,id);
      await waitFor(()=>!room.pickups.some(p=>p.id===id));
    };
    const act=async (id,goal)=>{
      await go(goal??stationAt(stations.find(d=>d.id===id),room.extra));
      const r=await ack("action:shift",{kind:"extension",target:id});
      assert.ok(r.ok,id+" "+r.message);
      await waitFor(()=>room.extra.done.includes(id));
    };
    const win=once(c,"game:end");
    for(const id of ["access-yellow","access-a","access-b","access-purple","access-white"])await grab(id);
    await act("vault",{x:PSY+2,z:-16});
    if(route==="tunnel" || route==="duo"){
      for(const id of ["lever","cable","switch-a","switch-b","switch-c"])await grab(id);
      for(const clue of safeClues)await act(clue.id);
      await act("valve-a");
      await go(PANEL);
      for(let i=0;i<2;i++)assert.ok((await ack("action:repair")).ok);
      await act("valve-b");
      await act("inlet");
      await act("outlet");
      await act("pump");
      assert.ok(room.extra.drainIn>38000);
      await go(stations.find(d=>d.id==="cutters"));
      assert.ok((await ack("action:shift",{kind:"safe",target:room.extra.safe.join("")})).ok);
      await go({x:BIO,z:BIO_Z-17});
      assert.ok(!(await ack("action:shift",{kind:"extension",target:"chains"})).ok);
      await waitFor(()=>room.extra.drainIn===0,43000);
      await act("chains",{x:BIO,z:BIO_Z-17});
      await go({x:sluiceWheels[0].x,z:sluiceWheels[0].z+1});
      assert.ok(room.closed.includes("sluice"));
      assert.ok((await ack("action:shift",{kind:"extension",target:"wheel-0"})).ok);
      if(partner){
        await go({x:sluiceWheels[1].x,z:sluiceWheels[1].z+1},partner);
        assert.equal(room.extra.turnIn,-1);
        const turn=()=>partner.timeout(4000).emitWithAck("action:shift",{kind:"extension",target:"wheel-1"});
        assert.ok((await turn()).ok);
        await waitFor(()=>room.extra.turning===3 && room.extra.turnIn>0 && room.extra.turnIn<4500,6000);
        partner.emit("drain:release");
        await waitFor(()=>room.extra.turning===1 && room.extra.turnIn===-1);
        assert.ok(room.closed.includes("sluice"));
        assert.ok((await turn()).ok);
        await waitFor(()=>room.extra.turnIn>7000);
      }
      await waitFor(()=>room.extra.turnIn>0);
      await waitFor(()=>room.extra.done.includes("sluice"),10000);
      assert.ok(!room.closed.includes("sluice"));
      await go(DRAIN);
      if(partner){
        assert.equal(room.phase,"playing");
        await go(DRAIN,partner);
      }
    }else{
      for(const id of ["lever","cable","switch-a","switch-b","switch-c"])await grab(id);
      for(const [i,d] of DRAWERS.slice(0,4).entries()){
        if(room.shift.notes[i>>1])continue;
        await go({x:d.x,z:d.z+([0,3].includes(i)?-1:1)});
        assert.ok((await ack("action:shift",{kind:"search",target:d.id})).ok);
        await waitFor(()=>room.shift.searched.includes(d.id));
        await collectFile(c,()=>room,i);
      }
      const dispatch=()=>ack("action:shift",{kind:"dispatch",target:generatorKey(room.shift.notes,!room.shift.reverse)});
      const consolePoint=stations.find(d=>d.id==="console");
      if(route==="roof"){
        await act("transceiver");
        await act("antenna-a");
        await act("antenna-b");
        await act("fuel");
        assert.ok(!room.extra.done.includes("chains"));
        for(const part of airParts)await act(part.mount);
        await go(consolePoint);
        assert.ok(!(await dispatch()).ok);
      }
      await go(PANEL);
      for(let i=0;i<2;i++)assert.ok((await ack("action:repair")).ok);
      await waitFor(()=>powered(room.panel));
      if(route==="roof"){
        assert.ok(!(await dispatch()).ok);
        await go(consolePoint);
        assert.ok(!(await ack("action:shift",{kind:"extension",target:"call"})).ok);
        await delay(940);
        const result=await dispatch();
        assert.ok(result.ok,result.message);
        await waitFor(()=>room.extra.heliIn>58000);
        await go(PAD);
      }else{
        const enter=()=>ack("action:shift",{kind:"generator",target:generatorKey(room.shift.notes,room.shift.reverse)});
        assert.ok(!(await enter()).ok);
        await go({x:1,z:-45});
        assert.ok((await enter()).ok);
      }
    }
    const [result]=await win;
    assert.equal(result.phase,"won");
    assert.ok(entries.includes("badge:escape"));
    assert.equal(result.route,route==="roof"?"air":route==="main"?"main":"drain");
    assert.deepEqual(result.evacuees,room.players.filter(p=>p.role==="survivor" && !p.caught)
      .map(({id,name,look})=>({id,name,look})));
    assert.ok(entries.includes("exit:"+(route==="roof"?"air":route==="main"?"main":"drain")));
    assert.match(result.message,route==="roof"?/helicóptero/:route==="main"?/salida/:/túneles/);
  }));
});

test("Extensiones · el celador de práctica sigue al grupo por las escaleras",()=>{
  const ai=new PracticeHunter("normal");
  const hunter={x:34,z:-10,yaw:0},human={x:PSY,z:-7,hidden:false};
  const layout=collisionLayout([],[],true);
  let caught=false;
  for(let i=0;i<300;i++){
    const prev={...hunter};
    if(ai.advance(hunter,human,i*50,.05,layout,[])){caught=true;break;}
    assert.ok(Math.hypot(hunter.x-prev.x,hunter.z-prev.z)<.4);
  }
  assert.equal(zone(hunter.x),PSY);
  assert.equal(caught,true);
});
