import assert from "node:assert/strict";
import { test } from "node:test";
import { makeReview, floorOf, inspectPose } from "../frontend/src/reviewMap.ts";
import { collisionLayout, DOORS, doorKey, lootSites, dealLoot, SECURITY_CAMERAS, hasLineOfSight, resolveMove } from "../shared/map.ts";
import { monitorLevel } from "../shared/intro.ts";
import { REVIEW_CODE } from "../shared/room.ts";

test("Revisión · el código cabe en el campo de sala",()=>{
  assert.equal(REVIEW_CODE,"35699");
  assert.match(REVIEW_CODE,/^[0-9]{5}$/);
});

test("La transmisión pierde volumen al alejarse de cualquiera de las pantallas",()=>{
  for(const x of [-.96,.96]){
    const levels=[0,2,5,9,14,15,20].map(d=>monitorLevel(x,d+.099));
    assert.deepEqual(levels.slice(0,2),[1,1]);
    assert.ok(levels[1]>levels[2] && levels[2]>levels[3] && levels[3]>levels[4] && levels[4]>0);
    assert.deepEqual(levels.slice(5),[0,0]);
  }
});

for(const extended of [false,true]){
  test("Revisión · pisos, cámaras y objetos en "+(extended?"extensiones":"original"),()=>{
    const model=makeReview(extended,()=>.42);
    assert.deepEqual(model.floors.map(f=>f.n),extended?[3,2,1,0,-1,-2,-3,-4]:[1,0,-1,-2]);
    assert.equal(model.markers.filter(p=>p.camera).length,SECURITY_CAMERAS.length);
    assert.equal(model.markers.filter(p=>p.type==="Objeto").length,model.pickups.length);
    assert.equal(model.markers.some(p=>p.name==="Helipuerto"),extended);
    assert.equal(model.markers.some(p=>p.name==="Salida del túnel"),extended);
    for(const layout of [model.openLayout,model.closedLayout]){
      for(const l of model.floors){
        assert.equal(floorOf(l.x),l.n);
        assert.deepEqual(resolveMove(l.x,l.z,false,layout),{x:l.x,z:l.z},l.name);
      }
      for(const p of model.markers){
        const view=inspectPose(p,layout);
        const tag=p.name+" "+p.id;
        assert.equal(floorOf(view.x),floorOf(p.x),tag);
        if(p.camera){
          assert.equal(view.yaw,p.camera.yaw);
          assert.equal(view.pitch,p.camera.pitch);
          continue;
        }
        const safe=resolveMove(view.x,view.z,false,layout);
        assert.ok(Math.hypot(view.x-safe.x,view.z-safe.z)<.01,tag);
        assert.ok(hasLineOfSight(view.x,view.z,p.x,p.z,p.id,layout),tag);
        if(p.type==="Objeto")assert.ok(Math.hypot(p.x-view.x,p.z-view.z)>.7,tag);
      }
    }
  });
}

for(const extended of [false,true]){
  test("Reparto accesible en "+(extended?"extensiones":"original"),()=>{
    const early=new Map(),all=new Map(),floors=new Set();
    let seed=123;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
    for(let i=0;i<160;i++){
      const {items,sites}=dealLoot(extended,random);
      const used=new Set();
      for(const p of [...items,...Object.values(sites).map(index=>lootSites[index])]){
        const key=p.x+","+p.z;
        assert.ok(!used.has(key),key);
        used.add(key);
        all.set(key,p);
        if(p.kind==="tablet" || p.id?.startsWith("access-"))early.set(key,p);
        floors.add(floorOf(p.x));
      }
      assert.equal(items.filter(p=>p.kind==="tablet").length,1);
      assert.equal(items.filter(p=>p.id.startsWith("access-")).length,extended?5:2);
      if(extended)assert.equal(floorOf(lootSites[sites.fuel].x),-3);
    }
    assert.equal(floors.size,extended?7:4);
    const locks=DOORS.filter(d=>doorKey(d.id,extended)).map(d=>d.id);
    for(const candidates of [early,all]){
      const closed=candidates===early?[...locks,"maintenance-a","maintenance-b","vault","sky","deep"]:[];
      const layout=collisionLayout([...closed,"seal","chains","sluice"],[],extended);
      const path=[{x:-5,z:3}],seen=new Set();
      for(const node of path){
        for(const [dx,dz] of [[.5,0],[-.5,0],[0,.5],[0,-.5]]){
          const x=node.x+dx,z=node.z+dz,key=x+","+z;
          if(seen.has(key))continue;
          seen.add(key);
          const next=resolveMove(x,z,false,layout);
          if(next.x===x && next.z===z)path.push(next);
        }
      }
      for(const p of candidates.values()){
        assert.ok(path.some(n=>Math.hypot(n.x-p.x,n.z-p.z)<.54 && hasLineOfSight(n.x,n.z,p.x,p.z,undefined,layout)),
          (candidates===early?"Acceso":"Objeto")+" inaccesible "+JSON.stringify(p));
      }
    }
  });
}
