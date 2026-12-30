import assert from "node:assert/strict";
import {test} from "node:test";
import {AutoResolution} from "../frontend/src/autoResolution.ts";
import {ExtendedWing} from "../frontend/src/extendedWing.ts";
import {Scene} from "three";
import {BIO,CORE,PSY,ROOF} from "../shared/expansion.ts";

test("La resolución tolera un tirón aislado y se recupera de forma gradual",()=>{
  const quality=new AutoResolution();
  let scale=1;
  const draw=(count,ms)=>{
    for(let i=0;i<count;i++)scale=quality.sample(ms,scale);
  };
  draw(1,180);
  draw(50,16);
  assert.equal(scale,1);
  draw(60,25);
  assert.ok(scale<1);
  draw(250,38);
  assert.equal(scale,.55);
  draw(200,16);
  assert.equal(scale,.55);
  draw(120,16);
  assert.ok(scale>.55 && scale<.65);
  draw(1,1000);
  draw(200,16);
  assert.ok(scale<.65);
});

test("Las plantas se preparan por separado y solo se mantienen activas las cercanas",t=>{
  const jobs=[];
  const ctx={fillText(){},fillRect(){},strokeRect(){},createRadialGradient(){return {addColorStop(){}}}};
  globalThis.requestIdleCallback=job=>jobs.push(job);
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.requestIdleCallback;delete globalThis.document;});
  const scene=new Scene(),wing=new ExtendedWing(scene);
  wing.sync({done:[],heliIn:-1,drainIn:-1});
  wing.warmup(true);
  wing.warmup(true);
  assert.equal(jobs.length,1);
  jobs.shift()();
  wing.warmup(false);
  jobs.shift()();
  assert.equal(jobs.length,0);
  wing.warmup(true);
  for(let i=0;i<4;i++)jobs.shift()();
  assert.equal(jobs.length,0);
  assert.equal(scene.children.length,0);
  for(const x of [0,PSY,ROOF,BIO,CORE,0]){
    wing.update(x,1,.016);
    scene.updateMatrixWorld();
    assert.equal(scene.children.length,x===0?1:2);
    assert.ok(scene.children.some(g=>g.position.x===x && g.visible));
  }
  wing.sync();
  wing.update(0,1,.016);
  assert.equal(scene.children.length,0);
});
