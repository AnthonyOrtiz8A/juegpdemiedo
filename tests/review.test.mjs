import assert from "node:assert/strict";
import { test } from "node:test";
import { makeReview, floorOf, inspectPose } from "../frontend/src/reviewMap.ts";
import { SECURITY_CAMERAS, hasLineOfSight, resolveMove } from "../shared/map.ts";
import { REVIEW_CODE } from "../shared/room.ts";

test("Revisión · el código cabe en el campo de sala",()=>{
  assert.equal(REVIEW_CODE,"35699");
  assert.match(REVIEW_CODE,/^[0-9]{5}$/);
});

for(const extended of [false,true]){
  test("Revisión · pisos, cámaras y objetos en "+(extended?"extensiones":"original"),()=>{
    const model=makeReview(extended,()=>.42);
    assert.deepEqual(model.floors.map(f=>f.n),extended?[3,2,1,0,-1,-2,-3]:[1,0,-1,-2]);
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

test("Revisión · la tarjeta blanca se observa desde el pasillo entre estanterías",()=>{
  const locations=new Set();
  for(const seed of [0,.4,.9]){
    const model=makeReview(true,()=>seed);
    const card=model.markers.find(m=>m.id==="access-white");
    locations.add(card.z);
    const pose=inspectPose(card,model.openLayout);
    assert.ok(Math.abs(pose.z+16)<3);
    assert.ok(hasLineOfSight(pose.x,pose.z,card.x,card.z,card.id,model.openLayout));
  }
  assert.equal(locations.size,3);
});
